import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const validPath=(p:unknown)=>typeof p==="string"&&p.startsWith("/")&&!p.startsWith("//")&&!p.includes("\\")&&!/^[a-z]+:/i.test(p);
function baseUrl(v:unknown){if(typeof v!=="string")throw Error("رابط API مطلوب");const u=new URL(v);if(u.protocol!=="https:"||u.username||u.password||/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)||u.hostname.endsWith(".local"))throw Error("يجب استخدام رابط HTTPS عام وآمن.");return u.toString().replace(/\/$/,"");}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"Method not allowed"},405);
try{
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");if(!token)return json({error:"يلزم تسجيل الدخول"},401);
 const url=Deno.env.get("SUPABASE_URL")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}}});const {data:u,error:ue}=await userClient.auth.getUser();if(ue||!u.user)return json({error:"جلسة غير صالحة"},401);
 const admin=createClient(url,service),b=await req.json(),tenant_id=String(b.tenant_id||"");
 const {data:m}=await admin.from("tenant_members").select("role").eq("tenant_id",tenant_id).eq("user_id",u.user.id).maybeSingle();
 if(!m||!["owner","admin","manager"].includes(m.role))return json({error:"لا تملك صلاحية إدارة التكامل"},403);
 if(b.action==="save"){
  const provider=String(b.provider_name||"").trim(),base=baseUrl(b.base_url),secret=String(b.api_secret||"").trim(),auth=b.auth_type==="api_key"?"api_key":"bearer",header=String(b.api_key_header||"X-API-Key"),endpoints=b.endpoint_map||{};
  if(!provider||!secret)return json({error:"اسم النظام ومفتاح القراءة مطلوبان"},400);
  if(auth==="api_key"&&!/^[A-Za-z0-9-]{2,64}$/.test(header))return json({error:"اسم ترويسة المفتاح غير صالح"},400);
  for(const [k,p] of Object.entries(endpoints))if(!/^[a-z_]{2,40}$/.test(k)||!validPath(p))return json({error:"مسار API غير صالح"},400);
  const {data:x,error:xe}=await admin.from("tenant_integrations").upsert({tenant_id,provider_name:provider,base_url:base,auth_type:auth,api_key_header:header,endpoint_map:endpoints,read_only:true,status:"pending",last_error:null,updated_at:new Date().toISOString()},{onConflict:"tenant_id,provider_name"}).select("id").single();if(xe)throw xe;
  const {error:se}=await admin.from("tenant_integration_credentials").upsert({integration_id:x.id,tenant_id,api_secret:secret,updated_at:new Date().toISOString()},{onConflict:"integration_id"});if(se)throw se;
  return json({ok:true,integration_id:x.id,read_only:true,message:"تم حفظ إعدادات التكامل بصلاحية قراءة فقط."});
 }
 const {data:i}=await admin.from("tenant_integrations").select("*").eq("id",b.integration_id).eq("tenant_id",tenant_id).maybeSingle();if(!i)return json({error:"التكامل غير موجود"},404);if(i.read_only!==true)return json({error:"وضع القراءة فقط إلزامي"},403);
 const {data:c}=await admin.from("tenant_integration_credentials").select("api_secret").eq("integration_id",i.id).eq("tenant_id",tenant_id).maybeSingle();if(!c?.api_secret)throw Error("بيانات المصادقة غير مكتملة");
 if(b.action!=="read"&&b.action!=="test")return json({error:"إجراء غير مدعوم"},400);
 const resource=String(b.resource||(b.action==="test"?"items":"")),path=i.endpoint_map?.[resource];if(!validPath(path))return json({error:"مسار القراءة غير مضبوط لهذا المورد"},400);
 const base=baseUrl(i.base_url),target=new URL(path,base);if(target.origin!==new URL(base).origin)throw Error("المسار غير مسموح");
 const h=new Headers({"Accept":"application/json"});if(i.auth_type==="api_key")h.set(i.api_key_header||"X-API-Key",c.api_secret);else h.set("Authorization","Bearer "+c.api_secret);
 const response=await fetch(target,{method:"GET",headers:h,signal:AbortSignal.timeout(15000),redirect:"error"}),raw=await response.text();if(raw.length>2000000)throw Error("حجم الاستجابة يتجاوز 2MB");if(!response.ok)throw Error("فشل طلب القراءة HTTP "+response.status);
 let data;try{data=JSON.parse(raw)}catch{throw Error("استجابة API ليست JSON صالحاً")};
 await admin.from("tenant_integrations").update({status:"connected",last_tested_at:new Date().toISOString(),last_sync_at:b.action==="read"?new Date().toISOString():i.last_sync_at,last_error:null}).eq("id",i.id);
 return json({ok:true,read_only:true,resource,data});
}catch(e){return json({error:e instanceof Error?e.message:"خطأ غير متوقع"},400)}
});