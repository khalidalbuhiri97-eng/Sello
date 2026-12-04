import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient,findChannel,getOrCreateLead,getConversation,saveInbound,answerCustomer,json } from "../_shared/sallou-core.ts";
function equal(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function validSignature(raw:string,signature:string,secret:string){
 if(!signature.startsWith("sha256=")||!secret)return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const hash=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw));
 const expected="sha256="+[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("");
 return equal(signature,expected);
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-hub-signature-256"}});
 const db=adminClient();
 if(req.method==="GET"){
  const u=new URL(req.url),mode=u.searchParams.get("hub.mode"),token=u.searchParams.get("hub.verify_token"),challenge=u.searchParams.get("hub.challenge"),phone=u.searchParams.get("phone_number_id");
  if(mode!=="subscribe"||!token||!challenge||!phone)return new Response("Forbidden",{status:403});
  try{const c=await findChannel(db,"whatsapp",phone);const expected=c?.verify_token||Deno.env.get("WHATSAPP_VERIFY_TOKEN")||"";if(expected&&equal(token,expected))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});}catch(e){console.error(e);}
  return new Response("Forbidden",{status:403});
 }
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const raw=await req.text(),secret=Deno.env.get("META_APP_SECRET")||"";
 if(!await validSignature(raw,req.headers.get("x-hub-signature-256")||"",secret))return json({error:"Invalid webhook signature"},401);
 let payload:any;try{payload=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 let processed=0,ignored=0;
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  if(change.field!=="messages")continue;
  const value=change.value||{},phoneId=String(value.metadata?.phone_number_id||"");
  if(!phoneId){ignored++;continue;}
  let channel:any;try{channel=await findChannel(db,"whatsapp",phoneId);}catch(e){console.error(e);ignored++;continue;}
  if(!channel?.access_token){ignored++;continue;}
  for(const status of value.statuses||[]){
   const mapped=["sent","delivered","read","failed"].includes(status.status)?status.status:"sent";
   await db.from("messages").update({status:mapped,payload:status}).eq("tenant_id",channel.tenant_id).eq("provider_message_id",status.id);
  }
  for(const m of value.messages||[]){
   const external=String(m.from||""),providerId=String(m.id||"");if(!external||!providerId){ignored++;continue;}
   const contact=(value.contacts||[]).find((x:any)=>x.wa_id===external);
   try{
    const lead=await getOrCreateLead(db,channel.tenant_id,"whatsapp",external,contact?.profile?.name||null,null);
    const conversation=await getConversation(db,channel,"whatsapp",lead,external);
    const body=m.type==="text"?String(m.text?.body||""):String(m[m.type]?.caption||"استلمنا مرفقك. سنراجعه ونعود إليك.");
    await saveInbound(db,channel,"whatsapp",conversation,lead,external,body,providerId,m);
    processed++;
    if(m.type==="text"&&!conversation.is_human_takeover&&conversation.auto_reply_enabled!==false){
     try{await answerCustomer(db,channel,"whatsapp",external,body,{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);}
     catch(e){console.error("WhatsApp AI reply failed",e);}
    }
   }catch(e){console.error("WhatsApp message processing failed",e);ignored++;}
  }
 }
 return json({received:true,processed,ignored});
});