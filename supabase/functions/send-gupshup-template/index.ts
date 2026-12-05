import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const authHeader = req.headers.get("Authorization") || "";
  if (!url || !anon || !service || !authHeader) return json({ error: "Authentication required" }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: "Invalid session" }, 401);

  const body = await req.json().catch(() => null);
  const tenantId = String(body?.tenant_id || "");
  const conversationId = String(body?.conversation_id || "");
  const templateRowId = String(body?.template_id || "");
  const params = Array.isArray(body?.params) ? body.params.map((x: unknown) => String(x)) : [];
  if (!tenantId || !conversationId || !templateRowId || params.length > 20) {
    return json({ error: "tenant_id, conversation_id, template_id and up to 20 params are required" }, 400);
  }

  const member = await userClient.from("tenant_members").select("role")
    .eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (member.error || !member.data || !["owner", "admin", "manager", "sales", "agent"].includes(member.data.role)) {
    return json({ error: "No permission to send messages in this workspace" }, 403);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const conv = await admin.from("conversations")
    .select("id,tenant_id,lead_id,channel_type,tenant_channel_id")
    .eq("id", conversationId).eq("tenant_id", tenantId).single();
  if (conv.error || !conv.data || conv.data.channel_type !== "whatsapp" || !conv.data.tenant_channel_id) {
    return json({ error: "WhatsApp conversation not found" }, 404);
  }

  const channel = await admin.from("tenant_channels")
    .select("id,tenant_id,platform,whatsapp_provider,app_name,source_phone,is_active,meta_base_cost,per_message_markup_amount,markup_percentage")
    .eq("id", conv.data.tenant_channel_id).eq("tenant_id", tenantId).single();
  if (channel.error || !channel.data || channel.data.platform !== "whatsapp" ||
      channel.data.whatsapp_provider !== "gupshup" || !channel.data.is_active) {
    return json({ error: "Conversation is not connected to an active Gupshup channel" }, 409);
  }

  const template = await admin.from("whatsapp_templates")
    .select("id,provider,provider_template_id,template_name,category,status,channel_id,language_code")
    .eq("id", templateRowId).eq("tenant_id", tenantId).eq("channel_id", channel.data.id).single();
  if (template.error || !template.data || template.data.provider !== "gupshup" || template.data.status !== "approved") {
    return json({ error: "Approved Gupshup template not found for this channel" }, 404);
  }

  const credentials = await admin.schema("private").from("tenant_channel_credentials")
    .select("gupshup_api_key,gupshup_app_name")
    .eq("channel_id", channel.data.id).eq("tenant_id", tenantId).single();
  if (credentials.error || !credentials.data?.gupshup_api_key) {
    return json({ error: "Gupshup API credentials are missing" }, 409);
  }

  const lead = await admin.from("leads").select("id,phone_e164")
    .eq("id", conv.data.lead_id).eq("tenant_id", tenantId).single();
  const destination = String(lead.data?.phone_e164 || "").replace(/[^0-9]/g, "");
  const source = String(channel.data.source_phone || "").replace(/[^0-9]/g, "");
  const appName = String(credentials.data.gupshup_app_name || channel.data.app_name || "");
  if (lead.error || !destination || !source || !appName) return json({ error: "Sender or customer phone number is missing" }, 409);

  const form = new URLSearchParams();
  form.set("channel", "whatsapp");
  form.set("source", source);
  form.set("destination", destination);
  form.set("src.name", appName);
  form.set("template", JSON.stringify({ id: template.data.provider_template_id, params }));

  const response = await fetch("https://api.gupshup.io/wa/api/v1/template/msg", {
    method: "POST",
    headers: { "apikey": credentials.data.gupshup_api_key, "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString()
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || (result?.status && !["submitted", "success"].includes(String(result.status).toLowerCase()))) {
    return json({ error: result?.message || result?.error || "Gupshup rejected the template message" }, 502);
  }

  const providerMessageId = String(result?.messageId || result?.id || "");
  if (!providerMessageId) return json({ error: "Gupshup accepted the request without returning a message ID; check provider logs before retrying." }, 502);
  const category = String(template.data.category || "utility").toLowerCase();
  const baseCost = Number(channel.data.meta_base_cost || 0);
  const markupCost = baseCost * (Number(channel.data.markup_percentage || 0) / 100) + Number(channel.data.per_message_markup_amount || 0);
  const billedCost = baseCost + markupCost;
  const bodyText = "[WhatsApp template: " + template.data.template_name + "]";
  const currency = await admin.from("tenants").select("currency_code").eq("id", tenantId).maybeSingle();
  const cost = await admin.rpc("record_message_cost", {
    p_tenant_id: tenantId,
    p_conversation_id: conversationId,
    p_lead_id: conv.data.lead_id,
    p_direction: "outbound",
    p_sender_type: "human",
    p_body: bodyText,
    p_platform: "whatsapp",
    p_category: category,
    p_sender_mode: "manual",
    p_provider_message_id: providerMessageId || null,
    p_provider_chat_id: destination,
    p_meta_base_cost: baseCost,
    p_markup_amount: markupCost,
    p_billed_cost: billedCost,
    p_currency_code: currency.data?.currency_code || "USD",
    p_payload: { provider: "gupshup", template: template.data.template_name, params, response: result },
    p_idempotency_key: "gupshup-template:" + providerMessageId
  });
  if (cost.error) console.error("Template message ledger write failed", cost.error.message);

  if (providerMessageId) {
    const update: Record<string, unknown> = { provider: "gupshup", provider_status: String(result?.status || "submitted") };
    if (validUuid(providerMessageId)) update.gupshup_message_uuid = providerMessageId;
    const saved = await admin.from("messages").update(update)
      .eq("tenant_id", tenantId).eq("provider_message_id", providerMessageId);
    if (saved.error) console.error("Template message provider metadata update failed", saved.error.message);
  }

  return json({ ok: true, provider: "gupshup", provider_message_id: providerMessageId });
});
