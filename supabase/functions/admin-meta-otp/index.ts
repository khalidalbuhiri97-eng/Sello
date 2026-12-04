import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient, json } from "../_shared/sallou-core.ts";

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
async function isPlatformAdmin(db: any, userId: string) {
 const { data, error } = await db.schema("private").from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
 if (error) throw error;
 return !!data;
}
async function hasPlatformPermission(db: any, userId: string, permission: string) {
 if (await isPlatformAdmin(db, userId)) return true;
 const { data, error } = await db.schema("private").from("platform_admin_delegates")
  .select("permissions").eq("user_id", userId).eq("is_active", true).maybeSingle();
 if (error) throw error;
 return Array.isArray(data?.permissions) && data.permissions.includes(permission);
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
   const channelResult = await db.from("tenant_channels").select("id,tenant_id,phone_number_id,onboarding_status").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "whatsapp").single();
   if (channelResult.error || channelResult.data.onboarding_status !== "admin_approved_otp_sent" || !channelResult.data.phone_number_id) return response({ error: "القناة ليست بانتظار التحقق." }, 409);
   const secretResult = await db.schema("private").from("tenant_channel_credentials").select("access_token").eq("channel_id", channelId).eq("tenant_id", tenantId).single();
   if (secretResult.error || !secretResult.data.access_token) return response({ error: "لم يضبط مدير المنصة رمز وصول Meta لهذه القناة." }, 409);
   const base = "https://graph.facebook.com/" + GRAPH + "/" + channelResult.data.phone_number_id;
   const verified = await fetch(base + "/verify_code", { method: "POST", headers: { Authorization: "Bearer " + secretResult.data.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
   const verifyData = await verified.json().catch(() => ({}));
   if (!verified.ok) return response({ error: verifyData?.error?.message || "Meta رفض رمز التحقق." }, 422);
   const registered = await fetch(base + "/register", { method: "POST", headers: { Authorization: "Bearer " + secretResult.data.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", pin }) });
   const registerData = await registered.json().catch(() => ({}));
   if (!registered.ok || registerData?.success !== true) return response({ error: registerData?.error?.message || "تم التحقق من الرمز لكن فشل تسجيل رقم واتساب في Cloud API." }, 422);
   const complete = await db.rpc("customer_complete_channel_verification", { p_channel_id: channelId, p_verified: true });
   if (complete.error) throw complete.error;
   return response({ ok: true, message: "تم اعتماد رقم واتساب وتفعيل القناة بنجاح." });
  }

  const requiredPermission =
   action === "list_channels" ? "manage_channels" :
   action === "central_telegram_status" || action === "configure_central_telegram" || action === "register_central_telegram_webhook" ? "manage_integrations" :
   action === "configure_whatsapp_credentials" || action === "request_otp" || action === "configure_email" ? "manage_channels" : "";
  if (!requiredPermission || !(await hasPlatformPermission(db, user.id, requiredPermission)))
   return response({ error: "صلاحيات المدير المفوض لا تسمح بتنفيذ هذا الإجراء." }, 403);

  if (action === "central_telegram_status") {
   const { data, error } = await db.schema("private").from("central_telegram_bot_credentials")
    .select("bot_id,bot_username,configured_at,updated_at").eq("singleton", true).maybeSingle();
   if (error) throw error;
   return response({ ok: true, configured: !!data, bot_id: data?.bot_id || null, bot_username: data?.bot_username || null, configured_at: data?.configured_at || null });
  }

  if (action === "configure_central_telegram") {
   const botToken = String(body.bot_token || "").trim();
   const webhookSecret = String(body.webhook_secret || "").trim();
   if (botToken.length < 30 || !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(botToken)) return response({ error: "أدخل Bot Token صحيحاً من BotFather." }, 400);
   if (webhookSecret.length < 16 || webhookSecret.length > 256 || !/^[A-Za-z0-9_-]+$/.test(webhookSecret)) return response({ error: "Webhook Secret يجب أن يكون من 16 إلى 256 حرفاً/رقماً أو _ أو -." }, 400);
   const saved = await db.schema("private").from("central_telegram_bot_credentials").upsert({
    singleton: true, bot_token: botToken, webhook_secret: webhookSecret, configured_by: user.id, updated_at: new Date().toISOString()
   }, { onConflict: "singleton" });
   if (saved.error) throw saved.error;
   return response({ ok: true, message: "تم حفظ بيانات البوت المركزي بأمان. الخطوة التالية تسجيل Webhook." });
  }

  if (action === "register_central_telegram_webhook") {
   const { data: credentials, error } = await db.schema("private").from("central_telegram_bot_credentials")
    .select("bot_token,webhook_secret").eq("singleton", true).single();
   if (error || !credentials?.bot_token) return response({ error: "احفظ Bot Token وWebhook Secret أولاً." }, 409);
   const meResponse = await fetch("https://api.telegram.org/bot" + credentials.bot_token + "/getMe");
   const me = await meResponse.json().catch(() => ({}));
   if (!meResponse.ok || !me.ok || !me.result?.id || !me.result?.username) return response({ error: me.description || "Telegram getMe failed" }, 502);
   const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
   const webhookUrl = supabaseUrl + "/functions/v1/telegram-webhook";
   const registered = await fetch("https://api.telegram.org/bot" + credentials.bot_token + "/setWebhook", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: webhookUrl, secret_token: credentials.webhook_secret, allowed_updates: ["message", "edited_message"], drop_pending_updates: false })
   });
   const result = await registered.json().catch(() => ({}));
   if (!registered.ok || result?.ok !== true) return response({ error: result?.description || "Telegram rejected central webhook registration." }, 502);
   const updated = await db.schema("private").from("central_telegram_bot_credentials").update({
    bot_id: String(me.result.id), bot_username: String(me.result.username), updated_at: new Date().toISOString()
   }).eq("singleton", true);
   if (updated.error) throw updated.error;
   const channels = await db.from("tenant_channels").update({
    telegram_bot_id: String(me.result.id), telegram_bot_username: String(me.result.username),
    connection_status: "connected", updated_at: new Date().toISOString()
   }).eq("platform", "telegram").eq("is_active", true);
   if (channels.error) throw channels.error;
   return response({ ok: true, bot_username: me.result.username, webhook_url: webhookUrl, message: "تم ربط البوت المركزي وتسجيل Webhook لجميع الشركات." });
  }

  if (action === "list_channels") {
   const { data, error } = await db.from("tenant_channels").select("id,tenant_id,platform,display_name,pending_phone,display_phone,phone_number_id,waba_id,avatar_url,channel_bio,email_address,telegram_bot_id,telegram_bot_username,telegram_start_key,telegram_welcome_message,onboarding_status,connection_status,is_active,otp_sent_at,verified_at,admin_notes,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(500);
   if (error) throw error;
   return response({ ok: true, channels: data || [] });
  }

  if (action === "configure_whatsapp_credentials") {
   const tenantId = String(body.tenant_id || ""), channelId = String(body.channel_id || "");
   const accessToken = String(body.access_token || "").trim(), verifyToken = String(body.verify_token || "").trim();
   if (!tenantId || !channelId || accessToken.length < 20 || verifyToken.length < 8) return response({ error: "Tenant, channel, Meta access token and verify token are required." }, 400);
   const channel = await db.from("tenant_channels").select("id").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "whatsapp").single();
   if (channel.error) return response({ error: "WhatsApp channel not found." }, 404);
   const saved = await db.schema("private").from("tenant_channel_credentials").upsert({ channel_id: channelId, tenant_id: tenantId, access_token: accessToken, verify_token: verifyToken, updated_at: new Date().toISOString() }, { onConflict: "channel_id" });
   if (saved.error) throw saved.error;
   return response({ ok: true, message: "Meta credentials saved securely. They will not be returned to the browser." });
  }

  if (action === "request_otp") {
   const channelId = String(body.channel_id || ""), phoneNumberId = String(body.phone_number_id || ""), wabaId = String(body.waba_id || "");
   if (!channelId || !phoneNumberId) return response({ error: "channel_id and phone_number_id are required." }, 400);
   const approved = await db.rpc("admin_approve_phone_and_send_otp", { p_channel_id: channelId, p_phone_number_id: phoneNumberId, p_waba_id: wabaId || null, p_admin_user_id: user.id });
   if (approved.error) throw approved.error;
   const channel = approved.data?.[0];
   if (!channel) return response({ error: "Channel approval returned no record." }, 404);
   const credentials = await db.schema("private").from("tenant_channel_credentials").select("access_token").eq("channel_id", channelId).eq("tenant_id", channel.tenant_id).single();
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

  if (action === "configure_email") {
   const tenantId = String(body.tenant_id || ""), channelId = String(body.channel_id || "");
   const sender = String(body.email_address || "").trim().toLowerCase();
   const apiKey = String(body.smtp_or_api_key || "").trim();
   const webhookSecret = String(body.email_webhook_secret || "").trim();
   if (!tenantId || !channelId || !sender || !apiKey || webhookSecret.length < 24) return response({ error: "Tenant, channel, sender email, Resend API key and a webhook secret of at least 24 characters are required." }, 400);
   const channel = await db.from("tenant_channels").select("id").eq("id", channelId).eq("tenant_id", tenantId).eq("platform", "email").single();
   if (channel.error) return response({ error: "Email channel not found." }, 404);
   const credentials = await db.schema("private").from("tenant_channel_credentials").upsert({ channel_id: channelId, tenant_id: tenantId, smtp_or_api_key: apiKey, email_webhook_secret: webhookSecret, updated_at: new Date().toISOString() }, { onConflict: "channel_id" });
   if (credentials.error) throw credentials.error;
   const update = await db.from("tenant_channels").update({ email_address: sender, onboarding_status: "active", connection_status: "connected", is_active: true, verified_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", channelId).eq("tenant_id", tenantId);
   if (update.error) throw update.error;
   return response({ ok: true, message: "Email sender credentials saved securely. Confirm the sender domain is verified with Resend." });
  }

  return response({ error: "Unsupported action." }, 400);
 } catch (error) {
  console.error("admin-meta-otp error", error);
  return response({ error: error instanceof Error ? error.message : "Unexpected server error" }, 500);
 }
});