import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient,findChannel,getOrCreateLead,getConversation,saveInbound,answerCustomer,sendOutbound,sendOutboundImage,json } from "../_shared/sallou-core.ts";
function equal(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function validSignature(raw:string,signature:string,secret:string){
 if(!signature.startsWith("sha256=")||!secret)return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const hash=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw));
 const expected="sha256="+[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("");
 return equal(signature,expected);
}

function normalizeHubPhone(value:string){
 const digits=value.replace(/\D/g,"");
 return digits?("+"+digits):"";
}
function extractStoreCode(text:string):string|null{
 const match=text.trim().match(/^(?:start_)?(store_[a-z0-9]{6,20}|متجر[_-]?[a-z0-9]{6,20})$/i);
 if(!match)return null;
 const raw=String(match[1]||"").toLowerCase();
 if(raw.startsWith("store_"))return raw;
 return "store_"+raw.replace(/^متجر[_-]?/,"");
}
function hubChannel(tenantId:string){
 return {
  channel_id:null,tenant_id:tenantId,platform:"whatsapp",phone_number_id:Deno.env.get("WHATSAPP_HUB_PHONE_NUMBER_ID")||"",
  bot_username:null,display_name:"Sello WhatsApp Hub",onboarding_status:"active",is_active:true,
  telegram_bot_id:null,email_address:null,smtp_or_api_key:null,email_webhook_secret:null,waba_id:null,
  access_token:Deno.env.get("WHATSAPP_HUB_ACCESS_TOKEN")||"",verify_token:null,
  telegram_bot_token:null,telegram_webhook_secret:null,meta_base_cost:0,per_message_markup_amount:0,
  markup_percentage:0,telegram_message_cost:0
 };
}
async function sendUnroutedHubMessage(phone:string,text:string){
 const phoneId=Deno.env.get("WHATSAPP_HUB_PHONE_NUMBER_ID")||"";
 const accessToken=Deno.env.get("WHATSAPP_HUB_ACCESS_TOKEN")||"";
 if(!phoneId||!accessToken)throw new Error("Unified WhatsApp Hub credentials are not configured");
 const version=Deno.env.get("WHATSAPP_GRAPH_API_VERSION")||"v26.0";
 const response=await fetch("https://graph.facebook.com/"+version+"/"+phoneId+"/messages",{
  method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
  body:JSON.stringify({messaging_product:"whatsapp",to:(phone.startsWith("+")?phone.slice(1):phone),type:"text",text:{body}})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result?.error?.message||"Meta Hub send failed");
}
async function processHubInbound(db:any,external:string,providerId:string,m:any,value:any){
 const body=m.type==="text"?String(m.text?.body||"").trim():String(m[m.type]?.caption||"").trim();
 if(!external||!providerId)return;
 const normalizedPhone=normalizeHubPhone(external);
 const storeCode=m.type==="text"?extractStoreCode(body):null;
 let tenant:any=null;
 if(storeCode){
  const found=await db.from("tenants").select("id,name,store_code,is_active,welcome_message,logo_url,brand_logo_url")
   .eq("store_code",storeCode).eq("is_active",true).maybeSingle();
  if(found.error)throw found.error;
  tenant=found.data;
  if(!tenant){
   await sendUnroutedHubMessage(external,"رمز المتجر غير صحيح أو لم يعد متاحاً. تأكد من الرابط الذي وصلك من المتجر ثم حاول مرة أخرى.");
   return;
  }
 }else{
  const route=await db.from("conversations").select("tenant_id")
   .eq("channel_type","whatsapp").is("tenant_channel_id",null).eq("customer_phone",normalizedPhone).eq("status","open")
   .order("updated_at",{ascending:false}).limit(1).maybeSingle();
  if(route.error)throw route.error;
  if(route.data?.tenant_id){
   const found=await db.from("tenants").select("id,name,store_code,is_active,welcome_message,logo_url,brand_logo_url")
    .eq("id",route.data.tenant_id).eq("is_active",true).maybeSingle();
   if(found.error)throw found.error;
   tenant=found.data;
  }
 }
 if(!tenant){
  await sendUnroutedHubMessage(external,"أهلاً بك في بوابة سيلو 🌷\nللوصول إلى المتجر الصحيح، افتح رابط واتساب الخاص به أو أرسل رمز المتجر الذي يبدأ بـ start_store_.");
  return;
 }
 const channel=hubChannel(String(tenant.id));
 const contact=(value.contacts||[]).find((item:any)=>String(item.wa_id||"")===external);
 const lead=await getOrCreateLead(db,tenant.id,"whatsapp",external,contact?.profile?.name||null,null);
 const conversation=await getConversation(db,channel,"whatsapp",lead,external);
 const duplicate=await db.from("messages").select("id").eq("tenant_id",tenant.id)
  .eq("idempotency_key","inbound:whatsapp:"+providerId).maybeSingle();
 if(duplicate.data)return;
 await saveInbound(db,channel,"whatsapp",conversation,lead,external,body||"وصل مرفق عبر واتساب",providerId,m);
 if(storeCode){
  const greeting=String(tenant.welcome_message||"").trim()||
   ("يا هلا بك في "+String(tenant.name||"متجرنا")+" 🌷 يسعدنا وجودك معنا. كيف نقدر نساعدك اليوم؟");
  const logo=String(tenant.logo_url||tenant.brand_logo_url||"").trim();
  if(logo.toLowerCase().startsWith("https://")){
   try{await sendOutboundImage(db,channel,external,logo,greeting,{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","hub-welcome:"+providerId);}
   catch(error){console.error("Hub logo welcome failed; sending text",error);await sendOutbound(db,channel,"whatsapp",external,greeting,conversation,lead,"automatic","service","hub-welcome-text:"+providerId);}
  }else{
   await sendOutbound(db,channel,"whatsapp",external,greeting,conversation,lead,"automatic","service","hub-welcome:"+providerId);
  }
  return;
 }
 if(body&&conversation.auto_reply_enabled!==false){
  try{await answerCustomer(db,channel,"whatsapp",external,body,{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);}
  catch(error){
   console.error("Hub AI reply failed; keeping the conversation available to staff",error);
   try{await sendOutbound(db,channel,"whatsapp",external,"وصلني سؤالك 🌷 وأحرص أن أعطيك معلومة دقيقة من بيانات الشركة. وضّح لي النقطة التي تهمك أكثر، وسأساعدك بالمعلومات المتاحة، وفريق الشركة يستطيع متابعة التفاصيل معك هنا.",conversation,lead,"automatic","service","hub-ai-fallback:"+providerId);}
   catch(sendError){console.error("Hub fallback could not be sent",sendError);}
  }
 }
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

async function processWhatsAppPayload(db: any, payload: any) {
 let processed=0,ignored=0;
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  if(change.field!=="messages")continue;
  const value=change.value||{},phoneId=String(value.metadata?.phone_number_id||"");
  if(!phoneId){ignored++;continue;}
  const hubPhoneId=Deno.env.get("WHATSAPP_HUB_PHONE_NUMBER_ID")||"";
  const isHub=!!hubPhoneId&&phoneId===hubPhoneId;
  let channel:any=null;
  if(isHub){
   if(!Deno.env.get("WHATSAPP_HUB_ACCESS_TOKEN")){ignored++;continue;}
  }else{
   try{channel=await findChannel(db,"whatsapp",phoneId);}catch(e){console.error(e);ignored++;continue;}
   if(!channel?.access_token){ignored++;continue;}
   const channelState=await db.from("tenant_channels").select("is_active,onboarding_status").eq("id",channel.channel_id).eq("tenant_id",channel.tenant_id).maybeSingle();
   if(!channelState.data?.is_active||!["active","draft"].includes(channelState.data.onboarding_status||"")){ignored++;continue;}
   await db.from("tenant_channels").update({connection_status:"connected"}).eq("id",channel.channel_id).eq("tenant_id",channel.tenant_id);
  }
  for(const status of value.statuses||[]){
   const mapped=["sent","delivered","read","failed"].includes(status.status)?status.status:"sent";
   let statusUpdate=db.from("messages").update({status:mapped,payload:status}).eq("provider_message_id",status.id);
   if(!isHub)statusUpdate=statusUpdate.eq("tenant_id",channel.tenant_id);
   await statusUpdate;
  }
  for(const m of value.messages||[]){
   const external=String(m.from||""),providerId=String(m.id||"");if(!external||!providerId){ignored++;continue;}
   try{
    if(isHub){await processHubInbound(db,external,providerId,m,value);processed++;continue;}
    const contact=(value.contacts||[]).find((x:any)=>x.wa_id===external);
    const lead=await getOrCreateLead(db,channel.tenant_id,"whatsapp",external,contact?.profile?.name||null,null);
    const conversation=await getConversation(db,channel,"whatsapp",lead,external);
    const body=m.type==="text"?String(m.text?.body||""):String(m[m.type]?.caption||"استلمنا مرفقك. سنراجعه ونعود إليك.");
    await saveInbound(db,channel,"whatsapp",conversation,lead,external,body,providerId,m);
    processed++;
    if((m.type==="image"||m.type==="document")&&conversation.auto_reply_enabled!==false){try{await processInvoiceMedia(db,channel,external,providerId,m,conversation,lead);}catch(e){console.error("WhatsApp invoice extraction failed",e);try{await sendOutbound(db,channel,"whatsapp",external,"وصل الملف لكن تعذرت معالجته. يرجى المحاولة لاحقاً أو التواصل مع المحاسب.",{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","service","invoice-failed:"+providerId);}catch(sendError){console.error(sendError);}}}else if(m.type==="text"&&conversation.auto_reply_enabled!==false){
     try{await answerCustomer(db,channel,"whatsapp",external,body,{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);}
     catch(e){
      console.error("WhatsApp AI reply failed; escalating to team",e);
      try{await sendOutbound(db,channel,"whatsapp",external,"وصلني سؤالك 🌷 وأحرص أن أعطيك معلومة دقيقة من بيانات الشركة. وضّح لي النقطة التي تهمك أكثر، وسأساعدك بالمعلومات المتاحة، وفريق الشركة يستطيع متابعة التفاصيل معك هنا.",{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","service","ai-fallback:"+providerId);}
      catch(sendError){console.error("Could not send WhatsApp AI fallback",sendError);}
     }
    }
   }catch(e){console.error("WhatsApp message processing failed",e);ignored++;}
  }
 }

 console.info("WhatsApp webhook batch processed", { processed, ignored });
}

Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-hub-signature-256"}});
 const db=adminClient();
 if(req.method==="GET"){
  const u=new URL(req.url),mode=u.searchParams.get("hub.mode"),token=u.searchParams.get("hub.verify_token"),challenge=u.searchParams.get("hub.challenge"),phone=u.searchParams.get("phone_number_id");
  if(mode!=="subscribe"||!token||!challenge)return new Response("Forbidden",{status:403});
  const globalVerify=Deno.env.get("WHATSAPP_HUB_VERIFY_TOKEN")||Deno.env.get("WHATSAPP_VERIFY_TOKEN")||"";
  if(globalVerify&&equal(token,globalVerify))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});
  try{
   if(phone){const channel=await findChannel(db,"whatsapp",phone);if(channel?.verify_token&&equal(token,channel.verify_token))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});}
   else{const secrets=await db.schema("private").from("tenant_channel_credentials").select("verify_token").not("verify_token","is",null).limit(500);if((secrets.data||[]).some((x:any)=>x.verify_token&&equal(token,x.verify_token)))return new Response(challenge,{headers:{"Content-Type":"text/plain"}});}
  }catch(e){console.error("Meta webhook verification lookup failed",e);}
  return new Response("Forbidden",{status:403});
 }
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const raw=await req.text(),secret=Deno.env.get("META_APP_SECRET")||"";
 if(!await validSignature(raw,req.headers.get("x-hub-signature-256")||"",secret))return json({error:"Invalid webhook signature"},401);
 let payload:any;try{payload=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 const runtime = (globalThis as any).EdgeRuntime;
 const task = processWhatsAppPayload(db, payload);
 if (typeof runtime?.waitUntil === "function") {
  runtime.waitUntil(task);
  return json({ received: true, queued: true });
 }
 await task;
 return json({ received: true, processed: true });
});