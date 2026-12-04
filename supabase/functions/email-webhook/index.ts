import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient,findChannel,getOrCreateLead,getConversation,saveInbound,answerCustomer,json } from "../_shared/sallou-core.ts";

function emailAddress(value:any):string{
 const raw=Array.isArray(value)?value[0]:value;
 const text=String(raw?.email||raw||"").trim();
 const angle=text.match(/<([^>]+)>/);
 const candidate=(angle?.[1]||text).trim().replace(/^mailto:/i,"").toLowerCase();
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)?candidate:"";
}
function equal(a:string,b:string):boolean{
 if(a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
async function verifySvix(raw:string,req:Request,secret:string):Promise<boolean>{
 const id=req.headers.get("svix-id")||"",timestamp=req.headers.get("svix-timestamp")||"",signature=req.headers.get("svix-signature")||"";
 if(!id||!timestamp||!signature||!secret.startsWith("whsec_"))return false;
 const seconds=Number(timestamp);if(!Number.isFinite(seconds)||Math.abs(Date.now()/1000-seconds)>300)return false;
 let keyBytes:Uint8Array;
 try{const binary=atob(secret.slice(6));keyBytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));}catch{return false;}
 const key=await crypto.subtle.importKey("raw",keyBytes,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signed=id+"."+timestamp+"."+raw;
 const digest=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(signed));
 const expected="v1,"+btoa(String.fromCharCode(...new Uint8Array(digest)));
 return signature.split(" ").some(part=>equal(part,expected));
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return json({ok:true});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const raw=await req.text();
 let event:any;try{event=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 const data=event.data||event;
 const recipient=emailAddress(data.to||data.recipient);
 const sender=emailAddress(data.from||data.sender);
 const providerId=String(data.email_id||data.id||data.message_id||event.id||"");
 const subject=String(data.subject||"");
 const text=String(data.text||data.text_body||data.html||subject).trim();
 if(!recipient||!sender||!providerId||!text)return json({error:"Email payload requires valid from, to, id and message content."},400);
 const db=adminClient();
 try{
  const channel=await findChannel(db,"email",recipient);
  if(!channel||!channel.email_webhook_secret)return json({error:"Unknown or inactive email channel."},404);
  const simple=req.headers.get("x-sello-email-secret")||"";
  const authenticated=equal(simple,channel.email_webhook_secret)||await verifySvix(raw,req,channel.email_webhook_secret);
  if(!authenticated)return json({error:"Invalid email webhook signature."},401);
  const lead=await getOrCreateLead(db,channel.tenant_id,"email",sender,String(data.from_name||sender),null);
  const conversation=await getConversation(db,channel,"email",lead,sender);
  await saveInbound(db,channel,"email",conversation,lead,sender,(subject?"الموضوع: "+subject+"\n\n":"")+text.slice(0,20000),providerId,{subject,from:sender,to:recipient,provider:event.type||"email.received"});
  if(conversation.auto_reply_enabled!==false&&!conversation.is_human_takeover){
   await answerCustomer(db,channel,"email",sender,text.slice(0,12000),conversation,lead,providerId);
  }
  return json({ok:true});
 }catch(error){
  console.error("email-webhook failed",error);
  return json({error:error instanceof Error?error.message:"Email processing failed"},500);
 }
});