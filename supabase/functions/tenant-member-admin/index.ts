import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const url=Deno.env.get("SUPABASE_URL")||"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 if(!url||!anon||!service)return json({error:"Server configuration is incomplete"},500);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\\s+/i,"");
 if(!token)return json({error:"Authentication required"},401);
 const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await userClient.auth.getUser();
 if(authError||!user)return json({error:"Invalid session"},401);
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let body:any;
 try{body=await req.json();}catch{return json({error:"Invalid JSON body"},400);}
 const tenantId=String(body.tenant_id||"");
 const action=String(body.action||"");
 if(!tenantId)return json({error:"tenant_id is required"},400);
 const {data:actor,error:actorError}=await admin.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",user.id).maybeSingle();
 if(actorError||!actor||!["owner","admin","manager"].includes(actor.role))return json({error:"ليس لديك صلاحية إدارة أعضاء هذه الشركة."},403);

 if(action==="invite"){
  const email=String(body.email||"").trim().toLowerCase();
  const role=String(body.role||"agent");
  if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||email.length>254)return json({error:"أدخل بريداً إلكترونياً صحيحاً."},400);
  if(!["manager","accountant","sales","agent","viewer"].includes(role))return json({error:"الدور المطلوب غير مسموح."},400);
  if(actor.role==="manager"&&!["accountant","sales","agent","viewer"].includes(role))return json({error:"المدير المفوض لا يستطيع إنشاء مدير مفوض آخر."},403);
  const {error:reserveError}=await admin.rpc("reserve_tenant_member_seat",{p_tenant_id:tenantId,p_actor_id:user.id,p_email:email,p_role:role});
  if(reserveError)return json({error:reserveError.message.includes("SUBSCRIPTION_MEMBER_LIMIT")?"وصلت مساحة الشركة إلى الحد الأقصى للأعضاء في خطتها الحالية. قم بترقية الاشتراك لإضافة مقعد جديد.":reserveError.message},409);
  const redirectTo=Deno.env.get("TENANT_INVITE_REDIRECT_URL")||undefined;
  const invited=await admin.auth.admin.inviteUserByEmail(email,{redirectTo,data:{tenant_invite:true}});
  if(invited.error){
   await admin.rpc("release_tenant_member_seat",{p_tenant_id:tenantId,p_email:email});
   return json({error:invited.error.message},400);
  }
  const newUser=invited.data.user;
  if(!newUser?.id){
   await admin.rpc("release_tenant_member_seat",{p_tenant_id:tenantId,p_email:email});
   return json({error:"لم يتم إنشاء مستخدم الدعوة."},502);
  }
  const {error:memberError}=await admin.from("tenant_members").insert({tenant_id:tenantId,user_id:newUser.id,role});
  await admin.rpc("release_tenant_member_seat",{p_tenant_id:tenantId,p_email:email});
  if(memberError)return json({error:"تم إرسال الدعوة لكن تعذر ربط العضوية. يرجى مراجعة مدير المنصة. "+memberError.message},500);
  return json({ok:true,user_id:newUser.id,role});
 }

 if(action==="remove"){
  const targetId=String(body.user_id||"");
  if(!targetId||targetId===user.id)return json({error:"لا يمكن إلغاء تفويض حسابك من هنا."},400);
  const {data:target,error:targetError}=await admin.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",targetId).maybeSingle();
  if(targetError||!target)return json({error:"العضو غير موجود في هذه الشركة."},404);
  if(target.role==="owner"||target.role==="admin"&&actor.role==="manager"||target.role==="manager"&&actor.role==="manager")return json({error:"لا تملك صلاحية إلغاء هذا الدور."},403);
  const {error:deleteError}=await admin.from("tenant_members").delete().eq("tenant_id",tenantId).eq("user_id",targetId);
  if(deleteError)return json({error:deleteError.message},500);
  return json({ok:true});
 }
 return json({error:"Unsupported action"},400);
});
