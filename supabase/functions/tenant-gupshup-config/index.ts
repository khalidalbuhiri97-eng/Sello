import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const authHeader = req.headers.get("Authorization") || "";
  if (!url || !anon || !service || !authHeader) return json({ error: "Authentication configuration missing" }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: "Invalid session" }, 401);

  const body = await req.json().catch(() => null);
  const tenantId = String(body?.tenant_id || "");
  const appName = String(body?.app_name || "").trim();
  const sourcePhone = String(body?.source_phone || "").replace(/[^0-9+]/g, "");
  const apiKey = String(body?.api_key || "").trim();
  const catToken = String(body?.cat_token || "").trim();
  const webhookSecret = String(body?.webhook_secret || "").trim();
  const appId = String(body?.gupshup_app_id || "").trim() || null;

  if (!tenantId || !appName || !sourcePhone || !apiKey || !webhookSecret) {
    return json({ error: "tenant_id, app_name, source_phone, api_key and webhook_secret are required" }, 400);
  }
  if (appName.length > 128 || apiKey.length > 512 || catToken.length > 512 || webhookSecret.length < 24 || webhookSecret.length > 256) {
    return json({ error: "Invalid credential length. Webhook secret must be at least 24 characters." }, 400);
  }
  if (!/^\+?[1-9][0-9]{7,14}$/.test(sourcePhone)) {
    return json({ error: "source_phone must be an international E.164 phone number" }, 400);
  }

  const membership = await userClient.from("tenant_members")
    .select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (membership.error || !membership.data || !["owner", "admin"].includes(membership.data.role)) {
    return json({ error: "Only workspace owners and admins can configure WhatsApp" }, 403);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const existing = await admin.from("tenant_channels").select("id")
    .eq("tenant_id", tenantId).eq("platform", "whatsapp").maybeSingle();
  if (existing.error) return json({ error: "Could not locate the WhatsApp channel" }, 500);

  const channelPayload: Record<string, unknown> = {
    tenant_id: tenantId,
    platform: "whatsapp",
    display_name: "WhatsApp (Gupshup)",
    whatsapp_provider: "gupshup",
    app_name: appName,
    source_phone: sourcePhone,
    gupshup_app_id: appId,
    phone_number_id: null,
    is_active: true,
    onboarding_status: "draft",
    connection_status: "disconnected",
    updated_at: new Date().toISOString()
  };
  let channelId = existing.data?.id;
  if (channelId) {
    const updated = await admin.from("tenant_channels").update(channelPayload)
      .eq("id", channelId).eq("tenant_id", tenantId).select("id").single();
    if (updated.error) return json({ error: "Could not update the WhatsApp channel" }, 500);
    channelId = updated.data.id;
  } else {
    const inserted = await admin.from("tenant_channels").insert(channelPayload).select("id").single();
    if (inserted.error) return json({ error: "Could not create the WhatsApp channel: " + inserted.error.message }, 500);
    channelId = inserted.data.id;
  }

  const credentials = await admin.schema("private").from("tenant_channel_credentials").upsert({
    channel_id: channelId,
    tenant_id: tenantId,
    gupshup_api_key: apiKey,
    gupshup_cat_token: catToken || null,
    gupshup_app_name: appName,
    gupshup_app_id: appId,
    gupshup_webhook_secret: webhookSecret,
    updated_at: new Date().toISOString()
  }, { onConflict: "channel_id" });
  if (credentials.error) return json({ error: "Could not securely store Gupshup credentials" }, 500);

  return json({
    ok: true,
    channel_id: channelId,
    provider: "gupshup",
    webhook_url: url + "/functions/v1/whatsapp-webhook",
    webhook_secret_required: true,
    connection_status: "pending_verification"
  });
});
