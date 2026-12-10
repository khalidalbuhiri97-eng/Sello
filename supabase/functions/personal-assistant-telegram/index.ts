import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors=(req:Request)=>({
 "Access-Control-Allow-Origin":req.headers.get("origin")||"*",
 "Access-Control-Allow-Headers":req.headers.get("access-control-request-headers")||"authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
 "Access-Control-Allow-Methods":"POST, OPTIONS",
 "Access-Control-Max-Age":"86400",
 "Vary":"Origin, Access-Control-Request-Headers",
});
const reply=(req:Request,body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors(req),"Content-Type":"application/json","Cache-Control":"no-store"}});
const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,"0")).join("");
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(req)});
 if(req.method!=="POST")return reply(req,{error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")||"";
 const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return reply(req,{error:"Server configuration incomplete"},503);
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))return reply(req,{error:"يلزم تسجيل الدخول."},401);
 const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:user,error:userError}=await client.auth.getUser();
 if(userError||!user.user)return reply(req,{error:"جلسة الدخول غير صالحة."},401);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:any;try{body=await req.json();}catch{return reply(req,{error:"طلب غير صالح."},400);}
 const action=String(body.action||"activate");
 if(action==="sync"){
  const {data:profile,error:profileError}=await db.from("personal_assistant_profiles")
   .select("user_id,telegram_private_bot_id,telegram_private_bot_username,telegram_private_is_active")
   .eq("user_id",user.user.id).maybeSingle();
  if(profileError||!profile)return reply(req,{error:"لم يتم إعداد ملف المساعد الشخصي."},404);
  if(!profile.telegram_private_is_active||!profile.telegram_private_bot_id)
   return reply(req,{error:"لا يوجد بوت شخصي نشط لفحصه."},409);
  const saved=await db.rpc("admin_get_personal_assistant_telegram_credentials",{p_user_id:user.user.id});
  if(saved.error)throw saved.error;
  const credential=Array.isArray(saved.data)?saved.data[0]:saved.data;
  const savedToken=String(credential?.bot_token||"");
  const webhookSecret=String(credential?.webhook_secret||"");
  if(!savedToken||!webhookSecret)return reply(req,{error:"بيانات اتصال البوت غير مكتملة. أعد ربط البوت."},409);
  const api="https://api.telegram.org/bot"+savedToken+"/";
  const meResponse=await fetch(api+"getMe");
  const me=await meResponse.json().catch(()=>({}));
  if(!meResponse.ok||!me.ok||String(me.result?.id)!==String(profile.telegram_private_bot_id))
   return reply(req,{error:me.description||"هوية البوت المحفوظ لا تطابق بيانات Telegram."},502);
  const baseUrl=url.endsWith("/")?url.slice(0,-1):url;
  const webhookUrl=baseUrl+"/functions/v1/telegram-webhook";
  const infoResponse=await fetch(api+"getWebhookInfo");
  let info=await infoResponse.json().catch(()=>({}));
  if(!infoResponse.ok||info.ok!==true)return reply(req,{error:info.description||"تعذر قراءة حالة Webhook."},502);
  let repaired=false;
  if(String(info.result?.url||"")!==webhookUrl||Boolean(info.result?.last_error_message)){
   const setResponse=await fetch(api+"setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message","edited_message","callback_query"],drop_pending_updates:false})});
   const set=await setResponse.json().catch(()=>({}));
   if(!setResponse.ok||set.ok!==true)return reply(req,{error:set.description||"فشل إصلاح Webhook."},502);
   repaired=true;
   const verifyResponse=await fetch(api+"getWebhookInfo");
   info=await verifyResponse.json().catch(()=>({}));
   if(!verifyResponse.ok||info.ok!==true||String(info.result?.url||"")!==webhookUrl)
    return reply(req,{error:"لم يؤكد Telegram اكتمال إصلاح Webhook."},502);
  }
  return reply(req,{ok:true,healthy:true,repaired,bot_username:me.result.username,pending_update_count:Number(info.result?.pending_update_count||0),last_error_message:info.result?.last_error_message||null,checked_at:new Date().toISOString(),message:repaired?"تم إصلاح Webhook والتحقق من بوت المساعد الشخصي.":"بوت المساعد الشخصي متصل ويعمل."});
 }
 if(action!=="activate")return reply(req,{error:"إجراء غير معروف."},400);
 const token=String(body.bot_token||"").trim();
 const supplied=String(body.bot_url||"").trim();
 if(!token||!supplied)return reply(req,{error:"أدخل توكن البوت ورابطه."},400);
 const meResponse=await fetch("https://api.telegram.org/bot"+token+"/getMe");
 const me=await meResponse.json().catch(()=>({}));
 if(!meResponse.ok||!me.ok||!me.result?.id||!me.result?.username)return reply(req,{error:me.description||"توكن Telegram غير صالح."},400);
 let username="";
 if(supplied.startsWith("@"))username=supplied.slice(1);
 else if(/^https?:\/\/(?:www\.)?t\.me\//i.test(supplied)){try{username=new URL(supplied).pathname.split("/").filter(Boolean)[0]||"";}catch{return reply(req,{error:"رابط البوت غير صحيح."},400);}}
 else username=supplied.replace(/^@/,"");
 if(!/^[A-Za-z0-9_]{5,32}$/.test(username)||username.toLowerCase()!==String(me.result.username).toLowerCase())return reply(req,{error:"رابط البوت لا يطابق اسم البوت الذي أعاده Telegram لهذا التوكن."},400);
 const {data:profile,error:profileError}=await db.from("personal_assistant_profiles").select("user_id").eq("user_id",user.user.id).maybeSingle();
 if(profileError||!profile)return reply(req,{error:"لم يتم إعداد ملف المساعد الشخصي."},404);
 const webhookSecret=secret();
 const saved=await db.rpc("save_personal_telegram_credentials",{p_user_id:user.user.id,p_bot_token:token,p_webhook_secret:webhookSecret});
 if(saved.error)throw saved.error;
 const webhookUrl=url.replace(/\/$/,"")+"/functions/v1/telegram-webhook";
 const set=await fetch("https://api.telegram.org/bot"+token+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message","edited_message","callback_query"],drop_pending_updates:false})});
 const result=await set.json().catch(()=>({}));
 if(!set.ok||result.ok!==true){await db.from("personal_assistant_profiles").update({telegram_private_is_active:false}).eq("user_id",user.user.id);return reply(req,{error:result.description||"تعذر تسجيل Webhook لدى Telegram."},502);}
 const link="https://t.me/"+me.result.username;
 const updated=await db.from("personal_assistant_profiles").update({telegram_private_bot_id:String(me.result.id),telegram_private_bot_username:String(me.result.username),telegram_private_deep_link:link,telegram_private_is_active:true,updated_at:new Date().toISOString()}).eq("user_id",user.user.id);
 if(updated.error)throw updated.error;
 return reply(req,{ok:true,bot_username:me.result.username,deep_link:link,message:"تم تفعيل بوت مساعدك الشخصي تلقائياً."});
});