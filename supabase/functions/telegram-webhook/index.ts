import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient,findChannel,getOrCreateLead,getConversation,saveInbound,answerCustomer,sendOutbound,json } from "../_shared/sallou-core.ts";
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok");
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const db=adminClient();let payload:any;try{payload=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const message=payload.message||payload.edited_message;
 if(!message?.chat?.id)return json({ok:true,ignored:true});
 const chatId=String(message.chat.id);
 // Telegram's secret token header is the per-bot webhook authentication credential.
 // Resolve using the opaque tenant channel id; authenticate the request with Telegram's secret-token header.
 const lookup=new URL(req.url).searchParams.get("channel_id")||"";
 if(!lookup)return json({error:"Missing channel lookup key"},401);
 let channel:any;try{channel=await findChannel(db,"telegram",lookup);}catch(e){console.error(e);return json({error:"Channel lookup failed"},500);}
 if(!channel?.telegram_bot_token)return json({error:"Unknown Telegram channel"},404);
 await db.from("tenant_channels").update({connection_status:"connected"}).eq("id",channel.channel_id).eq("tenant_id",channel.tenant_id);
 const secret=channel.telegram_webhook_secret||"";
 if(secret&&req.headers.get("x-telegram-bot-api-secret-token")!==secret)return json({error:"Invalid webhook secret"},401);
 const from=message.from||{},external=String(from.id||chatId),providerId=chatId+":"+String(message.message_id||"");
 const text=String(message.text||message.caption||"");
 try{
  const lead=await getOrCreateLead(db,channel.tenant_id,"telegram",external,[from.first_name,from.last_name].filter(Boolean).join(" ")||null,from.username||null);
  const conversation=await getConversation(db,channel,"telegram",lead,chatId);
  await saveInbound(db,channel,"telegram",conversation,lead,chatId,text||"وصل مرفق عبر تيليجرام",providerId,{message,update_id:payload.update_id});
  if(message.photo?.length||message.document){
   const fileId=message.document?.file_id||message.photo[message.photo.length-1].file_id;
   const meta=await fetch("https://api.telegram.org/bot"+channel.telegram_bot_token+"/getFile?file_id="+encodeURIComponent(fileId)).then(r=>r.json());
   if(meta.ok&&meta.result?.file_path){
    const download=await fetch("https://api.telegram.org/file/bot"+channel.telegram_bot_token+"/"+meta.result.file_path);
    if(download.ok){
     const bytes=new Uint8Array(await download.arrayBuffer());
     if(bytes.length<=20*1024*1024){
      const mime=message.document?.mime_type||download.headers.get("content-type")||"image/jpeg";
      const ext=(meta.result.file_path.split(".").pop()||"jpg").replace(/[^a-z0-9]/gi,"");
      const invoiceId=crypto.randomUUID(),path=channel.tenant_id+"/"+invoiceId+"/telegram-"+invoiceId+"."+ext;
      const upload=await db.storage.from("sello-invoices").upload(path,bytes,{contentType:mime,upsert:false});
      if(!upload.error){
       const endpoint=Deno.env.get("SUPABASE_URL")+"/functions/v1/extract-invoice";
       const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
       const extraction=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+key,apikey:key,"Content-Type":"application/json"},body:JSON.stringify({tenant_id:channel.tenant_id,storage_path:path,source:"api",file_name:meta.result.file_path,mime_type:mime,idempotency_key:"telegram-invoice:"+chatId+":"+providerId})});
       const result=await extraction.json().catch(()=>({}));
       const reply=extraction.ok&&result.invoice
        ? (result.invoice.needs_human_review?"وصلت الفاتورة، وهناك حقول أو فروقات تحتاج مراجعة بشرية.":"تم استخراج الفاتورة وفحص حساباتها.")+"\nرقم الفاتورة: "+(result.invoice.invoice_number||"غير واضح")+"\nالإجمالي: "+result.invoice.total+" "+result.invoice.currency_code+"\nالثقة: "+Math.round(Number(result.invoice.overall_confidence||result.invoice.confidence||0)*100)+"%"
        : "استلمت الملف، لكن تعذر استخراج الفاتورة الآن. يمكنك إعادة المحاولة أو مراجعتها يدوياً.";
       await sendOutbound(db,channel,"telegram",chatId,reply,{...conversation,last_inbound_at:new Date().toISOString()},lead,"automatic","service","telegram-invoice-reply:"+providerId);
      }
     }
    }
   }
  }else if(text&&!conversation.is_human_takeover&&conversation.auto_reply_enabled!==false){
   await answerCustomer(db,channel,"telegram",chatId,text,{...conversation,last_inbound_at:new Date().toISOString()},lead,providerId);
  }
  return json({ok:true});
 }catch(e){console.error("Telegram update failed",e);return json({error:e instanceof Error?e.message:"Processing failed"},500);}
});