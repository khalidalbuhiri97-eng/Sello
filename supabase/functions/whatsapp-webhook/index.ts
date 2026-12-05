import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient,findChannel,getOrCreateLead,getConversation,saveInbound,answerCustomer,sendOutbound,json } from "../_shared/sallou-core.ts";
function equal(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function validSignature(raw:string,signature:string,secret:string){
 if(!signature.startsWith("sha256=")||!secret)return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const hash=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw));
 const expected="sha256="+[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("");
 return equal(signature,expected);
}

async function processInvoiceMedia(db:any,channel:any,external:string,providerId:string,m:any,conversation:any,lead:any){
 const media=m[m.type]||{},mediaId=String(media.id||"");
 if(!mediaId)throw new Error("WhatsApp media id is missing");
 const version=Deno.env.get("WHATSAPP_GRAPH_API_VERSION")||"v22.0";
 const metaRes=await fetch("https://graph.facebook.com/"+version+"/"+mediaId,{headers:{Authorization:"Bearer "+channel.access_token}});
 const meta=await metaRes.json().catch(()=>({}));
 if(!metaRes.ok||!meta.url)throw new Error(meta?.error?.message||"Could not resolve media URL");
 const fileRes=await fetch(meta.url,{headers:{Authorization:"Bearer "+channel.access_token}});
 if(!fileRes.ok)throw new Error("Could not download WhatsApp media");
 const mime=String(fileRes.headers.get("content-type")||meta.mime_type||"application/octet-stream").split(";")[0].toLowerCase();
 if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(mime))throw new Error("Only JPEG, PNG, WebP and PDF invoice files are supported");
 const bytes=new Uint8Array(await fileRes.arrayBuffer());if(bytes.length>20*1024*1024)throw new Error("Invoice attachment exceeds 20 MB");
 const ext=mime==="application/pdf"?"pdf":mime==="image/jpeg"?"jpg":mime.split("/")[1];
 const invoiceId=crypto.randomUUID(),storagePath=channel.tenant_id+"/"+invoiceId+"/whatsapp-"+invoiceId+"."+ext;
 const upload=await db.storage.from("sello-invoices").upload(storagePath,bytes,{contentType:mime,upsert:false});
 if(upload.error)throw new Error("Could not store invoice attachment: "+upload.error.message);
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const result=await fetch(Deno.env.get("SUPABASE_URL")+"/functions/v1/extract-invoice",{method:"POST",headers:{Authorization:"Bearer "+key,apikey:key,"Content-Type":"application/json"},body:JSON.stringify({tenant_id:channel.tenant_id,storage_path:storagePath,source:"whatsapp",file_name:String(meta.filename||mediaId),mime_type:mime,idempotency_key:"whatsapp-invoice:"+providerId})});
 const data=await result.json().catch(()=>({}));
  const reply=result.ok&&data.invoice
  ? (data.invoice.needs_human_review?"استلمنا الفاتورة. توجد حقول أو فروقات تحتاج مراجعة بشرية قبل اعتمادها.":"تم استخراج الفاتورة وفحص حساباتها.")+"\nرقم الفاتورة: "+(data.invoice.invoice_number||"غير واضح")+"\nالإجمالي: "+data.invoice.total+" "+data.invoice.currency_code+"\nالثقة: "+Math.round(Number(data.invoice.overall_confidence||data.invoice.confidence||0)*100)+"%"
  : "استلمنا الفاتورة، لكن تعذر استخراجها الآن. احتفظنا بالملف للمراجعة.";
 await sendOutbound(db,channel,"whatsapp",external,reply,{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","service","invoice-reply:"+providerId);
 await db.from("messages").update({media_url:storagePath,payload:{...m,invoice_extraction:data}}).eq("tenant_id",channel.tenant_id).eq("provider_message_id",providerId);
}


async function processGupshup(db:any,req:Request,payload:any){
 const appName=String(payload?.app||"");
 const eventType=String(payload?.type||"");
 if(!appName)return json({error:"Missing Gupshup app name"},400);
 const channel=await findGupshupChannel(db,appName,null);
 if(!channel)return json({error:"Unknown Gupshup app"},404);
 const configuredSecret=String(channel.gupshup_webhook_secret||"");
 const suppliedSecret=String(req.headers.get("x-gupshup-webhook-secret")||new URL(req.url).searchParams.get("secret")||"");
 if(!configuredSecret||!suppliedSecret||!equal(configuredSecret,suppliedSecret)){
  return json({error:"Invalid Gupshup webhook secret"},401);
 }
 if(!channel.is_active||!["active","draft"].includes(String(channel.onboarding_status||"active"))){
  return json({received:true,ignored:1});
 }
 await db.from("tenant_channels").update({
  connection_status:"connected",
  onboarding_status:"active",
  updated_at:new Date().toISOString()
 }).eq("id",channel.channel_id).eq("tenant_id",channel.tenant_id);
 const p=payload?.payload||{};
 if(eventType==="message-event"){
  const rawStatus=String(p.type||"").toLowerCase();
  const status=rawStatus==="read"?"read":rawStatus==="delivered"?"delivered":rawStatus==="failed"||rawStatus.includes("fail")?"failed":rawStatus==="sent"||rawStatus==="enqueued"?"sent":null;
  if(status){
   const ids=[String(p.gsId||""),String(p.id||"")].filter(Boolean);
   for(const id of ids){
    const upd:any={status,provider_status:rawStatus,provider:"gupshup",payload};
    if(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))upd.gupshup_message_uuid=id;
    await db.from("messages").update(upd).eq("tenant_id",channel.tenant_id).eq("provider_message_id",id);
   }
  }
  return json({received:true,processed:1});
 }
 if(eventType!=="message")return json({received:true,ignored:1});
 const external=String(p.source||p.sender?.phone||"").replace(/[^0-9]/g,"");
 const providerId=String(p.id||"");
 if(!external||!providerId)return json({error:"Incomplete inbound Gupshup message"},400);
 const type=String(p.type||"text").toLowerCase();
 const content=p.payload||{};
 const body=type==="text"?String(content.text||""):String(content.caption||content.title||("استلمنا "+(type==="file"?"ملفاً":type==="image"?"صورة":type==="audio"?"رسالة صوتية":"مرفقاً")+" منك."));
 const lead=await getOrCreateLead(db,channel.tenant_id,"whatsapp",external,p.sender?.name||null,null);
 const conversation=await getConversation(db,channel,"whatsapp",lead,external);
 const mediaUrl=String(content.url||content.link||content.originalUrl||"")||null;
 await saveInbound(db,channel,"whatsapp",conversation,lead,external,body,providerId,payload,mediaUrl);
 await db.from("messages").update({provider:"gupshup",provider_status:"received"})
  .eq("tenant_id",channel.tenant_id).eq("provider_message_id",providerId);
 if(type==="text"&&conversation.auto_reply_enabled!==false){
  try{await answerCustomer(db,channel,"whatsapp",external,body,{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);}
  catch(error){console.error("Gupshup AI reply failed",error);}
 }
 return json({received:true,processed:1});
}

Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-hub-signature-256"}});
 const db=adminClient();
 if(req.method==="GET"){
  const u=new URL(req.url),mode=u.searchParams.get("hub.mode"),token=u.searchParams.get("hub.verify_token"),challenge=u.searchParams.get("hub.challenge"),phone=u.searchParams.get("phone_number_id");
  if(mode!=="subscribe"||!token||!challenge)return new Response("Forbidden",{status:403});
  const globalVerify=Deno.env.get("WHATSAPP_VERIFY_TOKEN")||"";
  if(globalVerify&&equal(token,globalVerify))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});
  try{
   if(phone){const channel=await findChannel(db,"whatsapp",phone);if(channel?.verify_token&&equal(token,channel.verify_token))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});}
   else{const secrets=await db.schema("private").from("tenant_channel_credentials").select("verify_token").not("verify_token","is",null).limit(500);if((secrets.data||[]).some((x:any)=>x.verify_token&&equal(token,x.verify_token)))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});}
  }catch(e){console.error("Meta webhook verification lookup failed",e);}
  return new Response("Forbidden",{status:403});
 }
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const raw=await req.text();
 let payload:any;try{payload=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 if(payload?.app&&["message","message-event","user-event","system-event","account-event","template-event","billing-event"].includes(String(payload?.type||""))){
  try{return await processGupshup(db,req,payload);}catch(error){console.error("Gupshup webhook processing failed",error);return json({error:"Gupshup webhook processing failed"},500);}
 }
 const secret=Deno.env.get("META_APP_SECRET")||"";
 if(!await validSignature(raw,req.headers.get("x-hub-signature-256")||"",secret))return json({error:"Invalid webhook signature"},401);
 let processed=0,ignored=0;
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  if(change.field!=="messages")continue;
  const value=change.value||{},phoneId=String(value.metadata?.phone_number_id||"");
  if(!phoneId){ignored++;continue;}
  let channel:any;try{channel=await findChannel(db,"whatsapp",phoneId);}catch(e){console.error(e);ignored++;continue;}
  if(!channel?.access_token){ignored++;continue;}
  const channelState=await db.from("tenant_channels").select("is_active,onboarding_status").eq("id",channel.channel_id).eq("tenant_id",channel.tenant_id).maybeSingle();
  if(!channelState.data?.is_active||!["active","draft"].includes(channelState.data.onboarding_status||"")){ignored++;continue;}
  await db.from("tenant_channels").update({connection_status:"connected"}).eq("id",channel.channel_id).eq("tenant_id",channel.tenant_id);
  for(const status of value.statuses||[]){
   const mapped=["sent","delivered","read","failed"].includes(status.status)?status.status:"sent";
   await db.from("messages").update({status:mapped,provider:"meta",provider_status:status.status,payload:status}).eq("tenant_id",channel.tenant_id).eq("provider_message_id",status.id);
  }
  for(const m of value.messages||[]){
   const external=String(m.from||""),providerId=String(m.id||"");if(!external||!providerId){ignored++;continue;}
   const contact=(value.contacts||[]).find((x:any)=>x.wa_id===external);
   try{
    const lead=await getOrCreateLead(db,channel.tenant_id,"whatsapp",external,contact?.profile?.name||null,null);
    const conversation=await getConversation(db,channel,"whatsapp",lead,external);
    const body=m.type==="text"?String(m.text?.body||""):String(m[m.type]?.caption||"استلمنا مرفقك. سنراجعه ونعود إليك.");
    await saveInbound(db,channel,"whatsapp",conversation,lead,external,body,providerId,m);
    await db.from("messages").update({provider:"meta",provider_status:"received"})
     .eq("tenant_id",channel.tenant_id).eq("provider_message_id",providerId);
    processed++;
    if((m.type==="image"||m.type==="document")&&conversation.auto_reply_enabled!==false){try{await processInvoiceMedia(db,channel,external,providerId,m,conversation,lead);}catch(e){console.error("WhatsApp invoice extraction failed",e);try{await sendOutbound(db,channel,"whatsapp",external,"وصل الملف لكن تعذرت معالجته. يرجى المحاولة لاحقاً أو التواصل مع المحاسب.",{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","service","invoice-failed:"+providerId);}catch(sendError){console.error(sendError);}}}else if(m.type==="text"&&conversation.auto_reply_enabled!==false){
     try{await answerCustomer(db,channel,"whatsapp",external,body,{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);}
     catch(e){
      console.error("WhatsApp AI reply failed; escalating to team",e);
      try{await sendOutbound(db,channel,"whatsapp",external,"أبغى أتأكد أني أعطيك إجابة دقيقة 🌷 واجهتني مشكلة مؤقتة أثناء تجهيز الرد. أرسل لي سؤالك مرة ثانية بعد لحظة، والذكاء الاصطناعي وفريق الشركة يقدرون يتابعون معك في نفس المحادثة.",{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","service","ai-fallback:"+providerId);}
      catch(sendError){console.error("Could not send WhatsApp AI fallback",sendError);}
     }
    }
   }catch(e){console.error("WhatsApp message processing failed",e);ignored++;}
  }
 }
 return json({received:true,processed,ignored});
});