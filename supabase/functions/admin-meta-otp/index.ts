import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const adminClient = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const corsHeaders: Record<string, string> = {
 "Access-Control-Allow-Origin": "*",
 "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-application-name, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
 "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
function json(body: unknown, status = 200) {
 return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

const GRAPH = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") || "v22.0";
function response(body: unknown, status = 200) {
 return json(body, status);
}
async function getUser(req: Request) {
 const authHeader = req.headers.get("Authorization") || "";
 const jwt = authHeader.replace(/^Bearer\s+/i, "");
 const url = Deno.env.get("SUPABASE_URL") || "";
 const key = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
 if (!jwt || !url || !key) return null;
 const client = createClient(url, key, { global: { headers: { Authorization: "Bearer " + jwt } }, auth: { persistSession: false, autoRefreshToken: false } });
 const result = await client.auth.getUser();
 return result.error || !result.data.user ? null : result.data.user;
}
async function hasPlatformPermission(db: any, userId: string, permission: string) {
 const { data, error } = await db.rpc("admin_user_has_platform_permission", {
  p_user_id: userId, p_permission: permission
 });
 if (error) throw error;
 return data === true;
}
Deno.serve(async (req: Request) => {
 if (req.method === "OPTIONS") return response({ ok: true });
 if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);
 const user = await getUser(req);
 if (!user) return response({ error: "Unauthenticated" }, 401);
 let body: any;
 try { body = await req.json(); } catch { return response({ error: "Invalid JSON" }, 400); }
 const action = String(body.action || "");
 const db = adminClient();
 try {
  if (action === "verify_otp") {
   const tenantId = String(body.tenant_id || ""), channelId = String(body.channel_id || "");
   const code = String(body.code || "").replace(/\s/g, "");
   const pin = String(body.registration_pin || "").replace(/\s/g, "");
   if (!tenantId || !channelId || !/^\d{6}$/.test(code) || !/^\d{6}$/.test(pin)) return response({ error: "أدخل رمز Meta المكوّن من 6 أرقام ورمز PIN من 6 أرقام." }, 400);
   const member = await db.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
   if (!member.data || !["owner", "admin", "manager"].includes(member.data.role)) return response({ error: "غير مصرح لهذا المستخدم بإكمال اعتماد القناة." }, 403);
   const channelResult = await db.from("tenant_channels").select("id,tenant_id,phone_number_id,waba_id,onboarding_status").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "whatsapp").single();
   if (channelResult.error || channelResult.data.onboarding_status !== "admin_approved_otp_sent" || !channelResult.data.phone_number_id) return response({ error: "القناة ليست بانتظار التحقق." }, 409);
   if (!channelResult.data.waba_id) return response({ error: "أدخل WABA ID في إعدادات القناة أولاً." }, 409);
   const secretResult = await db.rpc("admin_get_channel_credentials", { p_channel_id: channelId, p_tenant_id: tenantId });
   if (secretResult.error || !secretResult.data.access_token) return response({ error: "لم يضبط مدير المنصة رمز وصول Meta لهذه القناة." }, 409);
   const base = "https://graph.facebook.com/" + GRAPH + "/" + channelResult.data.phone_number_id;
   const verified = await fetch(base + "/verify_code", { method: "POST", headers: { Authorization: "Bearer " + secretResult.data.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
   const verifyData = await verified.json().catch(() => ({}));
   if (!verified.ok) return response({ error: verifyData?.error?.message || "Meta رفض رمز التحقق." }, 422);
   const registered = await fetch(base + "/register", { method: "POST", headers: { Authorization: "Bearer " + secretResult.data.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", pin }) });
   const registerData = await registered.json().catch(() => ({}));
   if (!registered.ok || registerData?.success !== true) return response({ error: registerData?.error?.message || "تم التحقق من الرمز لكن فشل تسجيل رقم واتساب في Cloud API." }, 422);
   const subscription = await fetch("https://graph.facebook.com/" + GRAPH + "/" + channelResult.data.waba_id + "/subscribed_apps", { method: "POST", headers: { Authorization: "Bearer " + secretResult.data.access_token } });
   const subscriptionData = await subscription.json().catch(() => ({}));
   const complete = await db.rpc("customer_complete_channel_verification", { p_channel_id: channelId, p_verified: true });
   if (complete.error) throw complete.error;
   if (!subscription.ok || subscriptionData?.success !== true) {
    await db.from("tenant_channels").update({ connection_status: "error", admin_notes: "Phone registered; WABA webhook subscription needs retry: " + String(subscriptionData?.error?.message || "Meta subscription failed"), updated_at: new Date().toISOString() }).eq("id", channelId).eq("tenant_id", tenantId);
    return response({ ok: true, webhook_subscribed: false, warning: subscriptionData?.error?.message || "تعذر اشتراك تطبيق Meta في Webhook تلقائياً. أعد المحاولة من لوحة المدير.", message: "تم اعتماد الرقم، لكن ربط استقبال الرسائل يحتاج إعادة محاولة من لوحة المدير." });
   }
   await db.from("tenant_channels").update({ connection_status: "connected", admin_notes: null, updated_at: new Date().toISOString() }).eq("id", channelId).eq("tenant_id", tenantId);
   return response({ ok: true, webhook_subscribed: true, message: "تم اعتماد رقم واتساب وربط Webhook واستقبال الرسائل بنجاح." });
  }

  const requiredPermission =
   action === "list_channels" ? "manage_channels" :
   action === "central_telegram_status" || action === "central_telegram_sync" || action === "sync_all_telegram_bots" || action === "configure_central_telegram" || action === "register_central_telegram_webhook" || action === "configure_private_telegram" || action === "set_private_telegram_status" ? "manage_integrations" :
   action === "configure_whatsapp_credentials" || action === "request_otp" || action === "subscribe_waba" || action === "configure_email" || action === "central_whatsapp_status" || action === "configure_central_whatsapp" ? "manage_channels" : "";
  const permitted = action === "list_channels"
   ? (await hasPlatformPermission(db, user.id, "manage_channels") || await hasPlatformPermission(db, user.id, "manage_integrations"))
   : !!requiredPermission && await hasPlatformPermission(db, user.id, requiredPermission);
  if (!permitted)
   return response({ error: "صلاحيات المدير المفوض لا تسمح بتنفيذ هذا الإجراء." }, 403);

  if (action === "central_whatsapp_status") {
   const { data, error } = await db.schema("private").from("central_whatsapp_credentials")
    .select("phone_number_id,waba_id,display_phone_number,verified_name,updated_at").eq("id","central").maybeSingle();
   if (error) throw error;
   return response({ ok:true, configured:!!data, phone_number_id:data?.phone_number_id||null, waba_id:data?.waba_id||null,
    display_phone_number:data?.display_phone_number||null, verified_name:data?.verified_name||null, updated_at:data?.updated_at||null });
  }

  if (action === "configure_central_whatsapp") {
   const phoneNumberId=String(body.phone_number_id||"").trim();
   const wabaId=String(body.waba_id||"").trim();
   const accessToken=String(body.access_token||"").trim();
   const verifyToken=String(body.verify_token||"").trim();
   if(!/^\d{5,30}$/.test(phoneNumberId)||!/^\d{5,30}$/.test(wabaId))
    return response({error:"أدخل Phone Number ID وWABA ID رقميين من لوحة Meta."},400);
   if(accessToken.length<30) return response({error:"أدخل Meta Access Token صالحاً."},400);
   if(verifyToken.length<8||verifyToken.length>256) return response({error:"Verify Token يجب أن يكون بين 8 و256 حرفاً."},400);
   const graph=await fetch("https://graph.facebook.com/"+GRAPH+"/"+encodeURIComponent(phoneNumberId)+"?fields=id,display_phone_number,verified_name",{
    headers:{Authorization:"Bearer "+accessToken}
   });
   const meta=await graph.json().catch(()=>({}));
   if(!graph.ok||String(meta?.id||"")!==phoneNumberId)
    return response({error:meta?.error?.message||"Meta لم يؤكد Phone Number ID بهذا الرمز. تحقق من الرقم وصلاحيات الرمز."},422);
   const subscription=await fetch("https://graph.facebook.com/"+GRAPH+"/"+encodeURIComponent(wabaId)+"/subscribed_apps",{
    method:"POST",headers:{Authorization:"Bearer "+accessToken}
   });
   const subscriptionData=await subscription.json().catch(()=>({}));
   const webhookSubscribed=subscription.ok&&subscriptionData?.success===true;
   const {error}=await db.schema("private").from("central_whatsapp_credentials").upsert({
    id:"central",phone_number_id:phoneNumberId,waba_id:wabaId,access_token:accessToken,verify_token:verifyToken,
    display_phone_number:meta.display_phone_number||null,verified_name:meta.verified_name||null,
    configured_by:user.id,updated_at:new Date().toISOString()
   },{onConflict:"id"});
   if(error)throw error;
   return response({ok:true,configured:true,webhook_subscribed:webhookSubscribed,phone_number_id:phoneNumberId,waba_id:wabaId,
    display_phone_number:meta.display_phone_number||null,verified_name:meta.verified_name||null,
    message:webhookSubscribed
     ?"تم التحقق من الرقم وحفظ بيانات واتساب المركزي، كما تم ربط تطبيق Sello باشتراك Webhook لحساب WABA."
     :"تم التحقق من الرقم وحفظ بيانات واتساب المركزي، لكن Meta لم تؤكد اشتراك Webhook تلقائياً: "+String(subscriptionData?.error?.message||"راجع صلاحية whatsapp_business_management وإعداد Webhook في لوحة Meta.")});
  }

  if (action === "central_telegram_status") {
   const { data, error } = await db.rpc("admin_get_central_telegram_credentials");
   if (error) throw error;
   return response({ ok: true, configured: !!data, bot_id: data?.bot_id || null, bot_username: data?.bot_username || null, configured_at: data?.configured_at || null });
  }

  if (action === "configure_central_telegram") {
   const botToken = String(body.bot_token || "").trim();
   const webhookSecret = String(body.webhook_secret || "").trim();
   if (botToken.length < 30 || !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(botToken)) return response({ error: "أدخل Bot Token صحيحاً من BotFather." }, 400);
   if (webhookSecret.length < 16 || webhookSecret.length > 256 || !/^[A-Za-z0-9_-]+$/.test(webhookSecret)) return response({ error: "Webhook Secret يجب أن يكون من 16 إلى 256 حرفاً/رقماً أو _ أو -." }, 400);
   const saved = await db.rpc("admin_save_central_telegram_credentials", { p_bot_token: botToken, p_webhook_secret: webhookSecret, p_configured_by: user.id });
   if (saved.error) throw saved.error;
   return response({ ok: true, message: "تم حفظ بيانات البوت المركزي بأمان. الخطوة التالية تسجيل Webhook." });
  }

  if (action === "sync_all_telegram_bots") {
   const { data: bots, error: botsError } = await db.rpc("admin_list_telegram_bot_credentials");
   if (botsError) throw botsError;
   const baseRaw = String(Deno.env.get("SUPABASE_URL") || "");
   const base = baseRaw.endsWith("/") ? baseRaw.slice(0, -1) : baseRaw;
   const webhookUrl = base + "/functions/v1/telegram-webhook";
   const results: any[] = [];
   for (const bot of (bots || [])) {
    const item: any = { kind: bot.bot_kind, username: bot.bot_username, healthy: false, repaired: false };
    try {
     if (!bot.bot_token || !bot.webhook_secret || !bot.bot_id) throw new Error("بيانات البوت غير مكتملة.");
     const api = "https://api.telegram.org/bot" + bot.bot_token + "/";
     const meResponse = await fetch(api + "getMe");
     const me = await meResponse.json().catch(() => ({}));
     if (!meResponse.ok || !me.ok || String(me.result?.id) !== String(bot.bot_id))
      throw new Error(me.description || "هوية البوت لا تطابق بيانات الربط المحفوظة.");
     item.username = String(me.result.username || bot.bot_username || "");
     const infoResponse = await fetch(api + "getWebhookInfo");
     let info = await infoResponse.json().catch(() => ({}));
     if (!infoResponse.ok || info.ok !== true) throw new Error(info.description || "تعذر قراءة Webhook.");
     if (String(info.result?.url || "") !== webhookUrl || Boolean(info.result?.last_error_message)) {
      const setResponse = await fetch(api + "setWebhook", {
       method: "POST", headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ url: webhookUrl, secret_token: bot.webhook_secret, allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: false })
      });
      const set = await setResponse.json().catch(() => ({}));
      if (!setResponse.ok || set.ok !== true) throw new Error(set.description || "فشل إصلاح Webhook.");
      const verifyResponse = await fetch(api + "getWebhookInfo");
      info = await verifyResponse.json().catch(() => ({}));
      if (!verifyResponse.ok || info.ok !== true || String(info.result?.url || "") !== webhookUrl || Boolean(info.result?.last_error_message))
       throw new Error(info.result?.last_error_message || "لم يؤكد Telegram اكتمال إصلاح Webhook.");
      item.repaired = true;
     }
     item.healthy = true;
     item.pending_update_count = Number(info.result?.pending_update_count || 0);
     item.last_error_message = info.result?.last_error_message || null;
     if (bot.bot_kind === "company" && bot.channel_id) {
      const updated = await db.from("tenant_channels").update({
       telegram_private_status: "connected", telegram_private_checked_at: new Date().toISOString(),
       telegram_private_last_error: null, telegram_private_pending_updates: item.pending_update_count,
       updated_at: new Date().toISOString()
      }).eq("id", bot.channel_id).eq("tenant_id", bot.owner_id);
      if (updated.error) throw updated.error;
     } else if (bot.bot_kind === "central") {
      const updated = await db.from("tenant_channels").update({
       connection_status: "connected", updated_at: new Date().toISOString()
      }).eq("platform", "telegram").eq("connection_mode", "central").eq("is_active", true);
      if (updated.error) throw updated.error;
     }
    } catch (error) {
     item.healthy = false;
     item.error = error instanceof Error ? error.message : String(error);
     if (bot.bot_kind === "company" && bot.channel_id) {
      await db.from("tenant_channels").update({
       telegram_private_status: "error", telegram_private_checked_at: new Date().toISOString(),
       telegram_private_last_error: item.error, updated_at: new Date().toISOString()
      }).eq("id", bot.channel_id).eq("tenant_id", bot.owner_id);
     } else if (bot.bot_kind === "central") {
      await db.from("tenant_channels").update({
       connection_status: "error", updated_at: new Date().toISOString()
      }).eq("platform", "telegram").eq("connection_mode", "central").eq("is_active", true);
     }
    }
    results.push(item);
   }
   const healthy = results.filter(x => x.healthy).length;
   const repaired = results.filter(x => x.repaired).length;
   return response({
    ok: results.length > 0 && healthy === results.length,
    checked: results.length, healthy, repaired,
    failed: results.length - healthy, results,
    message: "تم فحص " + results.length + " بوتات؛ " + healthy + " متصلة، " + repaired + " تم إصلاحها، " + (results.length - healthy) + " تحتاج معالجة."
   });
  }

  if (action === "central_telegram_sync") {
   const { data: credentials, error } = await db.rpc("admin_get_central_telegram_credentials");
   if (error || !credentials?.bot_token || !credentials?.webhook_secret) return response({ error: "بيانات البوت المركزي غير مكتملة." }, 409);
   const api = "https://api.telegram.org/bot" + credentials.bot_token + "/";
   const meResponse = await fetch(api + "getMe");
   const me = await meResponse.json().catch(() => ({}));
   if (!meResponse.ok || !me.ok || !me.result?.id || String(me.result.id) !== String(credentials.bot_id)) {
    return response({ error: me.description || "هوية البوت المركزي لا تطابق البيانات المحفوظة." }, 502);
   }
   const baseRaw = String(Deno.env.get("SUPABASE_URL") || "");
   const base = baseRaw.endsWith("/") ? baseRaw.slice(0, -1) : baseRaw;
   const webhookUrl = base + "/functions/v1/telegram-webhook";
   const infoResponse = await fetch(api + "getWebhookInfo");
   let info = await infoResponse.json().catch(() => ({}));
   if (!infoResponse.ok || info.ok !== true) return response({ error: info.description || "تعذر قراءة حالة Webhook للبوت المركزي." }, 502);
   let repaired = false;
   if (String(info.result?.url || "") !== webhookUrl || Boolean(info.result?.last_error_message)) {
    const setResponse = await fetch(api + "setWebhook", {
     method: "POST", headers: { "Content-Type": "application/json" },
     body: JSON.stringify({ url: webhookUrl, secret_token: credentials.webhook_secret, allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: false })
    });
    const set = await setResponse.json().catch(() => ({}));
    if (!setResponse.ok || set.ok !== true) return response({ error: set.description || "فشل إصلاح Webhook للبوت المركزي." }, 502);
    repaired = true;
    const verifyResponse = await fetch(api + "getWebhookInfo");
    info = await verifyResponse.json().catch(() => ({}));
    if (!verifyResponse.ok || info.ok !== true || String(info.result?.url || "") !== webhookUrl)
     return response({ error: "لم يؤكد Telegram اكتمال إصلاح Webhook للبوت المركزي." }, 502);
   }
   const updated = await db.from("tenant_channels").update({
    connection_status: "connected", updated_at: new Date().toISOString()
   }).eq("platform", "telegram").eq("connection_mode", "central").eq("is_active", true);
   if (updated.error) throw updated.error;
   return response({
    ok: true, healthy: true, repaired, bot_username: me.result.username,
    pending_update_count: Number(info.result?.pending_update_count || 0),
    last_error_message: info.result?.last_error_message || null,
    checked_at: new Date().toISOString(),
    message: repaired ? "تم إصلاح Webhook للبوت المركزي والتحقق منه لجميع الشركات." : "البوت المركزي متصل وWebhook يعمل بشكل صحيح."
   });
  }

  if (action === "register_central_telegram_webhook") {
   const { data: credentials, error } = await db.rpc("admin_get_central_telegram_credentials");
   if (error || !credentials?.bot_token) return response({ error: "احفظ Bot Token وWebhook Secret أولاً." }, 409);
   const meResponse = await fetch("https://api.telegram.org/bot" + credentials.bot_token + "/getMe");
   const me = await meResponse.json().catch(() => ({}));
   if (!meResponse.ok || !me.ok || !me.result?.id || !me.result?.username) return response({ error: me.description || "Telegram getMe failed" }, 502);
   const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
   const webhookUrl = supabaseUrl + "/functions/v1/telegram-webhook";
   const registered = await fetch("https://api.telegram.org/bot" + credentials.bot_token + "/setWebhook", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: webhookUrl, secret_token: credentials.webhook_secret, allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: false })
   });
   const result = await registered.json().catch(() => ({}));
   if (!registered.ok || result?.ok !== true) return response({ error: result?.description || "Telegram rejected central webhook registration." }, 502);
   const updated = await db.rpc("admin_update_central_telegram_identity", { p_bot_id: String(me.result.id), p_bot_username: String(me.result.username) });
   if (updated.error) throw updated.error;
   const channels = await db.from("tenant_channels").update({
    telegram_bot_id: String(me.result.id), telegram_bot_username: String(me.result.username),
    connection_status: "connected", updated_at: new Date().toISOString()
   }).eq("platform", "telegram").eq("connection_mode", "central").eq("is_active", true);
   if (channels.error) throw channels.error;
   return response({ ok: true, bot_username: me.result.username, webhook_url: webhookUrl, message: "تم ربط البوت المركزي وتسجيل Webhook لجميع الشركات." });
  }

  if (action === "list_channels") {
   const { data, error } = await db.from("tenant_channels").select("id,tenant_id,platform,display_name,pending_phone,display_phone,phone_number_id,waba_id,avatar_url,channel_bio,email_address,telegram_bot_id,telegram_bot_username,telegram_private_bot_id,telegram_private_bot_username,telegram_private_deep_link,telegram_private_is_active,telegram_start_key,telegram_deep_link,telegram_welcome_message,connection_mode,onboarding_status,connection_status,is_active,otp_sent_at,verified_at,admin_notes,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(500);
   if (error) throw error;
   return response({ ok: true, channels: data || [] });
  }

  if (action === "configure_whatsapp_credentials") {
   const tenantId = String(body.tenant_id || ""), channelId = String(body.channel_id || "");
   const accessToken = String(body.access_token || "").trim(), verifyToken = String(body.verify_token || "").trim();
   if (!tenantId || !channelId || accessToken.length < 20 || verifyToken.length < 8) return response({ error: "Tenant, channel, Meta access token and verify token are required." }, 400);
   const channel = await db.from("tenant_channels").select("id").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "whatsapp").single();
   if (channel.error) return response({ error: "WhatsApp channel not found." }, 404);
   const saved = await db.rpc("admin_save_channel_credentials", { p_channel_id: channelId, p_tenant_id: tenantId, p_access_token: accessToken, p_verify_token: verifyToken, p_smtp_or_api_key: null, p_email_webhook_secret: null });
   if (saved.error) throw saved.error;
   return response({ ok: true, message: "Meta credentials saved securely. They will not be returned to the browser." });
  }

  if (action === "request_otp") {
   const channelId = String(body.channel_id || ""), phoneNumberId = String(body.phone_number_id || ""), wabaId = String(body.waba_id || "");
   if (!channelId || !phoneNumberId || !wabaId) return response({ error: "channel_id, phone_number_id and waba_id are required." }, 400);
   const existing = await db.from("tenant_channels").select("id,tenant_id").eq("id", channelId).eq("platform", "whatsapp").single();
   if (existing.error) return response({ error: "WhatsApp channel not found." }, 404);
   const configuredCredentials = await db.rpc("admin_get_channel_credentials", { p_channel_id: channelId, p_tenant_id: existing.data.tenant_id });
   if (configuredCredentials.error || !configuredCredentials.data?.access_token) return response({ error: "احفظ Meta Access Token أولاً قبل طلب رمز التحقق." }, 409);
   const approved = await db.rpc("admin_approve_phone_and_send_otp", { p_channel_id: channelId, p_phone_number_id: phoneNumberId, p_waba_id: wabaId || null, p_admin_user_id: user.id });
   if (approved.error) throw approved.error;
   const channel = approved.data?.[0];
   if (!channel) return response({ error: "Channel approval returned no record." }, 404);
   const credentials = await db.rpc("admin_get_channel_credentials", { p_channel_id: channelId, p_tenant_id: channel.tenant_id });
   if (credentials.error || !credentials.data.access_token) return response({ error: "Meta access token is not configured for this channel." }, 409);
   const graph = await fetch("https://graph.facebook.com/" + GRAPH + "/" + phoneNumberId + "/request_code", { method: "POST", headers: { Authorization: "Bearer " + credentials.data.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ code_method: String(body.code_method || "SMS").toUpperCase(), language: String(body.language || "en") }) });
   const result = await graph.json().catch(() => ({}));
   if (!graph.ok || result?.success !== true) {
    await db.from("tenant_channels").update({ onboarding_status: "pending_admin_phone", connection_status: "error", admin_notes: "Meta OTP request failed: " + String(result?.error?.message || "unknown error") }).eq("id", channelId);
    return response({ error: result?.error?.message || "Meta failed to send the verification code." }, 502);
   }
   await db.from("tenant_channels").update({ onboarding_status: "admin_approved_otp_sent", otp_sent_at: new Date().toISOString(), connection_status: "pending", is_active: false, updated_at: new Date().toISOString() }).eq("id", channelId);
   return response({ ok: true, message: "Meta accepted the OTP request.", phone: channel.pending_phone, sent_at: new Date().toISOString() });
  }

  if (action === "subscribe_waba") {
   const tenantId = String(body.tenant_id || ""), channelId = String(body.channel_id || "");
   if (!tenantId || !channelId) return response({ error: "tenant_id and channel_id are required." }, 400);
   const channel = await db.from("tenant_channels").select("id,tenant_id,waba_id,platform,is_active").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "whatsapp").single();
   if (channel.error || !channel.data?.waba_id) return response({ error: "قناة واتساب أو WABA ID غير موجود." }, 404);
   const credentials = await db.rpc("admin_get_channel_credentials", { p_channel_id: channelId, p_tenant_id: tenantId });
   if (credentials.error || !credentials.data?.access_token) return response({ error: "Meta Access Token غير مضبوط لهذه القناة." }, 409);
   const graph = await fetch("https://graph.facebook.com/" + GRAPH + "/" + channel.data.waba_id + "/subscribed_apps", { method: "POST", headers: { Authorization: "Bearer " + credentials.data.access_token } });
   const result = await graph.json().catch(() => ({}));
   if (!graph.ok || result?.success !== true) {
    await db.from("tenant_channels").update({ connection_status: "error", admin_notes: "WABA webhook subscription failed: " + String(result?.error?.message || "unknown error"), updated_at: new Date().toISOString() }).eq("id", channelId).eq("tenant_id", tenantId);
    return response({ error: result?.error?.message || "Meta رفض ربط التطبيق باشتراك Webhook." }, 502);
   }
   await db.from("tenant_channels").update({ connection_status: channel.data.is_active ? "connected" : "pending", admin_notes: null, updated_at: new Date().toISOString() }).eq("id", channelId).eq("tenant_id", tenantId);
   return response({ ok: true, message: "تم ربط تطبيق Sello باشتراك Webhook الخاص بحساب WhatsApp Business." });
  }

  if (action === "configure_email") {
   const tenantId = String(body.tenant_id || ""), channelId = String(body.channel_id || "");
   const sender = String(body.email_address || "").trim().toLowerCase();
   const apiKey = String(body.smtp_or_api_key || "").trim();
   const webhookSecret = String(body.email_webhook_secret || "").trim();
   if (!tenantId || !channelId || !sender || !apiKey || webhookSecret.length < 24) return response({ error: "Tenant, channel, sender email, Resend API key and a webhook secret of at least 24 characters are required." }, 400);
   const channel = await db.from("tenant_channels").select("id").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "email").single();
   if (channel.error) return response({ error: "Email channel not found." }, 404);
   const credentials = await db.rpc("admin_save_channel_credentials", { p_channel_id: channelId, p_tenant_id: tenantId, p_access_token: null, p_verify_token: null, p_smtp_or_api_key: apiKey, p_email_webhook_secret: webhookSecret });
   if (credentials.error) throw credentials.error;
   const update = await db.from("tenant_channels").update({ email_address: sender, onboarding_status: "active", connection_status: "connected", is_active: true, verified_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", channelId).eq("tenant_id", tenantId);
   if (update.error) throw update.error;
   return response({ ok: true, message: "Email sender credentials saved securely. Confirm the sender domain is verified with Resend." });
  }

  if (action === "configure_private_telegram") {
   const tenantId = String(body.tenant_id || "");
   const channelId = String(body.channel_id || "");
   const botToken = String(body.bot_token || "").trim();
   if (!tenantId || !channelId || !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
    return response({ error: "أدخل معرف الشركة والقناة وBot Token صحيحاً من BotFather." }, 400);
   }
   const channel = await db.from("tenant_channels")
    .select("id,tenant_id,telegram_start_key")
    .eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "telegram").maybeSingle();
   if (channel.error || !channel.data) return response({ error: "قناة Telegram غير موجودة لهذه الشركة." }, 404);
   const meResponse = await fetch("https://api.telegram.org/bot" + botToken + "/getMe");
   const me = await meResponse.json().catch(() => ({}));
   if (!meResponse.ok || !me.ok || !me.result?.id || !me.result?.username) {
    return response({ error: me.description || "تعذر التحقق من Bot Token لدى Telegram." }, 422);
   }
   const suppliedBotLink = String(body.bot_url || "").trim();
   if (suppliedBotLink) {
    let suppliedUsername = "";
    if (suppliedBotLink.startsWith("@")) suppliedUsername = suppliedBotLink.slice(1);
    else if (/^https?:\/\/(?:www\.)?t\.me\//i.test(suppliedBotLink)) {
     try { suppliedUsername = new URL(suppliedBotLink).pathname.split("/").filter(Boolean)[0] || ""; }
     catch { return response({ error: "رابط البوت غير صحيح. استخدم https://t.me/اسم_البوت أو @اسم_البوت." }, 400); }
    } else suppliedUsername = suppliedBotLink.replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{5,32}$/.test(suppliedUsername) || suppliedUsername.toLowerCase() !== String(me.result.username).toLowerCase()) {
     return response({ error: "رابط البوت لا يطابق اسم البوت الذي أعاده Telegram لهذا التوكن." }, 400);
    }
   }
   const random = new Uint8Array(32);
   crypto.getRandomValues(random);
   const webhookSecret = Array.from(random).map(v => v.toString(16).padStart(2, "0")).join("");
   const saved = await db.rpc("admin_save_private_telegram_credentials", {
    p_channel_id: channelId, p_tenant_id: tenantId, p_bot_token: botToken,
    p_webhook_secret: webhookSecret, p_admin_user_id: user.id
   });
   if (saved.error) throw saved.error;
   const privateDeepLink = "https://t.me/" + me.result.username;
   const updated = await db.from("tenant_channels").update({
    connection_mode: "central", telegram_private_bot_id: String(me.result.id),
    telegram_private_bot_username: String(me.result.username),
    telegram_private_deep_link: privateDeepLink, telegram_private_is_active: false,
    admin_notes: null, updated_at: new Date().toISOString()
   }).eq("id", channelId).eq("tenant_id", tenantId);
   if (updated.error) throw updated.error;
   return response({ ok: true, bot_username: me.result.username, deep_link: privateDeepLink,
    message: "تم التحقق من بوت الشركة وحفظه بشكل مستقل. رابط البوت المركزي لم يتغير؛ فعّل البوت الخاص عند الحاجة." });
  }

  if (action === "set_private_telegram_status") {
   const tenantId = String(body.tenant_id || "");
   const channelId = String(body.channel_id || "");
   const enabled = body.is_active === true;
   if (!tenantId || !channelId) return response({ error: "tenant_id and channel_id are required." }, 400);
   const channel = await db.from("tenant_channels").select("id,tenant_id,telegram_private_bot_username,telegram_private_is_active,connection_mode")
    .eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "telegram").maybeSingle();
   if (channel.error || !channel.data || !channel.data.telegram_private_bot_username) {
    return response({ error: "هذه القناة ليست بوت Telegram خاصاً بالشركة." }, 404);
   }
   const credentials = await db.rpc("admin_get_private_telegram_credentials", {
    p_channel_id: channelId, p_tenant_id: tenantId, p_admin_user_id: user.id
   });
   if (credentials.error || !credentials.data?.bot_token || !credentials.data?.webhook_secret) {
    return response({ error: "احفظ توكن البوت أولاً قبل تفعيله." }, 409);
   }
   const supabaseUrl = String(Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
   const webhookUrl = supabaseUrl + "/functions/v1/telegram-webhook";
   if (enabled) {
    const registered = await fetch("https://api.telegram.org/bot" + credentials.data.bot_token + "/setWebhook", {
     method: "POST", headers: { "Content-Type": "application/json" },
     body: JSON.stringify({ url: webhookUrl, secret_token: credentials.data.webhook_secret,
      allowed_updates: ["message", "edited_message", "callback_query"], drop_pending_updates: false })
    });
    const result = await registered.json().catch(() => ({}));
    if (!registered.ok || result?.ok !== true) return response({ error: result?.description || "فشل تسجيل Webhook لبوت الشركة." }, 502);
    const updated = await db.from("tenant_channels").update({
     telegram_private_is_active: true, admin_notes: null, updated_at: new Date().toISOString()
    }).eq("id", channelId).eq("tenant_id", tenantId);
    if (updated.error) throw updated.error;
    return response({ ok: true, is_active: true, message: "تم تفعيل بوت الشركة وربط Webhook بنجاح." });
   }
   await fetch("https://api.telegram.org/bot" + credentials.data.bot_token + "/deleteWebhook", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ drop_pending_updates: false })
   }).catch(() => null);
   const updated = await db.from("tenant_channels").update({
    telegram_private_is_active: false, updated_at: new Date().toISOString()
   }).eq("id", channelId).eq("tenant_id", tenantId);
   if (updated.error) throw updated.error;
   return response({ ok: true, is_active: false, message: "تم إيقاف بوت الشركة مع الاحتفاظ بالتوكن للتمكين لاحقاً." });
  }

  return response({ error: "Unsupported action." }, 400);
 } catch (error) {
  console.error("admin-meta-otp error", error);
  return response({ error: error instanceof Error ? error.message : "Unexpected server error" }, 500);
 }
});