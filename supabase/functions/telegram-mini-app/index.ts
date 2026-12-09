import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  adminClient, getTenant, getOrCreateLead, getConversation, saveInbound, answerCustomer, sendOutbound,
} from "../_shared/sallou-core.ts";

const allowedHeaders = "authorization, apikey, content-type, x-client-info, x-application-name, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version";
function corsHeaders(req: Request) {
  const requested = req.headers.get("Access-Control-Request-Headers");
  return {
    "Access-Control-Allow-Origin": req.headers.get("Origin") || "*",
    "Access-Control-Allow-Headers": requested || allowedHeaders,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin, Access-Control-Request-Headers",
  };
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders(req), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
const encoder = new TextEncoder();

async function hmac(key: Uint8Array, data: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data)));
}
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function verifyTelegramInitData(raw: string, botToken: string): Promise<any> {
  if (!raw || raw.length > 8192) throw new Error("بيانات تيليجرام غير مكتملة.");
  const params = new URLSearchParams(raw);
  const receivedHash = params.get("hash") || "";
  if (!/^[a-f0-9]{64}$/i.test(receivedHash)) throw new Error("تعذر التحقق من توقيع تيليجرام.");
  const entries = Array.from(params.entries()).filter(([key]) => key !== "hash").sort(([a], [b]) => a.localeCompare(b));
  const checkString = entries.map(([key, value]) => key + "=" + value).join("\n");
  const secretKey = await hmac(encoder.encode("WebAppData"), botToken);
  const expectedHash = hex(await hmac(secretKey, checkString));
  const a = encoder.encode(expectedHash.toLowerCase());
  const b = encoder.encode(receivedHash.toLowerCase());
  if (a.length !== b.length) throw new Error("توقيع تيليجرام غير صالح.");
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  if (diff !== 0) throw new Error("تعذر التحقق من هوية حساب تيليجرام.");
  const authDate = Number(params.get("auth_date") || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || authDate > now + 60 || now - authDate > 86400) throw new Error("انتهت صلاحية جلسة تيليجرام. أغلق النافذة وافتحها مجدداً.");
  const user = params.get("user");
  if (!user) throw new Error("لم يرسل تيليجرام بيانات المستخدم.");
  const parsedUser = JSON.parse(user);
  if (!parsedUser?.id) throw new Error("هوية مستخدم تيليجرام غير صالحة.");
  return { user: parsedUser, start_param: params.get("start_param") || "" };
}
function publicBrand(tenant: any) {
  return {
    name: tenant.name,
    logo_url: tenant.brand_logo_url || tenant.logo_url || null,
    assistant_name: tenant.bot_agent_name || tenant.assistant_name || null,
    assistant_avatar_url: tenant.assistant_avatar_url || null,
    primary_color: tenant.brand_primary_color || tenant.theme_color || "#087F5B",
    background_color: tenant.brand_background_color || "#F2F7F4",
    welcome_message: tenant.welcome_message || null,
    bot_display_name: tenant.bot_display_name || null,
  };
}
function publicConfig(channel: any, tenant: any) {
  const config = channel.telegram_bot_config && typeof channel.telegram_bot_config === "object" ? channel.telegram_bot_config : {};
  return {
    show_catalog: config.show_catalog !== false,
    show_prices: config.show_prices !== false,
    welcome_title: String(config.welcome_title || ("مرحباً بك في " + tenant.name)),
    welcome_text: String(config.welcome_text || tenant.welcome_message || "يسعدنا مساعدتك. أخبرنا بما تبحث عنه اليوم؟"),
    quick_questions: (Array.isArray(config.quick_questions) && config.quick_questions.length ? config.quick_questions : ["ما الخدمات والمنتجات المتاحة؟", "كيف أحصل على عرض سعر؟", "أريد التحدث مع موظف"]).slice(0, 4).map((x: unknown) => String(x).slice(0, 80)),
  };
}
async function getExistingConversation(db: any, tenantId: string, channelId: string, userId: string) {
  const { data: lead, error: leadError } = await db.from("leads").select("id")
    .eq("tenant_id", tenantId).eq("external_customer_id", userId).maybeSingle();
  if (leadError) throw leadError;
  if (!lead) return { lead: null, conversation: null, messages: [] };
  const { data: conversation, error: conversationError } = await db.from("conversations").select("id")
    .eq("tenant_id", tenantId).eq("lead_id", lead.id).eq("channel_type", "telegram")
    .eq("tenant_channel_id", channelId).eq("status", "open")
    .order("last_message_at", { ascending: false }).limit(1).maybeSingle();
  if (conversationError) throw conversationError;
  if (!conversation) return { lead, conversation: null, messages: [] };
  const { data: messages, error: messageError } = await db.from("messages")
    .select("id,body,direction,sender_type,created_at,status")
    .eq("tenant_id", tenantId).eq("conversation_id", conversation.id)
    .order("created_at", { ascending: false }).limit(100);
  if (messageError) throw messageError;
  return { lead, conversation, messages: (messages || []).reverse() };
}
async function buildResponse(db: any, tenant: any, channel: any, user: any) {
  const userId = String(user.id);
  const found = await getExistingConversation(db, tenant.id, channel.id, userId);
  const config = publicConfig(channel, tenant);
  let catalog: any[] = [];
  if (config.show_catalog) {
    const tenantCatalog = await db.from("tenant_catalog_items")
      .select("id,title,description,item_type,price,currency_code,custom_attributes")
      .eq("tenant_id", tenant.id).eq("is_active", true).order("created_at", { ascending: true }).limit(12);
    if (tenantCatalog.error) throw tenantCatalog.error;
    if (tenantCatalog.data?.length) {
      catalog = tenantCatalog.data.map((item: any) => ({
        id: item.id, name: item.title, description: item.description, item_type: item.item_type || "service",
        unit_price: Number(item.price || 0), currency_code: String(item.currency_code || "USD"),
        metadata: item.custom_attributes || {},
      }));
    } else {
      const legacyCatalog = await db.from("catalog_items")
        .select("id,name,description,item_type,unit_price,currency_code,metadata")
        .eq("tenant_id", tenant.id).eq("is_available", true).order("name").limit(12);
      if (legacyCatalog.error) throw legacyCatalog.error;
      catalog = (legacyCatalog.data || []).map((item: any) => ({
        id: item.id, name: item.name, description: item.description, item_type: item.item_type,
        unit_price: Number(item.unit_price || 0), currency_code: String(item.currency_code || "USD"),
        metadata: item.metadata || {},
      }));
    }
    if (channel.telegram_bot_config?.show_prices === false) catalog = catalog.map((item: any) => ({ ...item, unit_price: 0 }));
  }
  return {
    brand: publicBrand(tenant), config, messages: found.messages, catalog,
    conversation_id: found.conversation?.id || null,
    auth: { provider: "telegram", verified: true, display_name: [user.first_name, user.last_name].filter(Boolean).join(" ").slice(0, 160) || user.username || "عميل Telegram", username: String(user.username || "").slice(0, 100) || null },
  };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  try {
    const body = await req.json().catch(() => null);
    const action = String(body?.action || "bootstrap");
    if (!["bootstrap", "refresh", "send"].includes(action)) return json(req, { error: "Unsupported action." }, 400);
    const key = String(body?.key || "").trim();
    if (!key || key.length > 180) return json(req, { error: "رابط الشركة غير صالح." }, 400);

    const db = adminClient();
    const { data: channel, error: channelError } = await db.from("tenant_channels").select("*")
      .eq("platform", "telegram").eq("telegram_start_key", key).eq("is_active", true).eq("connection_status", "connected").maybeSingle();
    if (channelError) throw channelError;
    if (!channel) return json(req, { error: "رابط الشركة غير نشط أو لم يعد صالحاً." }, 404);

    const botMode = String(body?.bot_mode || "central") === "private" ? "private" : "central";
    let botToken = "";
    if (botMode === "private") {
      if (channel.telegram_private_is_active !== true) {
        return json(req, { error: "التطبيق المصغر لهذا البوت الخاص غير مفعّل حالياً." }, 409);
      }
      const privateCredentials = await db.rpc("admin_get_tenant_telegram_credentials", { p_tenant_id: channel.tenant_id });
      if (privateCredentials.error) throw privateCredentials.error;
      const row = Array.isArray(privateCredentials.data) ? privateCredentials.data[0] : privateCredentials.data;
      botToken = String(row?.telegram_bot_token || "");
    } else {
      const { data: central, error: centralError } = await db.rpc("admin_get_central_telegram_credentials");
      if (centralError) throw centralError;
      botToken = String(central?.bot_token || "");
    }
    if (!botToken) return json(req, { error: botMode === "private" ? "تعذر العثور على بيانات البوت الخاص لهذه الشركة." : "لم يتم إعداد بوت Telegram المركزي بعد." }, 503);

    const identity = await verifyTelegramInitData(String(body?.init_data || ""), botToken);
    const user = identity.user;
    const tenant = await getTenant(db, channel.tenant_id);
    const { data: tenantState, error: tenantStateError } = await db.from("tenants").select("is_active").eq("id", channel.tenant_id).maybeSingle();
    if (tenantStateError) throw tenantStateError;
    if (!tenantState?.is_active) return json(req, { error: "هذه الشركة غير متاحة حالياً." }, 404);

    const userId = String(user.id);
    if (action === "send") {
      const message = String(body?.message || "").trim();
      if (!message || message.length > 4000) return json(req, { error: "اكتب رسالة لا تتجاوز 4000 حرف." }, 400);
      const channelContext = {
        ...channel, channel_id: channel.id, tenant_id: channel.tenant_id, platform: "telegram",
        telegram_bot_token: botToken, telegram_webhook_secret: null, access_token: null, verify_token: null,
        email_address: null, smtp_or_api_key: null, email_webhook_secret: null, waba_id: null,
      };
      const lead = await getOrCreateLead(db, channel.tenant_id, "telegram", userId,
        [user.first_name, user.last_name].filter(Boolean).join(" ").slice(0, 160) || null,
        String(user.username || "").slice(0, 100) || null);
      const conversation = await getConversation(db, channelContext, "telegram", lead, userId);
      const providerId = "miniapp:" + userId + ":" + crypto.randomUUID();
      await saveInbound(db, channelContext, "telegram", conversation, lead, userId, message,
        providerId, { source: "telegram_mini_app", telegram_user_id: user.id });
      try {
        await answerCustomer(db, channelContext, "telegram", userId, message, conversation, lead, providerId);
      } catch (aiError) {
        console.error("Telegram Mini App AI reply failed", aiError instanceof Error ? aiError.message : aiError);
        await sendOutbound(db, channelContext, "telegram", userId,
          "وصلتني رسالتك 🌷 وأحرص أن تكون إجابتي دقيقة ومبنية على معلومات الشركة. وضّح لي النقطة التي تهمك أكثر، وسأساعدك بالمعلومات المتاحة، وفريق الشركة يستطيع متابعة التفاصيل معك هنا.",
          conversation, lead, "automatic", "service", "miniapp-fallback:" + providerId);
      }
    }
    return json(req, await buildResponse(db, tenant, channel, user));
  } catch (error) {
    console.error("telegram-mini-app error", error instanceof Error ? error.message : error);
    return json(req, { error: error instanceof Error ? error.message : "تعذر معالجة الطلب." }, 400);
  }
});
