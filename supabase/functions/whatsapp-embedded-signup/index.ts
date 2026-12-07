import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GRAPH = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") || "v26.0";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((v) => v.toString(16).padStart(2, "0")).join("");
}
async function userFromRequest(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return null;
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  if (!url || !key) return null;
  const client = createClient(url, key, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser();
  return error ? null : data.user;
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const user = await userFromRequest(req);
  if (!user) return json({ error: "انتهت جلسة الدخول. سجّل الدخول مجدداً." }, 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "طلب غير صالح." }, 400);
  const tenantId = String(body.tenant_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) return json({ error: "مساحة العمل غير صالحة." }, 400);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !serviceKey) return json({ error: "إعداد الخادم غير مكتمل." }, 503);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: member, error: memberError } = await admin.from("tenant_members")
    .select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (memberError || !member || !["owner", "admin", "manager"].includes(member.role))
    return json({ error: "يجب أن تكون مالك مساحة العمل أو مديرها لربط WhatsApp." }, 403);

  const action = String(body.action || "");
  const appId = Deno.env.get("META_APP_ID") || "";
  const appSecret = Deno.env.get("META_APP_SECRET") || "";
  if (!appId || !appSecret) return json({ error: "لم يكتمل إعداد تطبيق Meta في خادم Sello. يحتاج مدير المنصة إلى META_APP_ID وMETA_APP_SECRET." }, 503);

  if (action === "start") {
    const state = crypto.randomUUID() + crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error } = await admin.schema("private").from("whatsapp_embedded_signup_sessions").insert({
      tenant_id: tenantId, user_id: user.id, state_hash: await sha256(state), expires_at: expiresAt,
    });
    if (error) {
      console.error("embedded signup state insert failed", error.message);
      return json({ error: "تعذر بدء جلسة الربط. حاول مرة أخرى." }, 500);
    }
    return json({ ok: true, state, expires_at: expiresAt });
  }

  if (action !== "complete") return json({ error: "إجراء غير مدعوم." }, 400);
  const state = String(body.state || "");
  const code = String(body.code || "");
  const phoneId = String(body.phone_number_id || "");
  const wabaId = String(body.waba_id || "");
  const pin = String(body.registration_pin || "").replace(/\s/g, "");
  if (state.length < 40 || state.length > 128 || code.length < 8 || code.length > 4096 ||
      !/^\d{5,30}$/.test(phoneId) || !/^\d{5,30}$/.test(wabaId) || !/^\d{6}$/.test(pin))
    return json({ error: "بيانات إكمال الربط غير مكتملة. تحقق من الرقم ورمز التسجيل المكوّن من 6 أرقام." }, 400);

  const claimed = await admin.schema("private").from("whatsapp_embedded_signup_sessions")
    .update({ used_at: new Date().toISOString() })
    .eq("tenant_id", tenantId).eq("user_id", user.id).eq("state_hash", await sha256(state))
    .is("used_at", null).gt("expires_at", new Date().toISOString())
    .select("id").maybeSingle();
  if (claimed.error || !claimed.data) return json({ error: "انتهت جلسة Meta أو استُخدمت مسبقاً. ابدأ الربط من جديد." }, 409);

  const tokenUrl = new URL("https://graph.facebook.com/" + GRAPH + "/oauth/access_token");
  tokenUrl.searchParams.set("client_id", appId);
  tokenUrl.searchParams.set("client_secret", appSecret);
  tokenUrl.searchParams.set("code", code);
  const tokenResponse = await fetch(tokenUrl, { method: "GET" });
  const tokenData = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenData.access_token) {
    console.error("Meta code exchange failed", tokenData?.error?.type || tokenResponse.status);
    return json({ error: tokenData?.error?.message || "تعذر تأكيد جلسة الدخول مع Meta. ابدأ الربط من جديد." }, 422);
  }
  const accessToken = String(tokenData.access_token);
  const authHeaders = { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" };
  const phoneResponse = await fetch("https://graph.facebook.com/" + GRAPH + "/" + phoneId + "?fields=display_phone_number,verified_name", { headers: authHeaders });
  const phoneData = await phoneResponse.json().catch(() => ({}));
  if (!phoneResponse.ok) {
    console.error("Meta phone lookup failed", phoneData?.error?.type || phoneResponse.status);
    return json({ error: phoneData?.error?.message || "لم نتمكن من قراءة بيانات الرقم من Meta." }, 422);
  }

  const registerResponse = await fetch("https://graph.facebook.com/" + GRAPH + "/" + phoneId + "/register", {
    method: "POST", headers: authHeaders,
    body: JSON.stringify({ messaging_product: "whatsapp", pin }),
  });
  const registerData = await registerResponse.json().catch(() => ({}));
  if (!registerResponse.ok || registerData?.success !== true) {
    console.error("Meta phone registration failed", registerData?.error?.type || registerResponse.status);
    return json({ error: registerData?.error?.message || "تحقق Meta من الحساب، لكن تسجيل الرقم في Cloud API لم يكتمل." }, 422);
  }

  const subscribeResponse = await fetch("https://graph.facebook.com/" + GRAPH + "/" + wabaId + "/subscribed_apps", {
    method: "POST", headers: { Authorization: "Bearer " + accessToken },
  });
  const subscribeData = await subscribeResponse.json().catch(() => ({}));
  if (!subscribeResponse.ok || subscribeData?.success !== true) {
    console.error("Meta WABA subscription failed", subscribeData?.error?.type || subscribeResponse.status);
    return json({ error: subscribeData?.error?.message || "تم تسجيل الرقم، لكن اشتراك Webhook لم يكتمل. أعد محاولة الربط بعد مراجعة إعدادات Meta." }, 422);
  }

  const { data: channel, error: channelError } = await admin.from("tenant_channels")
    .select("id").eq("tenant_id", tenantId).eq("platform", "whatsapp").maybeSingle();
  if (channelError || !channel) return json({ error: "لم نعثر على قناة WhatsApp الخاصة بمساحة العمل. تواصل مع مدير المنصة." }, 404);

  const verifyToken = "sello_" + crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const credentialSave = await admin.rpc("admin_save_channel_credentials", {
    p_channel_id: channel.id, p_tenant_id: tenantId, p_access_token: accessToken,
    p_verify_token: verifyToken, p_smtp_or_api_key: null, p_email_webhook_secret: null,
  });
  if (credentialSave.error) {
    console.error("Meta credential save failed", credentialSave.error.message);
    return json({ error: "اكتمل الربط مع Meta، لكن تعذر حفظ بيانات الاتصال بأمان. أعد المحاولة أو تواصل مع الدعم." }, 500);
  }
  const now = new Date().toISOString();
  const { error: updateError } = await admin.from("tenant_channels").update({
    phone_number_id: phoneId, waba_id: wabaId,
    display_phone: String(phoneData.display_phone_number || ""),
    pending_phone: String(phoneData.display_phone_number || ""),
    display_name: String(phoneData.verified_name || "WhatsApp Business"),
    onboarding_status: "active", connection_status: "connected", connection_mode: "private", is_active: true,
    verified_at: now, updated_at: now, admin_notes: null,
  }).eq("id", channel.id).eq("tenant_id", tenantId).eq("platform", "whatsapp");
  if (updateError) {
    console.error("Meta channel update failed", updateError.message);
    return json({ error: "حُفظت بيانات Meta لكن تعذر تحديث حالة القناة. تواصل مع الدعم." }, 500);
  }
  return json({ ok: true, phone: phoneData.display_phone_number || null, verified_name: phoneData.verified_name || null,
    message: "تم ربط رقم WhatsApp والتحقق من تسجيله وتفعيل استقبال Webhook." });
});
