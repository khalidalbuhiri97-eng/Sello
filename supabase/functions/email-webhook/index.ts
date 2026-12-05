import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient,findChannel,getOrCreateLead,getConversation,saveInbound,answerCustomer,json } from "../_shared/sallou-core.ts";

function emailAddress(value:any):string{
 const raw=Array.isArray(value)?value[0]:value;
 const text=String(raw?.Address||raw?.address||raw?.email||raw||"").trim();
 const angle=text.match(/<([^>]+)>/);
 const candidate=(angle?.[1]||text).trim().replace(/^mailto:/i,"").toLowerCase();
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)?candidate:"";
}
function equal(a:string,b:string):boolean{
 if(a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
function basicPassword(req:Request):string{
 const header=req.headers.get("authorization")||"";
 if(!header.toLowerCase().startsWith("basic "))return "";
 try{
  const decoded=atob(header.slice(6));
  return decoded.slice(decoded.indexOf(":")+1);
 }catch{return "";}
}
async function processBrevoItem(db:any,item:any,event:any,req:Request){
 const sender=emailAddress(item.From||item.from||item.Sender);
 const recipients=[...(Array.isArray(item.To)?item.To:[item.To]),...(Array.isArray(item.Recipients)?item.Recipients:[])].map(emailAddress).filter(Boolean);
 const providerId=String(item.MessageId||item.messageId||item.message_id||event.id||"");
 const subject=String(item.Subject||item.subject||"");
 const body=String(item.ExtractedMarkdownMessage||item.RawTextBody||item.text||"").trim();
 const recipient=recipients[0]||"";
 if(!sender||!recipients.length||!providerId||!body)return {ignored:true,reason:"incomplete_payload"};
 let channel:any=null,matchedRecipient="";
 for(const address of recipients){const candidate=await findChannel(db,"email",address);if(candidate){channel=candidate;matchedRecipient=address;break;}}
 if(!channel)return {ignored:true,reason:"unknown_channel"};
 const urlSecret=new URL(req.url).searchParams.get("secret")||"";
 const headerSecret=req.headers.get("x-sello-email-secret")||"";
 const authPassword=basicPassword(req);
 const globalSecret=Deno.env.get("BREVO_INBOUND_WEBHOOK_SECRET")||"";
 const authenticated=[channel.email_webhook_secret,globalSecret].filter(Boolean)
  .some((secret:string)=>equal(urlSecret,secret)||equal(headerSecret,secret)||equal(authPassword,secret));
 if(!authenticated.length||!authenticated.some((secret:string)=>equal(urlSecret,secret)||equal(headerSecret,secret)||equal(authPassword,secret)))return {error:"Invalid Brevo inbound webhook authentication",status:401};
 const lead=await getOrCreateLead(db,channel.tenant_id,"email",sender,String(item.From?.Name||item.from_name||sender),null);
 const conversation=await getConversation(db,channel,"email",lead,sender);
 const prior=await db.from("messages").select("id").eq("tenant_id",channel.tenant_id)
  .eq("idempotency_key","inbound:email:"+providerId).maybeSingle();
 if(prior.data)return {duplicate:true};
 await saveInbound(db,channel,"email",conversation,lead,sender,(subject?"الموضوع: "+subject+"\n\n":"")+body.slice(0,20000),providerId,{
  provider:"brevo",subject,from:sender,to:recipients,matched_recipient:matchedRecipient,message_id:providerId,
  sent_at:item.SentAtDate||null,attachments:Array.isArray(item.Attachments)?item.Attachments.map((a:any)=>({name:a.Name,content_type:a.ContentType,size:a.ContentLength})):[],
 });
 if(conversation.auto_reply_enabled!==false){
  await answerCustomer(db,channel,"email",sender,body.slice(0,12000),{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);
 }
 return {processed:true};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return json({ok:true});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 let event:any;try{event=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const db=adminClient();
 try{
  const items=Array.isArray(event?.items)?event.items:[event?.data||event];
  let processed=0,ignored=0,duplicates=0;
  for(const item of items){
   const result=await processBrevoItem(db,item,event,req);
   if(result.error)return json({error:result.error},result.status||401);
   if(result.processed)processed++;
   else if(result.duplicate)duplicates++;
   else ignored++;
  }
  return json({ok:true,provider:"brevo",processed,duplicates,ignored});
 }catch(error){
  console.error("Brevo inbound webhook failed",error);
  return json({error:error instanceof Error?error.message:"Brevo inbound processing failed"},500);
 }
});
