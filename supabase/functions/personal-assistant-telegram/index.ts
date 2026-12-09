import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,"0")).join("");
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")||"";
 const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return reply({error:"Server configuration incomplete"},503);
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))return reply({error:"يلزم تسجيل الدخول."},401);
 const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:user,error:userError}=await client.auth.getUser();
 if(userError||!user.user)return reply({error:"جلسة الدخول غير صالحة."},401);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:any;try{body=await req.json();}catch{return reply({error:"طلب غير صالح."},400);}
 const token=String(body.bot_token||"").trim();
 const supplied=String(body.bot_url||"").trim();
 if(!token||!supplied)return reply({error:"أدخل توكن البوت ورابطه."},400);
 const meResponse=await fetch("https://api.telegram.org/bot"+token+"/getMe");
 const me=await meResponse.json().catch(()=>({}));
 if(!meResponse.ok||!me.ok||!me.result?.id||!me.result?.username)return reply({error:me.description||"توكن Telegram غير صالح."},400);
 let username="";
 if(supplied.startsWith("@"))username=supplied.slice(1);
 else if(/^https?:\/\/(?:www\.)?t\.me\//i.test(supplied)){try{username=new URL(supplied).pathname.split("/").filter(Boolean)[0]||"";}catch{return reply({error:"رابط البوت غير صحيح."},400);}}
 else username=supplied.replace(/^@/,"");
 if(!/^[A-Za-z0-9_]{5,32}$/.test(username)||username.toLowerCase()!==String(me.result.username).toLowerCase())return reply({error:"رابط البوت لا يطابق اسم البوت الذي أعاده Telegram لهذا التوكن."},400);
 const {data:profile,error:profileError}=await db.from("personal_assistant_profiles").select("user_id").eq("user_id",user.user.id).maybeSingle();
 if(profileError||!profile)return reply({error:"لم يتم إعداد ملف المساعد الشخصي."},404);
 const webhookSecret=secret();
 const saved=await db.rpc("save_personal_telegram_credentials",{p_user_id:user.user.id,p_bot_token:token,p_webhook_secret:webhookSecret});
 if(saved.error)throw saved.error;
 const webhookUrl=url.replace(/\/$/,"")+"/functions/v1/telegram-webhook";
 const set=await fetch("https://api.telegram.org/bot"+token+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:webhookUrl,secret_token:webhookSecret,allowed_updates:["message","edited_message","callback_query"],drop_pending_updates:false})});
 const result=await set.json().catch(()=>({}));
 if(!set.ok||result.ok!==true){await db.from("personal_assistant_profiles").update({telegram_private_is_active:false}).eq("user_id",user.user.id);return reply({error:result.description||"تعذر تسجيل Webhook لدى Telegram."},502);}
 const link="https://t.me/"+me.result.username;
 const updated=await db.from("personal_assistant_profiles").update({telegram_private_bot_id:String(me.result.id),telegram_private_bot_username:String(me.result.username),telegram_private_deep_link:link,telegram_private_is_active:true,updated_at:new Date().toISOString()}).eq("user_id",user.user.id);
 if(updated.error)throw updated.error;
 return reply({ok:true,bot_username:me.result.username,deep_link:link,message:"تم تفعيل بوت مساعدك الشخصي تلقائياً."});
});