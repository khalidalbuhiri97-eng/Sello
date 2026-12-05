import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={
 "Access-Control-Allow-Origin":"*",
 "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info",
 "Access-Control-Allow-Methods":"POST,OPTIONS"
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const digits=(value:string)=>value.replace(/\D/g,"");

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const authorization=req.headers.get("Authorization")||"";
 if(!authorization)return json({error:"Authentication required"},401);
 const url=Deno.env.get("SUPABASE_URL")||"";
 const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return json({error:"Supabase server configuration is incomplete"},503);
 const userClient=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await userClient.auth.getUser();
 if(auth.error||!auth.data.user)return json({error:"Invalid session"},401);
 const body=await req.json().catch(()=>null);
 const tenantId=String(body?.tenant_id||"");
 const action=String(body?.action||"get");
 if(!tenantId)return json({error:"tenant_id is required"},400);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const membership=await db.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",auth.data.user.id).maybeSingle();
 if(membership.error||!membership.data)return json({error:"Workspace access denied"},403);
 if(action==="update"&&!["owner","admin"].includes(String(membership.data.role)))return json({error:"Only the workspace owner or admin can edit store identity"},403);
 if(action==="get"){
  const [tenant,quota]=await Promise.all([
   db.from("tenants").select("id,name,store_code,owner_phone,logo_url,welcome_message,brand_logo_url").eq("id",tenantId).single(),
   db.from("tenant_quotas").select("monthly_quota,used_count,reset_at,period_start").eq("tenant_id",tenantId).order("period_start",{ascending:false}).limit(1).maybeSingle()
  ]);
  if(tenant.error)return json({error:"Store not found"},404);
  const phone=digits(Deno.env.get("WHATSAPP_HUB_DISPLAY_NUMBER")||Deno.env.get("WHATSAPP_HUB_PHONE_NUMBER")||"");
  const hubConfigured=!!phone&&!!Deno.env.get("WHATSAPP_HUB_PHONE_NUMBER_ID")&&!!Deno.env.get("WHATSAPP_HUB_ACCESS_TOKEN")&&!!Deno.env.get("WHATSAPP_HUB_VERIFY_TOKEN")&&!!Deno.env.get("META_APP_SECRET");
  return json({
   ok:true,tenant:tenant.data,
   hub:{configured:hubConfigured,display_number:phone},
   quota:quota.data||{monthly_quota:0,used_count:0,reset_at:null}
  });
 }
 if(action!=="update")return json({error:"Unsupported action"},400);
 const name=String(body?.name||"").trim();
 const storeCode=String(body?.store_code||"").trim().toLowerCase();
 const ownerPhone=digits(String(body?.owner_phone||""));
 const logoUrl=String(body?.logo_url||"").trim();
 const welcome=String(body?.welcome_message||"").trim();
 if(name.length<2||name.length>160)return json({error:"اسم المتجر يجب أن يكون بين حرفين و160 حرفاً."},400);
 if(!/^store_[a-z0-9]{6,20}$/.test(storeCode))return json({error:"رمز المتجر يجب أن يكون بصيغة store_ متبوعة من 6 إلى 20 حرفاً أو رقماً."},400);
 if(ownerPhone&&(ownerPhone.length<8||ownerPhone.length>15))return json({error:"رقم التواصل يجب أن يكون دولياً ويحتوي من 8 إلى 15 رقماً."},400);
 if(logoUrl&&!/^https:\/\//i.test(logoUrl))return json({error:"رابط الشعار يجب أن يبدأ بـ https://"},400);
 if(welcome.length>1200)return json({error:"رسالة الترحيب طويلة جداً."},400);
 const updated=await db.from("tenants").update({
  name,store_code:storeCode,owner_phone:ownerPhone||null,logo_url:logoUrl||null,
  welcome_message:welcome||null,updated_at:new Date().toISOString()
 }).eq("id",tenantId).select("id,name,store_code,owner_phone,logo_url,welcome_message").single();
 if(updated.error){
  if(updated.error.code==="23505")return json({error:"رمز المتجر مستخدم بالفعل. اختر رمزاً آخر."},409);
  return json({error:updated.error.message},400);
 }
 return json({ok:true,tenant:updated.data});
});
