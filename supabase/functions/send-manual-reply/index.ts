import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient,findChannel,sendOutbound,json } from "../_shared/sallou-core.ts";

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return json({ok:true});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 const url=Deno.env.get("SUPABASE_URL")||"";
 const key=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 if(!token||!url||!key)return json({error:"Authentication configuration missing"},401);
 const userClient=createClient(url,key,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await userClient.auth.getUser();
 if(auth.error||!auth.data.user)return json({error:"Unauthenticated"},401);
 let body:any;try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const tenantId=String(body.tenant_id||"");
 const conversationId=String(body.conversation_id||"");
 const message=String(body.message||"").trim();
 if(!tenantId||!conversationId||!message||message.length>4000)return json({error:"tenant_id, conversation_id and a message up to 4000 characters are required"},400);
 const db=adminClient();
 const [member,conv]=await Promise.all([
  db.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",auth.data.user.id).maybeSingle(),
  db.from("conversations").select("id,tenant_id,lead_id,channel_type,tenant_channel_id,customer_external_id,last_inbound_at").eq("id",conversationId).eq("tenant_id",tenantId).single()
 ]);
 if(!member.data||!["owner","admin","manager","sales","agent"].includes(member.data.role))return json({error:"No permission for this tenant"},403);
 if(conv.error)return json({error:"Conversation not found"},404);
 
 let channel:any,lead:any;
 const leadPromise=db.from("leads").select("id,phone_e164,external_customer_id,email").eq("id",conv.data.lead_id).eq("tenant_id",tenantId).single();
 if(!conv.data.tenant_channel_id){
  if(conv.data.channel_type!=="whatsapp")return json({error:"Conversation is not linked to a configured channel"},409);
  const phoneId=Deno.env.get("WHATSAPP_HUB_PHONE_NUMBER_ID")||"";
  const accessToken=Deno.env.get("WHATSAPP_HUB_ACCESS_TOKEN")||"";
  lead=await leadPromise;
  if(lead.error)return json({error:"Lead not found"},404);
  if(!phoneId||!accessToken)return json({error:"Unified WhatsApp Hub is not configured"},409);
  channel={channel_id:null,tenant_id:tenantId,platform:"whatsapp",phone_number_id:phoneId,bot_username:null,
   display_name:"Sello Hub",onboarding_status:"active",is_active:true,telegram_bot_id:null,email_address:null,
   smtp_or_api_key:null,email_webhook_secret:null,waba_id:null,access_token:accessToken,verify_token:null,
   telegram_bot_token:null,telegram_webhook_secret:null,meta_base_cost:0,per_message_markup_amount:0,
   markup_percentage:0,telegram_message_cost:0};
 }else{
  const [channelRow,leadResult]=await Promise.all([
   db.from("tenant_channels").select("id,platform,phone_number_id,email_address,is_active,onboarding_status,connection_mode,telegram_message_cost").eq("id",conv.data.tenant_channel_id).eq("tenant_id",tenantId).single(),
   leadPromise
  ]);
  lead=leadResult;
  if(lead.error)return json({error:"Lead not found"},404);
  if(channelRow.error||!channelRow.data.is_active)return json({error:"Channel is not active"},409);
  if(conv.data.channel_type==="telegram"){
   channel=await findChannel(db,"telegram",channelRow.data.id);
   if(!channel&&channelRow.data.connection_mode==="private")return json({error:"Private Telegram bot credentials unavailable"},404);
   if(!channel)channel={
    channel_id:channelRow.data.id,tenant_id:tenantId,platform:"telegram",phone_number_id:null,
    bot_username:null,display_name:null,onboarding_status:"active",is_active:true,telegram_bot_id:null,
    email_address:null,smtp_or_api_key:null,email_webhook_secret:null,waba_id:null,access_token:null,
    verify_token:null,telegram_bot_token:null,telegram_webhook_secret:null,meta_base_cost:0,
    per_message_markup_amount:0,markup_percentage:0,telegram_message_cost:Number(channelRow.data.telegram_message_cost||0)
   };
  }else{
   const lookup=conv.data.channel_type==="whatsapp"?String(channelRow.data.phone_number_id||""):String(channelRow.data.email_address||"");
   channel=await findChannel(db,conv.data.channel_type,lookup);
   if(!channel)return json({error:"Channel credentials unavailable"},404);
  }
 }
 const recipient=conv.data.channel_type==="telegram"?String(conv.data.customer_external_id||lead.data.external_customer_id||""):conv.data.channel_type==="email"?String(lead.data.email||""):String(conv.data.customer_external_id||lead.data.phone_e164||"");
 if(!recipient)return json({error:"Customer destination is missing"},409);
 if(conv.data.channel_type==="whatsapp"){
  const last=conv.data.last_inbound_at?new Date(conv.data.last_inbound_at).getTime():0;
  if(!last||Date.now()-last>24*60*60*1000)return json({error:"انتهت نافذة خدمة واتساب 24 ساعة. أرسل قالب Utility معتمداً من Meta؛ لا يمكن إرسال نص حر."},409);
 }
 try{
  const sent=await sendOutbound(db,channel,conv.data.channel_type,recipient,message,{id:conversationId},{id:lead.data.id},"manual","service","manual:"+auth.data.user.id+":"+crypto.randomUUID());
  // Preserve explicit employee mode until the employee leaves through the inbox header control.
  return json({ok:true,provider_message_id:sent.id,cost:sent.cost});
 }catch(error){
  return json({error:error instanceof Error?error.message:"Send failed"},502);
 }
});