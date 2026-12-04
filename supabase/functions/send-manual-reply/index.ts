import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient,findChannel,sendOutbound,json } from "../_shared/sallou-core.ts";
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type"}});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 if(!token||!url||!key)return json({error:"Authentication configuration missing"},401);
 const userClient=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await userClient.auth.getUser();
 if(auth.error||!auth.data.user)return json({error:"Unauthenticated"},401);
 let body:any;try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const tenantId=String(body.tenant_id||""),conversationId=String(body.conversation_id||""),message=String(body.message||"").trim();
 if(!tenantId||!conversationId||!message||message.length>4000)return json({error:"tenant_id, conversation_id and a message up to 4000 characters are required"},400);
 const db=adminClient();
 const member=await db.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",auth.data.user.id).maybeSingle();
 if(!member.data||!["owner","admin","manager","sales","agent"].includes(member.data.role))return json({error:"No permission for this tenant"},403);
 const conv=await db.from("conversations").select("id,tenant_id,lead_id,channel_type,tenant_channel_id,customer_external_id,last_inbound_at").eq("id",conversationId).eq("tenant_id",tenantId).single();
 if(conv.error)return json({error:"Conversation not found"},404);
 if(!conv.data.tenant_channel_id)return json({error:"Conversation is not linked to a configured channel"},409);
 const lookup=conv.data.channel_type==="whatsapp"?(body.phone_number_id||""):conv.data.channel_type==="telegram"?conv.data.tenant_channel_id:(body.email_address||"");\n const channel=await findChannel(db,conv.data.channel_type,lookup);
 // The channel lookup is resolved by channel id for Telegram and phone_number_id for WhatsApp.
 let resolved=channel;
 if((conv.data.channel_type==="whatsapp"||conv.data.channel_type==="email")&&!resolved){
  const {data}=await db.from("tenant_channels").select("phone_number_id,email_address").eq("id",conv.data.tenant_channel_id).eq("tenant_id",tenantId).single();
  if(data?.phone_number_id)resolved=await findChannel(db,"whatsapp",data.phone_number_id);\n  else if(data?.email_address)resolved=await findChannel(db,"email",data.email_address);
 }
 if(!resolved)return json({error:"Channel credentials unavailable"},404);
 const lead=await db.from("leads").select("id,phone_e164,external_customer_id,email").eq("id",conv.data.lead_id).eq("tenant_id",tenantId).single();
 if(lead.error)return json({error:"Lead not found"},404);
 const recipient=conv.data.channel_type==="telegram"?String(conv.data.customer_external_id||lead.data.external_customer_id||""):conv.data.channel_type==="email"?String(lead.data.email||""):String(lead.data.phone_e164||body.recipient||"");
 if(!recipient)return json({error:"Customer destination is missing"},409);
 if(conv.data.channel_type==="whatsapp"){
  const last=conv.data.last_inbound_at?new Date(conv.data.last_inbound_at).getTime():0;
  if(!last||Date.now()-last>24*60*60*1000)return json({error:"انتهت نافذة خدمة واتساب 24 ساعة. أرسل قالب Utility معتمداً من Meta؛ لا يمكن إرسال نص حر."},409);
 }
 try{
  const sent=await sendOutbound(db,resolved,conv.data.channel_type,recipient,message,{id:conversationId},{id:lead.data.id},"manual","service","manual:"+auth.data.user.id+":"+crypto.randomUUID());
  await db.from("conversations").update({is_human_takeover:true,auto_reply_enabled:false,takeover_by:auth.data.user.id,takeover_at:new Date().toISOString()}).eq("id",conversationId).eq("tenant_id",tenantId);
  return json({ok:true,provider_message_id:sent.id,cost:sent.cost});
 }catch(e){return json({error:e instanceof Error?e.message:"Send failed"},502);}
});