import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders=(req:Request)=>({
 "Access-Control-Allow-Origin":req.headers.get("Origin")||"*",
 "Access-Control-Allow-Headers":req.headers.get("Access-Control-Request-Headers")||"authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
 "Access-Control-Allow-Methods":"POST, OPTIONS",
 "Access-Control-Max-Age":"86400",
 "Vary":"Origin, Access-Control-Request-Headers"
});
const json=(req:Request,body:any,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders(req),"Content-Type":"application/json","Cache-Control":"no-store"}});
const hex=(bytes:Uint8Array)=>Array.from(bytes).map(x=>x.toString(16).padStart(2,"0")).join("");
const secret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders(req)});
 if(req.method!=="POST")return json(req,{error:"Method not allowed"},405);
 const authorization=req.headers.get("Authorization")||"";
 const jwt=authorization.replace(/^Bearer\s+/i,"");
 if(!jwt)return json(req,{error:"Authentication required"},401);
 const url=Deno.env.get("SUPABASE_URL")||"";
 const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return json(req,{error:"Server configuration incomplete"},500);
 const authClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+jwt}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:userError}=await authClient.auth.getUser(jwt);
 if(userError||!userData.user)return json(req,{error:"Invalid session"},401);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:any;try{body=await req.json();}catch{return json(req,{error:"Invalid JSON"},400);}
 const tenantId=String(body.tenant_id||"");
 const action=String(body.action||"");
 if(!tenantId)return json(req,{error:"tenant_id is required"},400);
 const member=await db.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",userData.user.id).maybeSingle();
 if(member.error||!member.data||!["owner","admin","manager"].includes(String(member.data.role)))return json(req,{error:"Company manager permission required"},403);
 const tenant=await db.from("tenants").select("name").eq("id",tenantId).single();
 if(tenant.error)return json(req,{error:"Company not found"},404);

 try{
  if(action==="telegram_links"){
   const channelResult=await db.from("tenant_channels")
    .select("id,telegram_start_key,telegram_deep_link,telegram_bot_id,telegram_bot_username,telegram_private_deep_link,telegram_private_bot_username,telegram_private_is_active")
    .eq("tenant_id",tenantId).eq("platform","telegram").maybeSingle();
   if(channelResult.error)throw channelResult.error;
   if(!channelResult.data)return json(req,{ok:true,central_deep_link:null,private_deep_link:null});
   const centralResult=await db.rpc("admin_get_central_telegram_credentials");
   if(centralResult.error)throw centralResult.error;
   const central=centralResult.data||{};
   let startKey=String(channelResult.data.telegram_start_key||"");
   if(central.bot_username){
    if(!startKey)startKey="sello_"+tenantId.replace(/-/g,"").slice(0,18);
    const centralLink="https://t.me/"+String(central.bot_username).replace(/^@/,"")+"?start="+startKey;
    const update=await db.from("tenant_channels").update({
     connection_mode:"central",telegram_start_key:startKey,
     telegram_bot_id:String(central.bot_id||""),telegram_bot_username:String(central.bot_username),
     telegram_deep_link:centralLink,updated_at:new Date().toISOString()
    }).eq("id",channelResult.data.id).eq("tenant_id",tenantId);
    if(update.error)throw update.error;
    return json(req,{ok:true,central_deep_link:centralLink,private_deep_link:channelResult.data.telegram_private_deep_link||null,
     private_bot_username:channelResult.data.telegram_private_bot_username||null,private_is_active:!!channelResult.data.telegram_private_is_active});
   }
   return json(req,{ok:true,central_deep_link:channelResult.data.telegram_deep_link||null,
    private_deep_link:channelResult.data.telegram_private_deep_link||null,
    private_bot_username:channelResult.data.telegram_private_bot_username||null,private_is_active:!!channelResult.data.telegram_private_is_active});
  }
  if(action==="telegram_sync"){
   const channelResult=await db.from("tenant_channels")
    .select("id,telegram_private_bot_id,telegram_private_bot_username,telegram_private_is_active")
    .eq("tenant_id",tenantId).eq("platform","telegram")
    .eq("telegram_private_is_active",true).eq("is_active",true).maybeSingle();
   if(channelResult.error)throw channelResult.error;
   if(!channelResult.data)return json(req,{error:"لا يوجد بوت خاص نشط لهذه الشركة."},409);
   const credentialsResult=await db.rpc("admin_get_tenant_telegram_credentials",{p_tenant_id:tenantId});
   if(credentialsResult.error)throw credentialsResult.error;
   const credentials=Array.isArray(credentialsResult.data)?credentialsResult.data[0]:credentialsResult.data;
   const token=String(credentials?.telegram_bot_token||"");
   const webhookSecret=String(credentials?.telegram_webhook_secret||"");
   if(!token||!webhookSecret)return json(req,{error:"بيانات البوت المحفوظة غير مكتملة. أعد إدخال التوكن."},409);
   const apiBase="https://api.telegram.org/bot"+token+"/";
   const meResponse=await fetch(apiBase+"getMe");
   const me=await meResponse.json().catch(()=>({}));
   if(!meResponse.ok||!me.ok||!me.result?.id||!me.result?.username){
    const message=String(me.description||"تعذر التحقق من البوت المحفوظ في Telegram.");
    await db.from("tenant_channels").update({telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:message,updated_at:new Date().toISOString()})
     .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
    return json(req,{error:message},502);
   }
   const webhookUrl=url.replace(/\/$/,"")+"/functions/v1/telegram-webhook";
   const infoResponse=await fetch(apiBase+"getWebhookInfo");
   let info=await infoResponse.json().catch(()=>({}));
   if(!infoResponse.ok||info.ok!==true){
    await db.from("tenant_channels").update({telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:String(info.description||"تعذر فحص Webhook"),updated_at:new Date().toISOString()})
     .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
    return json(req,{error:info.description||"تعذر قراءة حالة Webhook من Telegram."},502);
   }
   let repaired=false;
   if(String(info.result?.url||"")!==webhookUrl||Boolean(info.result?.last_error_message)){
    const setResponse=await fetch(apiBase+"setWebhook",{
     method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message","edited_message","callback_query"],drop_pending_updates:false})
    });
    const setData=await setResponse.json().catch(()=>({}));
    if(!setResponse.ok||setData.ok!==true){
     await db.from("tenant_channels").update({telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:String(setData.description||"رفض Telegram إصلاح Webhook"),updated_at:new Date().toISOString()})
      .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
     return json(req,{error:setData.description||"رفض Telegram إصلاح Webhook."},502);
    }
    repaired=true;
    const verifyResponse=await fetch(apiBase+"getWebhookInfo");
    info=await verifyResponse.json().catch(()=>({}));
    if(!verifyResponse.ok||info.ok!==true||String(info.result?.url||"")!==webhookUrl){
     await db.from("tenant_channels").update({telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:"لم يؤكد Telegram اكتمال إصلاح Webhook",updated_at:new Date().toISOString()})
      .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
     return json(req,{error:"لم يؤكد Telegram اكتمال إصلاح Webhook."},502);
    }
   }
   const privateDeepLink="https://t.me/"+me.result.username;
   const checkedAt=new Date().toISOString();
   const updated=await db.from("tenant_channels").update({
    telegram_private_bot_id:String(me.result.id),telegram_private_bot_username:String(me.result.username),
    telegram_private_deep_link:privateDeepLink,telegram_private_is_active:true,
    telegram_private_status:"connected",telegram_private_checked_at:checkedAt,
    telegram_private_last_error:info.result?.last_error_message?String(info.result.last_error_message):null,telegram_private_pending_updates:Number(info.result?.pending_update_count||0),
    onboarding_status:"active",verified_at:checkedAt,updated_at:checkedAt
   }).eq("id",channelResult.data.id).eq("tenant_id",tenantId)
    .select("id,telegram_private_is_active,connection_status").single();
   if(updated.error||!updated.data?.telegram_private_is_active)throw updated.error||new Error("تعذر تثبيت حالة اتصال البوت في قاعدة البيانات.");
   const pending=Number(info.result?.pending_update_count||0);
   const lastError=String(info.result?.last_error_message||"");
   return json(req,{ok:true,platform:"telegram",bot_username:me.result.username,private_deep_link:privateDeepLink,
    healthy:true,repaired,pending_update_count:pending,last_error_message:lastError||null,
    last_error_date:info.result?.last_error_date||null,checked_at:checkedAt,
    message:repaired?"تم إصلاح Webhook والتحقق من اتصال بوت الشركة بنجاح.":"البوت متصل وWebhook يعمل بشكل صحيح."});
  }
  if(action==="telegram_private"){
   const token=String(body.bot_token||"").trim();
   if(!token)return json(req,{error:"أدخل توكن بوت Telegram الخاص بالشركة."},400);
   const meResponse=await fetch("https://api.telegram.org/bot"+token+"/getMe");
   const me=await meResponse.json().catch(()=>({}));
   if(!meResponse.ok||!me.ok||!me.result?.id||!me.result?.username)
    return json(req,{error:me.description||"توكن Telegram غير صالح أو لا يمكن الوصول إلى البوت."},400);
   const suppliedBotLink=String(body.bot_url||"").trim();
   if(suppliedBotLink){
    let suppliedUsername="";
    if(suppliedBotLink.startsWith("@"))suppliedUsername=suppliedBotLink.slice(1);
    else if(/^https?:\/\/(?:www\.)?t\.me\//i.test(suppliedBotLink)){
     try{suppliedUsername=new URL(suppliedBotLink).pathname.split("/").filter(Boolean)[0]||"";}
     catch{return json(req,{error:"رابط البوت غير صحيح. استخدم https://t.me/اسم_البوت أو @اسم_البوت."},400);}
    }else suppliedUsername=suppliedBotLink.replace(/^@/,"");
    if(!/^[A-Za-z0-9_]{5,32}$/.test(suppliedUsername)||suppliedUsername.toLowerCase()!==String(me.result.username).toLowerCase())
     return json(req,{error:"رابط البوت لا يطابق اسم البوت الذي أعاده Telegram لهذا التوكن."},400);
   }
   const channelResult=await db.from("tenant_channels").upsert({
    tenant_id:tenantId,platform:"telegram",display_name:String(body.display_name||tenant.data.name||"Telegram"),
    is_active:true,updated_at:new Date().toISOString()
   },{onConflict:"tenant_id,platform"}).select("id,telegram_start_key,telegram_deep_link,telegram_bot_id,telegram_bot_username").single();
   if(channelResult.error)throw channelResult.error;
   const webhookSecret=secret();
   const save=await db.rpc("admin_save_tenant_channel_credentials",{
    p_channel_id:channelResult.data.id,p_tenant_id:tenantId,
    p_telegram_bot_token:token,p_telegram_webhook_secret:webhookSecret
   });
   if(save.error)throw save.error;
   const webhookUrl=url.replace(/\/$/,"")+"/functions/v1/telegram-webhook";
   const setResponse=await fetch("https://api.telegram.org/bot"+token+"/setWebhook",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message","edited_message","callback_query"],drop_pending_updates:false})
   });
   const setData=await setResponse.json().catch(()=>({}));
   if(!setResponse.ok||setData.ok!==true){
    await db.from("tenant_channels").update({telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:String(setData.description||"Telegram rejected webhook registration"),updated_at:new Date().toISOString()})
     .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
    return json(req,{error:setData.description||"تعذر تسجيل Webhook للبوت الخاص."},502);
   }
   const verifyResponse=await fetch("https://api.telegram.org/bot"+token+"/getWebhookInfo");
   const verifyData=await verifyResponse.json().catch(()=>({}));
   if(!verifyResponse.ok||verifyData.ok!==true||String(verifyData.result?.url||"")!==webhookUrl){
    const message=String(verifyData.description||"Telegram لم يؤكد عنوان Webhook المسجل.");
    await db.from("tenant_channels").update({telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:message,updated_at:new Date().toISOString()})
     .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
    return json(req,{error:message},502);
   }
   const checkedAt=new Date().toISOString();
   const privateDeepLink="https://t.me/"+String(me.result.username);
   const updated=await db.from("tenant_channels").update({
    telegram_private_bot_id:String(me.result.id),telegram_private_bot_username:String(me.result.username),
    telegram_private_deep_link:privateDeepLink,telegram_private_is_active:true,
    telegram_private_status:"connected",telegram_private_checked_at:checkedAt,
    telegram_private_last_error:verifyData.result?.last_error_message?String(verifyData.result.last_error_message):null,
    telegram_private_pending_updates:Number(verifyData.result?.pending_update_count||0),
    is_active:true,updated_at:checkedAt
   }).eq("id",channelResult.data.id).eq("tenant_id",tenantId)
    .select("id,telegram_private_is_active,telegram_private_bot_username,telegram_private_deep_link").single();
   if(updated.error||!updated.data?.telegram_private_is_active)throw updated.error||new Error("تعذر حفظ حالة البوت الخاص بعد تسجيل Webhook.");
   return json(req,{ok:true,platform:"telegram",mode:"private",bot_username:me.result.username,
    private_deep_link:privateDeepLink,healthy:true,checked_at:checkedAt,
    central_deep_link:channelResult.data.telegram_deep_link||null,
    message:"تم ربط بوت الشركة الخاص وتسجيل Webhook والتحقق منه. لم يتم تغيير البوت المركزي."});
  }
  if(action==="telegram"){
   const token=String(body.bot_token||"").trim();
   if(!token)return json(req,{error:"أدخل توكن بوت Telegram."},400);
   const meResponse=await fetch("https://api.telegram.org/bot"+token+"/getMe");
   const me=await meResponse.json().catch(()=>({}));
   if(!meResponse.ok||!me.ok||!me.result?.id||!me.result?.username)return json(req,{error:"توكن Telegram غير صالح أو لا يمكن الوصول إلى البوت."},400);
   const suppliedBotLink=String(body.bot_url||"").trim();
   if(suppliedBotLink){
    let suppliedUsername="";
    if(suppliedBotLink.startsWith("@"))suppliedUsername=suppliedBotLink.slice(1);
    else if(/^https?:\/\/(?:www\.)?t\.me\//i.test(suppliedBotLink)){
     try{suppliedUsername=new URL(suppliedBotLink).pathname.split("/").filter(Boolean)[0]||"";}
     catch{return json(req,{error:"رابط البوت غير صحيح. استخدم https://t.me/اسم_البوت أو @اسم_البوت."},400);}
    }else suppliedUsername=suppliedBotLink.replace(/^@/,"");
    if(!/^[A-Za-z0-9_]{5,32}$/.test(suppliedUsername)||suppliedUsername.toLowerCase()!==String(me.result.username).toLowerCase())
     return json(req,{error:"رابط البوت لا يطابق اسم البوت الذي أعاده Telegram لهذا التوكن."},400);
   }
   const channelResult=await db.from("tenant_channels").upsert({
    tenant_id:tenantId,platform:"telegram",display_name:String(body.display_name||tenant.data.name||"Telegram"),
    connection_mode:"central",is_active:true,updated_at:new Date().toISOString()
   },{onConflict:"tenant_id,platform"}).select("id").single();
   if(channelResult.error)throw channelResult.error;
   const webhookSecret=secret();
   const save=await db.rpc("admin_save_tenant_channel_credentials",{
    p_channel_id:channelResult.data.id,p_tenant_id:tenantId,
    p_telegram_bot_token:token,p_telegram_webhook_secret:webhookSecret
   });
   if(save.error)throw save.error;
   await db.from("tenant_channels").update({telegram_private_is_active:false,telegram_private_status:"pending",telegram_private_last_error:null,updated_at:new Date().toISOString()})
    .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
   const webhookUrl=url.replace(/\/$/,"")+"/functions/v1/telegram-webhook";
   const set=await fetch("https://api.telegram.org/bot"+token+"/setWebhook",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message","edited_message","callback_query"],drop_pending_updates:false})
   });
   const setData=await set.json().catch(()=>({}));
   if(!set.ok||!setData.ok){
    await db.from("tenant_channels").update({telegram_private_is_active:false,telegram_private_status:"error",telegram_private_checked_at:new Date().toISOString(),telegram_private_last_error:String(setData.description||"Telegram rejected webhook registration"),updated_at:new Date().toISOString()})
     .eq("id",channelResult.data.id).eq("tenant_id",tenantId);
    throw new Error(setData.description||"Telegram rejected webhook registration");
   }
   const privateDeepLink="https://t.me/"+me.result.username;
   const checkedAt=new Date().toISOString();
   const updated=await db.from("tenant_channels").update({
    telegram_private_bot_id:String(me.result.id),telegram_private_bot_username:String(me.result.username),
    telegram_private_deep_link:privateDeepLink,telegram_private_is_active:true,
    connection_status:"connected",onboarding_status:"active",verified_at:checkedAt,updated_at:checkedAt
   }).eq("id",channelResult.data.id).eq("tenant_id",tenantId)
    .select("id,telegram_private_is_active,connection_status").single();
   if(updated.error||!updated.data?.telegram_private_is_active)throw updated.error||new Error("Telegram accepted the webhook, but the bot state could not be saved.");
   return json(req,{ok:true,platform:"telegram",bot_username:me.result.username,private_deep_link:privateDeepLink,healthy:true,checked_at:checkedAt,message:"تم التحقق من بوت الشركة وحفظ حالة اتصاله بنجاح. رابط Sello المركزي لم يتغير."});
  }
  if(action==="email"){
   const address=String(body.email_address||"").trim().toLowerCase();
   const apiKey=String(body.api_key||"").trim();
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||!apiKey)return json(req,{error:"أدخل بريداً صحيحاً ومفتاح Brevo API."},400);
   const headers={"api-key":apiKey,accept:"application/json"};
   const verify=await fetch("https://api.brevo.com/v3/account",{headers});
   if(!verify.ok)return json(req,{error:"تعذر التحقق من مفتاح Brevo API."},400);
   const senderCheck=await fetch("https://api.brevo.com/v3/senders",{headers});
   const senderData=await senderCheck.json().catch(()=>({}));
   if(!senderCheck.ok)return json(req,{error:"تم التحقق من المفتاح، لكن تعذر قراءة قائمة عناوين الإرسال في Brevo."},400);
   const senders=Array.isArray(senderData.senders)?senderData.senders:[];
   const verifiedSender=senders.find((item:any)=>String(item.email||"").toLowerCase()===address&&item.active===true);
   if(!verifiedSender)return json(req,{error:"عنوان البريد غير موجود ضمن عناوين Brevo المفعّلة. أضف العنوان وتحقق منه في Brevo أولاً، ثم أعد الربط."},400);
   const channelResult=await db.from("tenant_channels").upsert({
    tenant_id:tenantId,platform:"email",display_name:String(body.display_name||tenant.data.name||"Email"),
    email_address:address,connection_mode:"private",email_provider:"brevo",
    is_active:true,connection_status:"connected",onboarding_status:"active",updated_at:new Date().toISOString()
   },{onConflict:"tenant_id,platform"}).select("id").single();
   if(channelResult.error)throw channelResult.error;
   const inboundSecret=secret();
   const save=await db.rpc("admin_save_tenant_channel_credentials",{
    p_channel_id:channelResult.data.id,p_tenant_id:tenantId,
    p_smtp_or_api_key:apiKey,p_email_webhook_secret:inboundSecret
   });
   if(save.error)throw save.error;
   return json(req,{ok:true,platform:"email",email_address:address,inbound_webhook_url:url.replace(/\/$/,"")+"/functions/v1/email-webhook?secret="+inboundSecret,message:"تم التحقق من Brevo وحفظ بيانات الإرسال. أضف رابط استقبال البريد إلى إعدادات Inbound في Brevo."});
  }
  return json(req,{error:"Unsupported action"},400);
 }catch(error){
  console.error("tenant-channel-config failed",error);
  return json(req,{error:error instanceof Error?error.message:"تعذر إعداد القناة."},500);
 }
});