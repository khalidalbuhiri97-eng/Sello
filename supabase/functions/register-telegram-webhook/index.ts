import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import {adminClient,findChannel,json} from "../_shared/sallou-core.ts";
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type"}});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const authHeader=req.headers.get("Authorization")||"",jwt=authHeader.replace(/^Bearer\s+/i,"");
 const url=Deno.env.get("SUPABASE_URL")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 if(!jwt||!anon)return json({error:"Authentication required"},401);
 const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+jwt}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:userError}=await userClient.auth.getUser();
 if(userError||!userData.user)return json({error:"Invalid user session"},401);
 let body:any;try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const tenantId=String(body.tenant_id||""),channelId=String(body.channel_id||"");
 if(!tenantId||!channelId)return json({error:"tenant_id and channel_id are required"},400);
 const db=adminClient();
 const member=await db.from("tenant_members").select("role").eq("tenant_id",tenantId).eq("user_id",userData.user.id).maybeSingle();
 if(!member.data||!["owner","admin","manager"].includes(member.data.role))return json({error:"Insufficient tenant role"},403);
 const channel=await findChannel(db,"telegram",channelId);
 if(!channel||channel.tenant_id!==tenantId||!channel.telegram_bot_token)return json({error:"Telegram channel credentials not found"},404);
 const webhookUrl=url+"/functions/v1/telegram-webhook?channel_id="+encodeURIComponent(channelId);
 const result=await fetch("https://api.telegram.org/bot"+channel.telegram_bot_token+"/setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:webhookUrl,secret_token:channel.telegram_webhook_secret,allowed_updates:["message","edited_message"],drop_pending_updates:false})});
 const data=await result.json().catch(()=>({}));
 if(!result.ok||!data.ok)return json({error:data.description||"Telegram rejected webhook registration",details:data},502);
 await db.from("tenant_channels").update({connection_status:"connected"}).eq("id",channelId).eq("tenant_id",tenantId);
 return json({ok:true,webhook_url:webhookUrl,result:data.result});
});