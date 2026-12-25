import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { geminiModelCandidates } from "../_shared/gemini.ts";
import {
  adminClient, findChannel, getOrCreateLead, getConversation,
  saveInbound, sendOutbound, getTenant, answerCustomer, json,
} from "../_shared/sallou-core.ts";

type TelegramMessage = {
  message_id?: number;
  chat?: { id?: number | string; type?: string };
  from?: { id?: number | string; first_name?: string; last_name?: string; username?: string };
  text?: string;
  caption?: string;
  photo?: Array<{ file_id: string; file_size?: number; width?: number; height?: number }>;
  document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  entities?: Array<{ type: string; offset: number; length: number }>;
};

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const TELEGRAM_API = "https://api.telegram.org";

function equalSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function telegramJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function telegramSend(token: string, chatId: string, text: string, replyMarkup?: any) {
  const response = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    throw new Error(result.description || "Telegram sendMessage failed");
  }
  return result;
}


async function answerPersonalTelegram(db: any, token: string, chatId: string, profile: any, text: string, updateId: string) {
  const userId = String(profile.user_id);
  let conversation = await db.from("personal_assistant_conversations").select("id")
    .eq("user_id", userId).eq("channel", "telegram").order("last_message_at", { ascending: false }).limit(1).maybeSingle();
  if (conversation.error) throw conversation.error;
  let conversationId = conversation.data?.id;
  if (!conversationId) {
    const created = await db.from("personal_assistant_conversations")
      .insert({ user_id: userId, title: text.slice(0, 60) || "محادثة Telegram", channel: "telegram" }).select("id").single();
    if (created.error) throw created.error;
    conversationId = created.data.id;
  }
  const priorAnswer = await db.from("personal_assistant_messages").select("id,content")
    .eq("user_id", userId).eq("conversation_id", conversationId).eq("role", "assistant")
    .contains("metadata", { telegram_update_id: updateId }).maybeSingle();
  if (priorAnswer.error) throw priorAnswer.error;
  // If the reply was saved but Telegram delivery failed, retry delivery without
  // generating or storing a second answer.
  if (priorAnswer.data) {
    const savedAnswer = String(priorAnswer.data.content || "").trim();
    if (savedAnswer) await telegramSend(token, chatId, savedAnswer.slice(0, 4000));
    return;
  }
  const priorInbound = await db.from("personal_assistant_messages").select("id")
    .eq("user_id", userId).eq("conversation_id", conversationId).eq("role", "user")
    .contains("metadata", { telegram_update_id: updateId }).maybeSingle();
  if (priorInbound.error) throw priorInbound.error;
  const prior = await db.from("personal_assistant_messages").select("role,content,metadata")
    .eq("user_id", userId).eq("conversation_id", conversationId)
    .order("created_at", { ascending: true }).limit(20);
  if (prior.error) throw prior.error;
  // A previous attempt may have stored the inbound message before Gemini timed
  // out. Reuse it and continue generating the missing answer on Telegram retry.
  const alreadyStoredInbound = Boolean(priorInbound.data);
  if (!alreadyStoredInbound) {
    const saved = await db.from("personal_assistant_messages").insert({
      user_id: userId, conversation_id: conversationId, role: "user", content: text,
      channel: "telegram", metadata: { telegram_update_id: updateId },
    });
    if (saved.error) throw saved.error;
  }
  const key = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_GEMINI_API_KEY") || "";
  if (!key) throw new Error("GEMINI_API_KEY is not configured");
  const system = [
    "أنت مساعد شخصي مستقل لصاحب هذا الحساب. لست مساعد شركة ولا بوت مبيعات ولا تمثل أي مؤسسة.",
    "ساعد المستخدم في الأسئلة العامة والتخطيط والكتابة والتعلم والتنظيم. أجب بوضوح وبأسلوب طبيعي.",
    "اسم المستخدم: " + String(profile.display_name || "المستخدم"),
    "اسم المساعد: " + String(profile.assistant_name || "مساعدي"),
    "اللغة: " + String(profile.language || "ar") + "؛ الأسلوب: " + String(profile.tone || "friendly"),
    "تعليمات المستخدم: " + String(profile.personal_instructions || "لا توجد."),
    "لا تدّع الوصول إلى بيانات أو ملفات لم يشاركها المستخدم، ولا تختلق تنفيذ إجراءات خارج المحادثة.",
    profile.memory_enabled ? "استخدم سجل هذه المحادثة للحفاظ على السياق." : "اعتمد فقط على الرسالة الحالية ولا تستنتج تفضيلات دائمة.",
  ].join("\n\n");
  const contents = [
    ...(prior.data || [])
      .filter((m: any) => String(m.metadata?.telegram_update_id || "") !== updateId)
      .map((m: any) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content || "").slice(0, 5000) }] })),
    { role: "user", parts: [{ text: text.slice(0, 5000) }] },
  ];
  let answer = "";
  let lastError = "";
  for (const model of await geminiModelCandidates(key, Deno.env.get("GEMINI_PERSONAL_MODEL") || Deno.env.get("GEMINI_TELEGRAM_MODEL") || Deno.env.get("GEMINI_MODEL") || "")) {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(key), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.7, maxOutputTokens: 700 } }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      answer = String(data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "").trim();
      if (answer) break;
    }
    lastError = String(data?.error?.message || "Gemini request failed");
  }
  if (!answer) throw new Error(lastError || "Personal assistant returned an empty reply");
  const inserted = await db.from("personal_assistant_messages").insert({
    user_id: userId, conversation_id: conversationId, role: "assistant", content: answer,
    channel: "telegram", metadata: { telegram_update_id: updateId },
  });
  if (inserted.error) throw inserted.error;
  await db.from("personal_assistant_conversations").update({
    last_message_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", conversationId).eq("user_id", userId);
  await telegramSend(token, chatId, answer.slice(0, 4000));
}

async function telegramSendPhoto(token: string, chatId: string, photoUrl: string, caption?: string, replyMarkup?: any) {
  const response = await fetch(`${TELEGRAM_API}/bot${token}/sendPhoto`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, photo: photoUrl, ...(caption ? { caption: caption.slice(0, 1024) } : {}), ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) throw new Error(result.description || "Telegram sendPhoto failed");
  return result;
}

async function telegramSendDocument(token: string, chatId: string, documentUrl: string, caption?: string, replyMarkup?: any) {
  const response = await fetch(`${TELEGRAM_API}/bot${token}/sendDocument`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, document: documentUrl, ...(caption ? { caption: caption.slice(0, 1024) } : {}), ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) throw new Error(result.description || "Telegram sendDocument failed");
  return result;
}

function commandOf(message: TelegramMessage): string | null {
  const text = String(message.text || "").trim();
  const match = text.match(/^\/(start|mini|help|setup|inbox|catalog|invoices|quota|admin)(?:@[a-z0-9_]+)?(?:\s|$)/i);
  return match ? match[1].toLowerCase() : null;
}

function dashboardUrl(base: string, section?: string): string {
  const url = new URL(base);
  if (section) url.searchParams.set("section", section);
  return url.toString();
}

async function handleCommand(
  db: any,
  token: string,
  chatId: string,
  command: string,
  channel: any,
  tenantName: string,
  tenant: any,
) {
  const appUrl = (Deno.env.get("SALLOU_APP_URL") || Deno.env.get("APP_URL") || "").trim();
  const adminUrl = (Deno.env.get("SALLOU_ADMIN_URL") || "").trim();
  const miniAppBase = (Deno.env.get("TELEGRAM_MINI_APP_URL") || Deno.env.get("SALLOU_MINI_APP_URL") || appUrl || "https://sello-pearl.vercel.app").trim();
  const rootLink = appUrl ? dashboardUrl(appUrl) : "";
  const sectionLink = (section: string) => appUrl ? dashboardUrl(appUrl, section) : "";

  if (command === "start" || command === "mini") {
    const companyGreeting = String(tenant.welcome_message || channel.telegram_welcome_message || "").trim();
    const botName = String(tenant.bot_display_name || tenant.bot_agent_name || tenant.assistant_name || tenantName).trim();
    const botConfig = channel.telegram_bot_config && typeof channel.telegram_bot_config === "object" ? channel.telegram_bot_config : {};
    const photoUrl = String(botConfig.welcome_image_url || tenant.bot_bg_url || tenant.logo_url || tenant.brand_logo_url || channel.avatar_url || "").trim();
    const welcomeBody = String(botConfig.welcome_text || companyGreeting || "يسعدنا استقبال استفسارك. أخبرنا كيف يمكننا مساعدتك اليوم؟").trim();
    const caption = String(botConfig.welcome_title || ("مرحباً بك في " + tenantName + " 🌿")) + "\n" + botName + "\n\n" + welcomeBody;
    const configuredButtons = Array.isArray(botConfig.welcome_buttons) ? botConfig.welcome_buttons : [];
    const allowedActions = new Set(["company_catalog","company_offers","company_quote","company_support","company_contact","company_about"]);
    const fallbackButtons = [
      { label: "📦 استعراض المنتجات والخدمات", action: "company_catalog", enabled: botConfig.show_catalog !== false },
      { label: "💰 طلب عرض سعر", action: "company_quote", enabled: true },
      { label: "📞 تواصل مع الشركة", action: "company_contact", enabled: botConfig.show_contact !== false },
    ];
    const buttons = (configuredButtons.length ? configuredButtons : fallbackButtons)
      .filter((item: any) => {
        const action = String(item?.action || "");
        const feature = ({ company_catalog: "show_catalog", company_offers: "show_offers", company_support: "show_human_support", company_contact: "show_contact", company_about: "show_about" } as Record<string, string>)[action];
        return item && item.enabled !== false && allowedActions.has(action) && (!feature || botConfig[feature] !== false);
      })
      .slice(0, 8)
      .map((item: any) => ({ text: String(item.emoji || "") + (item.emoji ? " " : "") + String(item.label || "ابدأ"), callback_data: String(item.action) + ":" + String(tenant.id) }));
    const quickQuestions = Array.isArray(botConfig.quick_questions) ? botConfig.quick_questions.slice(0, 3) : [];
    const quickQuestionButtons = quickQuestions.map((question: string, index: number) => ({
      text: "💬 " + String(question).slice(0, 55),
      callback_data: "company_question:" + String(tenant.id) + ":" + String(index),
    }));
    let miniAppButton: any = null;
    if (miniAppBase && channel.channel_id) {
      let { data: miniChannel } = await db.from("tenant_channels").select("id,telegram_start_key")
        .eq("id", channel.channel_id).eq("tenant_id", tenant.id).maybeSingle();
      if (miniChannel && !miniChannel.telegram_start_key) {
        const random = crypto.getRandomValues(new Uint8Array(16));
        const generatedKey = "sello_" + Array.from(random).map((v) => v.toString(16).padStart(2, "0")).join("");
        const saved = await db.from("tenant_channels").update({ telegram_start_key: generatedKey, updated_at: new Date().toISOString() })
          .eq("id", channel.channel_id).eq("tenant_id", tenant.id).select("telegram_start_key").maybeSingle();
        if (saved.error) console.error("Could not create company Mini App key", saved.error.message);
        else miniChannel = saved.data;
      }
      if (miniChannel?.telegram_start_key) {
        try {
          const miniUrl = new URL("/telegram-mini", miniAppBase);
          miniUrl.searchParams.set("key", String(miniChannel.telegram_start_key));
          miniUrl.searchParams.set("bot", String(channel.telegram_bot_mode || "central"));
          const miniUrlValue = miniUrl.toString();
          miniAppButton = { text: "🚀 افتح تجربة الشركة", web_app: { url: miniUrlValue } };
          // Keep a second, persistent entry point in Telegram's chat menu.
          const menuResponse = await fetch(TELEGRAM_API + "/bot" + token + "/setChatMenuButton", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              menu_button: { type: "web_app", text: "لوحة الشركة", web_app: { url: miniUrlValue } },
            }),
          });
          const menuResult = await menuResponse.json().catch(() => ({}));
          if (!menuResponse.ok || menuResult.ok !== true) {
            console.warn("Telegram Mini App chat menu button setup failed", menuResult.description || menuResponse.status);
          }
        } catch (error) { console.error("Invalid Telegram Mini App URL", error); }
      }
    }
    const keyboardRows = [...(miniAppButton ? [[miniAppButton]] : []), ...buttons.map((button: any) => [button]), ...quickQuestionButtons.map((button: any) => [button])];
    const keyboard = keyboardRows.length ? { inline_keyboard: keyboardRows } : undefined;
    if (/^https?:\/\//i.test(photoUrl)) {
      try {
        if (/\\.svg(?:[?#]|$)/i.test(photoUrl)) await telegramSendDocument(token, chatId, photoUrl, caption, keyboard);
        else await telegramSendPhoto(token, chatId, photoUrl, caption, keyboard);
        return;
      } catch (error) { console.error("Company Telegram welcome media delivery failed; sending text fallback", error); }
    }
    await telegramSend(token, chatId, caption, keyboard);
    return;
  }
  if (command === "help") {
    await telegramSend(token, chatId,
      "يمكنك إرسال سؤالك مباشرة عن المنتجات أو الخدمات والأسعار والتوفر، وسنجيب وفق المعلومات المعتمدة لدى الشركة.\nيمكنك أيضاً إرسال صورة واضحة أو ملف PDF للفاتورة لتدقيق البنود والمجاميع حسابياً.\nللتواصل مع موظف، أرسل رسالتك وسيتمكن الفريق من متابعتها.");
    return;
  }

  const sections: Record<string, { label: string; section: string }> = {
    setup: { label: "إعداد القنوات", section: "channels" },
    inbox: { label: "صندوق المحادثات", section: "inbox" },
    catalog: { label: "الكتالوج", section: "catalog" },
    invoices: { label: "الفواتير", section: "invoices" },
    quota: { label: "الاستهلاك والحصة", section: "usage" },
  };
  if (command === "admin") {
    const link = adminUrl || (appUrl ? dashboardUrl(appUrl, "admin") : "");
    await telegramSend(token, chatId,
      link ? `لوحة إدارة سلو:\n${link}` : "لوحة إدارة النظام غير مهيأة بعد. يرجى ضبط SALLOU_ADMIN_URL في أسرار Supabase.");
    return;
  }

  const item = sections[command];
  if (item) {
    const link = sectionLink(item.section) || rootLink;
    await telegramSend(token, chatId,
      link ? `${item.label} في لوحة ${tenantName}:\n${link}` : `لفتح ${item.label}، استخدم رابط تطبيق سلو الذي زودتك به الشركة.`);
  }
}

async function processInvoice(
  db: any,
  channel: any,
  token: string,
  chatId: string,
  message: TelegramMessage,
  conversation: any,
  lead: any,
  providerId: string,
) {
  const fileId = message.document?.file_id ||
    (message.photo?.length ? message.photo[message.photo.length - 1].file_id : "");
  if (!fileId) return;

  const declaredMime = String(message.document?.mime_type || (message.photo ? "image/jpeg" : "")).toLowerCase();
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (declaredMime && !allowed.includes(declaredMime)) {
    await sendOutbound(db, channel, "telegram", chatId,
      "يمكنني تدقيق صور الفواتير أو ملفات PDF فقط. أرسل الفاتورة بصيغة مدعومة.",
      conversation, lead, "automatic", "service", "telegram-invoice-type:" + providerId);
    return;
  }
  if ((message.document?.file_size || 0) > MAX_FILE_BYTES) {
    await sendOutbound(db, channel, "telegram", chatId,
      "حجم الملف يتجاوز الحد المسموح (20 ميجابايت). يرجى إرسال نسخة أصغر.",
      conversation, lead, "automatic", "service", "telegram-invoice-size:" + providerId);
    return;
  }

  const metaResponse = await fetch(`${TELEGRAM_API}/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const meta = await metaResponse.json().catch(() => ({}));
  if (!metaResponse.ok || meta.ok !== true || !meta.result?.file_path) {
    throw new Error(meta.description || "Telegram getFile failed");
  }

  const fileResponse = await fetch(`${TELEGRAM_API}/file/bot${token}/${meta.result.file_path}`);
  if (!fileResponse.ok) throw new Error("Could not download Telegram attachment");
  const bytes = new Uint8Array(await fileResponse.arrayBuffer());
  if (bytes.length < 100 || bytes.length > MAX_FILE_BYTES) {
    throw new Error("Invoice attachment must be between 100 bytes and 20 MB");
  }

  const mime = declaredMime || fileResponse.headers.get("content-type") || "image/jpeg";
  if (!allowed.includes(mime)) throw new Error("Unsupported invoice MIME type");
  const ext = mime === "application/pdf" ? "pdf" : mime.split("/")[1] === "jpeg" ? "jpg" : mime.split("/")[1];
  const invoiceId = crypto.randomUUID();
  const path = `${channel.tenant_id}/${invoiceId}/telegram-${invoiceId}.${ext}`;
  const upload = await db.storage.from("sello-invoices").upload(path, bytes, {
    contentType: mime,
    upsert: false,
  });
  if (upload.error) throw upload.error;

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) throw new Error("Supabase server configuration is incomplete");

  const extraction = await fetch(`${supabaseUrl}/functions/v1/extract-invoice`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      tenant_id: channel.tenant_id,
      storage_path: path,
      source: "api",
      file_name: message.document?.file_name || meta.result.file_path,
      mime_type: mime,
      idempotency_key: "telegram-invoice:" + chatId + ":" + providerId,
    }),
  });
  const result = await extraction.json().catch(() => ({}));

  let reply: string;
  if (extraction.ok && result.invoice) {
    const invoice = result.invoice;
    reply = (invoice.needs_human_review
      ? "استلمت الفاتورة. توجد بيانات أو فروقات تتطلب مراجعة بشرية قبل اعتمادها."
      : "تم استخراج الفاتورة وفحص حساباتها بنجاح.")
      + `\nرقم الفاتورة: ${invoice.invoice_number || "غير واضح"}`
      + `\nالإجمالي: ${invoice.total ?? "غير محدد"} ${invoice.currency_code || ""}`
      + `\nمستوى الثقة: ${Math.round(Number(invoice.overall_confidence || invoice.confidence || 0) * 100)}%`
      + (result.duplicate ? "\nهذه الفاتورة سبق استلامها." : "");
  } else if (extraction.status === 429) {
    reply = "وصلت الفاتورة، لكن حصة معالجة الفواتير لهذا الشهر استُهلكت. يمكن للفريق مراجعتها من لوحة الفواتير.";
  } else {
    console.error("Invoice extraction failed", extraction);
    reply = "وصلت الفاتورة، لكن تعذر إكمال التدقيق الآلي حالياً. أُبقي الملف للمراجعة اليدوية.";
  }

  await sendOutbound(db, channel, "telegram", chatId, reply,
    { ...conversation, last_inbound_at: new Date().toISOString() },
    lead, "automatic", "service", "telegram-invoice-reply:" + providerId);
}

function queueTelegramAnswer(db: any, channel: any, chatId: string, text: string, conversation: any, lead: any, providerId: string) {
  const task = answerTelegramCustomer(db, channel, chatId, text, conversation, lead, providerId);
  const runtime = (globalThis as any).EdgeRuntime;
  if (typeof runtime?.waitUntil === "function") {
    runtime.waitUntil(task);
    return Promise.resolve();
  }
  return task;
}

async function answerTelegramCustomer(
  db: any,
  channel: any,
  chatId: string,
  text: string,
  conversation: any,
  lead: any,
  providerId: string,
) {
  try {
    // Show Telegram's typing indicator while the AI retrieves company data and prepares its reply.
    await fetch(TELEGRAM_API + "/bot" + String(channel.telegram_bot_token || "") + "/sendChatAction", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, action: "typing" }),
    }).catch((error) => console.warn("Telegram typing indicator failed", error));
    await answerCustomer(db, channel, "telegram", chatId, text, conversation, lead, providerId);
  } catch (error) {
    // A provider/model error must never disable automatic replies or silently take over the conversation.
    console.error("Telegram AI reply failed; automatic replies remain enabled", error instanceof Error ? error.message : error);
    const fallback = "وصلني سؤالك 🌷 وأحرص أن تكون إجابتي دقيقة ومبنية على معلومات الشركة. وضّح لي النقطة التي تهمك أكثر، وسأساعدك بما هو متاح، ويمكن لفريق الشركة متابعة التفاصيل معك هنا.";
    try {
      await sendOutbound(db, channel, "telegram", chatId, fallback, conversation, lead,
        "automatic", "service", "telegram-ai-fallback:" + providerId);
    } catch (sendError) {
      console.error("Could not send or record Telegram AI fallback", sendError instanceof Error ? sendError.message : sendError);
    }
  }
}

function queuePersonalTelegramAnswer(db: any, token: string, chatId: string, profile: any, text: string, updateId: string) {
  const task = answerPersonalTelegram(db, token, chatId, profile, text, updateId).catch(async (error) => {
    console.error("Personal Telegram reply failed", error instanceof Error ? error.message : error);
    try {
      await telegramSend(token, chatId, "وصلتني رسالتك، لكن تأخر تجهيز الرد. أرسلها مرة أخرى بعد لحظة وسأتابع معك.");
    } catch (sendError) {
      console.error("Personal Telegram fallback delivery failed", sendError);
    }
  });
  const runtime = (globalThis as any).EdgeRuntime;
  if (typeof runtime?.waitUntil === "function") runtime.waitUntil(task);
  else void task;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "content-type,x-telegram-bot-api-secret-token",
      },
    });
  }
  if (req.method !== "POST") return telegramJson({ error: "Method not allowed" }, 405);

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return telegramJson({ ok: true, ignored: true });
  }

  const callbackQuery: any = payload?.callback_query;
  const message: TelegramMessage | undefined = payload?.message || payload?.edited_message || callbackQuery?.message;
  if (!message?.chat?.id) return telegramJson({ ok: true, ignored: true });
  if (message.chat.type && message.chat.type !== "private") return telegramJson({ ok: true, ignored: true, reason: "private_chat_only" });

  const chatId = String(message.chat.id);
  const messageText = String(callbackQuery?.data || message.text || message.caption || "").trim();
  const telegramUser = callbackQuery?.from || message.from || {};

  let diagnosticBotId: string | null = null;
  try {
    const db = adminClient();
    const centralResult = await db.rpc("admin_get_central_telegram_credentials");
    if (centralResult.error) throw centralResult.error;
    const centralCredentials = centralResult.data || {};
    const received = req.headers.get("x-telegram-bot-api-secret-token") || "";
    let activeCredentials: any = null;
    let customChannelId: string | null = null;
    if (centralCredentials.bot_token && centralCredentials.webhook_secret &&
        equalSecret(received, String(centralCredentials.webhook_secret))) {
      activeCredentials = centralCredentials;
    } else if (received) {
      const customResult = await db.rpc("lookup_private_telegram_credentials", { p_webhook_secret: received });
      if (customResult.error) throw customResult.error;
      const custom = Array.isArray(customResult.data) ? customResult.data[0] : customResult.data;
      if (custom?.telegram_bot_token) {
        const state = await db.from("tenant_channels")
          .select("id,tenant_id,telegram_private_bot_id,telegram_private_bot_username,is_active,connection_mode")
          .eq("id", custom.channel_id).eq("tenant_id", custom.tenant_id)
          .eq("telegram_private_is_active", true).eq("is_active", true).maybeSingle();
        if (state.error) throw state.error;
        if (state.data) {
          activeCredentials = {
            bot_token: custom.telegram_bot_token,
            webhook_secret: custom.telegram_webhook_secret,
            bot_id: state.data.telegram_private_bot_id,
            bot_username: state.data.telegram_private_bot_username,
          };
          customChannelId = state.data.id;
        }
      }
      if (!activeCredentials) {
        const personalResult = await db.rpc("lookup_personal_telegram_credentials", { p_webhook_secret: received });
        if (personalResult.error) throw personalResult.error;
        const personalCredential = Array.isArray(personalResult.data) ? personalResult.data[0] : personalResult.data;
        if (personalCredential?.bot_token && personalCredential?.user_id) {
          const personalState = await db.from("personal_assistant_profiles")
            .select("user_id,telegram_private_bot_id,telegram_private_bot_username,telegram_private_is_active")
            .eq("user_id", personalCredential.user_id).eq("telegram_private_is_active", true).maybeSingle();
          if (personalState.error) throw personalState.error;
          if (personalState.data) activeCredentials = {
            bot_token: personalCredential.bot_token,
            webhook_secret: personalCredential.webhook_secret,
            bot_id: personalState.data.telegram_private_bot_id,
            bot_username: personalState.data.telegram_private_bot_username,
            personal_user_id: personalState.data.user_id,
          };
        }
      }
    }
    if (!activeCredentials?.bot_token || !activeCredentials?.webhook_secret) return telegramJson({ ok: false }, 401);
    const central: any = { ...activeCredentials, custom_channel_id: customChannelId };
    diagnosticBotId = String(central.bot_id || central.bot_username || "unknown");
    // Webhooks are registered during bot setup. Do not call setWebhook on every /start:
    // this remote round-trip delayed the welcome message and could overwrite bot-specific setup.

    if (central.personal_user_id) {
      const personalResult = await db.from("personal_assistant_profiles")
        .select("user_id,display_name,assistant_name,language,tone,memory_enabled,personal_instructions")
        .eq("user_id", central.personal_user_id).eq("telegram_private_is_active", true).maybeSingle();
      if (personalResult.error) throw personalResult.error;
      if (!personalResult.data) return telegramJson({ ok: true, ignored: true, reason: "personal_assistant_disabled" });
      const incoming = String(message.text || message.caption || "").trim();
      if (!incoming || /^\/start(?:@[a-z0-9_]+)?(?:\s|$)/i.test(incoming)) {
        await telegramSend(String(central.bot_token), chatId,
          "مرحباً " + String(personalResult.data.display_name || "") + " 👋\nأنا " + String(personalResult.data.assistant_name || "مساعدك الشخصي") + "، اكتب لي ما تحتاجه وسأساعدك.");
        return telegramJson({ ok: true, personal_assistant: true, linked: true });
      }
      queuePersonalTelegramAnswer(db, String(central.bot_token), chatId, personalResult.data, incoming, String(payload.update_id || message.message_id || crypto.randomUUID()));
      return telegramJson({ ok: true, personal_assistant: true, queued: true });
    }

    let route: any = null;
    const startMatch = messageText.match(/^\/start(?:@[a-z0-9_]+)?(?:\s+([A-Za-z0-9_-]{1,64}))?/i);
    const startKey = startMatch?.[1] || "";
    if (!central.custom_channel_id && startKey.startsWith("pa_")) {
      const personal = await db.from("personal_assistant_profiles")
        .select("user_id,display_name,assistant_name,telegram_link_code,telegram_chat_id")
        .eq("telegram_link_code", startKey).maybeSingle();
      if (personal.error) throw personal.error;
      if (!personal.data) {
        await telegramSend(String(central.bot_token), chatId, "رابط المساعد الشخصي غير صالح. افتح رابط الربط من حسابك في Sello.");
        return telegramJson({ ok: true, invalid_personal_link: true });
      }
      if (personal.data.telegram_chat_id && String(personal.data.telegram_chat_id) !== chatId) {
        await telegramSend(String(central.bot_token), chatId, "هذا المساعد مرتبط بالفعل بحساب Telegram آخر. افصل الربط الحالي من إعدادات حسابك أولاً.");
        return telegramJson({ ok: true, personal_assistant_already_linked: true });
      }
      const linked = await db.from("personal_assistant_profiles").update({
        telegram_chat_id: chatId, telegram_username: telegramUser.username || null, updated_at: new Date().toISOString(),
      }).eq("user_id", personal.data.user_id);
      if (linked.error) throw linked.error;
      await telegramSend(String(central.bot_token), chatId,
        "مرحباً " + String(personal.data.display_name || "") + " 👋\nأنا " + String(personal.data.assistant_name || "مساعدك الشخصي") + "، تم ربط حسابك. اكتب لي ما تحتاجه وسأساعدك.");
      return telegramJson({ ok: true, personal_assistant_linked: true });
    }
    if (!central.custom_channel_id) {
      const personal = await db.from("personal_assistant_profiles")
        .select("user_id,display_name,assistant_name,language,tone,memory_enabled,personal_instructions,telegram_chat_id")
        .eq("telegram_chat_id", chatId).maybeSingle();
      if (personal.error) throw personal.error;
      if (personal.data) {
        const incoming = String(message.text || message.caption || "").trim();
        if (!incoming || incoming.startsWith("/start")) {
          await telegramSend(String(central.bot_token), chatId, "أنا مساعدك الشخصي. أرسل سؤالك أو المهمة التي تريد مساعدتي فيها.");
          return telegramJson({ ok: true, personal_assistant: true });
        }
        await answerPersonalTelegram(db, String(central.bot_token), chatId, personal.data, incoming, String(payload.update_id || message.message_id || crypto.randomUUID()));
        return telegramJson({ ok: true, personal_assistant: true, reply_sent: true });
      }
    }
    if (startKey && central.custom_channel_id) {
      const ownedStart = await db.from("tenant_channels")
        .select("id,tenant_id,telegram_start_key")
        .eq("id", central.custom_channel_id).eq("is_active", true).maybeSingle();
      if (ownedStart.error) throw ownedStart.error;
      if (!ownedStart.data || startKey !== ownedStart.data.telegram_start_key) {
        await telegramSend(String(central.bot_token), chatId, "رابط الشركة غير صالح لهذا البوت.");
        return telegramJson({ ok: true, invalid_start_key: true });
      }
      route = { tenant_id: ownedStart.data.tenant_id, channel_id: ownedStart.data.id };
    } else if (startKey) {
      let target = await db.from("tenant_channels")
        .select("id,tenant_id,display_name,avatar_url,is_active,connection_status,telegram_start_key,telegram_welcome_message,telegram_bot_username")
        .eq("platform", "telegram").eq("connection_mode", "central").eq("telegram_start_key", startKey).eq("is_active", true).maybeSingle();
      if (target.error) throw target.error;
      if (!target.data) {
        const alias = startKey.replace(/^workspace-/i, "");
        const aliasTenant = await db.from("tenants").select("id").eq("telegram_store_code", alias).maybeSingle();
        if (aliasTenant.error) throw aliasTenant.error;
        if (aliasTenant.data?.id) {
          const aliasChannel = await db.from("tenant_channels").select("id,tenant_id,display_name,avatar_url,is_active,connection_status,telegram_start_key,telegram_welcome_message,telegram_bot_username").eq("tenant_id", aliasTenant.data.id).eq("platform", "telegram").eq("connection_mode", "central").eq("is_active", true).maybeSingle();
          if (aliasChannel.error) throw aliasChannel.error;
          target = { ...target, data: aliasChannel.data };
        }
      }
      if (target.data) {
        const savedRoute = await db.rpc("telegram_upsert_chat_route", {
          p_telegram_chat_id: chatId,
          p_tenant_id: target.data.tenant_id,
          p_channel_id: target.data.id,
          p_telegram_user_id: String(telegramUser.id || ""),
          p_telegram_username: telegramUser.username || null,
          p_telegram_first_name: telegramUser.first_name || null,
          p_telegram_bot_id: String(central.bot_id || ""),
        });
        if (savedRoute.error) throw savedRoute.error;
        route = { tenant_id: target.data.tenant_id, channel_id: target.data.id };
      } else {
        await telegramSend(String(central.bot_token), chatId,
          "رابط الشركة غير صالح أو لم يعد مفعلاً. اطلب من الشركة رابط Sello الصحيح.");
        return telegramJson({ ok: true, invalid_start_key: true });
      }
    } else if (!central.custom_channel_id && /^\/start(?:@[a-z0-9_]+)?(?:\s|$)/i.test(messageText)) {
      // A fresh /start must always come through a company-specific deep link.
      // Never expose a company directory or silently select a previously used tenant.
      await telegramSend(String(central.bot_token), chatId,
        "مرحباً بك في Sello 🌿\nللتواصل مع شركة محددة، افتح رابط Telegram الخاص بهذه الشركة مباشرة. لكل شركة رابط مستقل.");
      return telegramJson({ ok: true, awaiting_company_link: true });
    } else {
      const existingRoute = await db.rpc("telegram_get_chat_route", {
        p_telegram_chat_id: chatId,
        p_telegram_bot_id: String(central.bot_id || ""),
      });
      if (existingRoute.error) throw existingRoute.error;
      route = Array.isArray(existingRoute.data) ? existingRoute.data[0] || null : existingRoute.data;
    }
    if (central.custom_channel_id) {
      const owned = await db.from("tenant_channels")
        .select("id,tenant_id,telegram_start_key")
        .eq("id", central.custom_channel_id).eq("is_active", true).maybeSingle();
      if (owned.error) throw owned.error;
      if (!owned.data) return telegramJson({ ok: true, ignored: true, reason: "private_bot_channel_disabled" });
      if (startKey && startKey !== owned.data.telegram_start_key) {
        await telegramSend(String(central.bot_token), chatId, "رابط الشركة غير صالح لهذا البوت.");
        return telegramJson({ ok: true, invalid_start_key: true });
      }
      route = { tenant_id: owned.data.tenant_id, channel_id: owned.data.id };
    }
    if (!route?.tenant_id || !route?.channel_id) {
      await telegramSend(String(central.bot_token), chatId,
        "مرحباً بك في Sello. لبدء المحادثة، افتح رابط Telegram الخاص بالشركة التي تريد التواصل معها.");
      return telegramJson({ ok: true, awaiting_company_link: true });
    }
    // Persist chat routing for both central deep links and direct company-owned bots.
    const savedRoute = await db.rpc("telegram_upsert_chat_route", {
      p_telegram_chat_id: chatId,
      p_tenant_id: route.tenant_id,
      p_channel_id: route.channel_id,
      p_telegram_user_id: String(telegramUser.id || ""),
      p_telegram_username: telegramUser.username || null,
      p_telegram_first_name: telegramUser.first_name || null,
      p_telegram_bot_id: String(central.bot_id || ""),
    });
    if (savedRoute.error) throw savedRoute.error;
    // upsert above already refreshes user identity and last_message_at; no second RPC is needed.

    const [channelState, tenant] = await Promise.all([
      db.from("tenant_channels")
        .select("id,tenant_id,display_name,avatar_url,is_active,connection_status,telegram_start_key,telegram_welcome_message,telegram_bot_username,telegram_message_cost,telegram_bot_config")
        .eq("id", route.channel_id).eq("tenant_id", route.tenant_id).eq("platform", "telegram").maybeSingle(),
      getTenant(db, route.tenant_id),
    ]);
    if (channelState.error || !channelState.data?.is_active) return telegramJson({ ok: true, ignored: true });
    const channel: any = {
      ...channelState.data, channel_id: channelState.data.id, tenant_id: route.tenant_id,
      platform: "telegram", phone_number_id: null, bot_username: central.bot_username || null,
      telegram_bot_id: central.bot_id || null, telegram_bot_mode: central.custom_channel_id ? "private" : "central",
      email_address: null, smtp_or_api_key: null,
      email_webhook_secret: null, waba_id: null, access_token: null, verify_token: null,
      telegram_bot_token: String(central.bot_token), telegram_webhook_secret: String(central.webhook_secret),
      meta_base_cost: 0, per_message_markup_amount: 0, markup_percentage: 0,
      telegram_message_cost: Number(channelState.data.telegram_message_cost || 0)
    };
    const tenantState = await db.from("tenants").select("is_active").eq("id", channel.tenant_id).maybeSingle();
    if (tenantState.error || tenantState.data?.is_active === false) return telegramJson({ ok: true, ignored: true });

    const command = commandOf(message);
    const from = callbackQuery?.from || message.from || {};
    const externalId = String(from.id || chatId);
    const providerId = String(central.bot_id || "unknown") + ":" + (callbackQuery ? "callback:" + String(callbackQuery.id || payload.update_id || "") : chatId + ":" + String(message.message_id || payload.update_id || ""));
    const incomingText = messageText;
    const displayName = [from.first_name, from.last_name].filter(Boolean).join(" ") || null;

    const lead = await getOrCreateLead(db, channel.tenant_id, "telegram", externalId, displayName, from.username || null);
    const conversation = await getConversation(db, channel, "telegram", lead, chatId);

    const prior = await db.from("messages").select("id")
      .eq("tenant_id", channel.tenant_id)
      .eq("idempotency_key", "inbound:telegram:" + providerId)
      .maybeSingle();
    if (prior.data) return telegramJson({ ok: true, duplicate: true });

    await saveInbound(
      db, channel, "telegram", conversation, lead, chatId,
      incomingText || (message.photo || message.document ? "وصل مرفق عبر تيليجرام" : callbackQuery ? "تفاعل مع زر البوت" : "رسالة تيليجرام"),
      providerId, { message, update_id: payload.update_id },
    );

    if (callbackQuery) {
      await fetch(TELEGRAM_API + "/bot" + channel.telegram_bot_token + "/answerCallbackQuery", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: callbackQuery.id }),
      }).catch((error) => console.error("Telegram callback acknowledgement failed", error));
      const callbackParts = String(callbackQuery.data || "").split(":");
      const action = callbackParts[0] || "";
      const callbackTenantId = callbackParts[1] || "";
      if (callbackTenantId && callbackTenantId !== channel.tenant_id) {
        await telegramSend(channel.telegram_bot_token, chatId, "هذا الزر مرتبط بشركة أخرى. افتح رابط الشركة الصحيح لبدء محادثتها.");
        return telegramJson({ ok: true, stale_callback: true });
      }
      let reply = "";
      if (action === "company_question") {
        const questions = Array.isArray(channel.telegram_bot_config?.quick_questions) && channel.telegram_bot_config.quick_questions.length ? channel.telegram_bot_config.quick_questions : ["ما الخدمات والمنتجات المتاحة؟", "كيف أحصل على عرض سعر؟", "أريد التحدث مع موظف"];
        const question = String(questions[Number(callbackParts[2])] || "").trim();
        if (question) {
          await queueTelegramAnswer(db, channel, chatId, question, conversation, lead, providerId + ":quick-question");
          return telegramJson({ ok: true, callback: action });
        }
        reply = "اختر سؤالاً من القائمة أو اكتب استفسارك مباشرة.";
      } else if (action === "company_catalog") {
        const catalog = await db.from("tenant_catalog_items").select("title,description,price,currency_code").eq("tenant_id", channel.tenant_id).eq("is_active", true).order("created_at", { ascending: true }).limit(8);
        if (catalog.error) throw catalog.error;
        const showPrices = channel.telegram_bot_config?.show_prices !== false;
        reply = catalog.data?.length
          ? "📦 أنظمة وخدمات " + tenant.name + "\n\n" + catalog.data.map((item: any, index: number) => (index + 1) + ". " + item.title + "\n" + String(item.description || "").slice(0, 250) + (showPrices && item.price != null ? "\nالسعر المسجل: " + item.price + " " + String(item.currency_code || "") : "")).join("\n\n") + "\n\n" + (channel.telegram_bot_config?.demo_mode ? String(channel.telegram_bot_config?.demo_price_notice || "تنبيه: هذه أسعار تجريبية وليست أسعاراً معتمدة.") + "\n\n" : "") + "أي نظام تحب نتوسع في شرحه؟"
          : "أهلاً بك! أرسل لنا نوع نشاطك التجاري وسنساعدك في اختيار النظام المناسب.";
      } else {
        const prompts: Record<string, string> = {
          company_quote: "العميل ضغط زر طلب عرض سعر. ابدأ معه حواراً تفاعلياً لجمع المنتج أو الخدمة والكمية والخيارات المطلوبة. ابحث أولاً في كتالوج الشركة عن المنتج وسعره وشروطه، والتزم بحد الخصم والضريبة وشروط الدفع والتسليم المسجلة. لا تعده بخصم أو سعر غير معتمد، ولا تدّع إنشاء PDF أو عرض رسمي قبل وجود سجل عرض سعر معتمد. اسأل سؤالاً واحداً في كل مرة.",
          company_offers: "العميل يريد معرفة العروض والباقات الحالية. ابحث في كتالوج الشركة ووثائقها النشطة عن العروض والخصومات وشروطها وتواريخها، واعرض الموجود فقط. إذا لم توجد عروض مسجلة فقل ذلك بوضوح.",
          company_support: "العميل يطلب التحدث مع موظف. تعامل مع طلبه كطلب تحويل بشري، استخدم إجراء التحويل المعتمد وأبلغه برسالة الشركة، ولا تدّع أن موظفاً متاح الآن ما لم يؤكد النظام ذلك.",
          company_about: "العميل اختار معرفة الشركة. أجب من ملف الشركة ومعلوماتها المحفوظة فقط: النشاط والنبذة والخدمات والعنوان وأوقات العمل. لا تخترع بيانات ناقصة.",
          company_contact: "العميل يريد التواصل مع الشركة. استخرج وسائل التواصل الرسمية وأوقات العمل من ملف الشركة وإعدادات البوت، واعرض الروابط المسجلة فقط. إذا كانت وسيلة غير موجودة فلا تخترعها."
        };
        const prompt = prompts[action] || "العميل اختار أحد خيارات الشركة. ساعده باستخدام معلومات الشركة المسجلة.";
        await queueTelegramAnswer(db, channel, chatId, prompt, conversation, lead, providerId + ":menu:" + action);
        return telegramJson({ ok: true, callback: action, routed_to_ai: true });
      }
    }
    if (command) {
      await handleCommand(db, channel.telegram_bot_token, chatId, command, channel, tenant.name || "الشركة", tenant);
      return telegramJson({ ok: true, command });
    }

    if ((message.photo?.length || message.document) && conversation.auto_reply_enabled !== false) {
      await processInvoice(db, channel, channel.telegram_bot_token, chatId, message, conversation, lead, providerId);
      return telegramJson({ ok: true, invoice_received: true });
    }

    if (incomingText && conversation.auto_reply_enabled !== false) {
      await queueTelegramAnswer(db, channel, chatId, incomingText, conversation, lead, providerId);
      return telegramJson({ ok: true, reply_queued: true });
    }
    return telegramJson({ ok: true });
  } catch (error) {
    // Return a retryable status. Personal and company handlers are idempotent,
    // so Telegram can redeliver updates after transient Gemini/DB/Telegram errors.
    const detail = error instanceof Error ? error.message : String(error);
    console.error("telegram-webhook processing error", {
      error: detail,
      update_id: payload?.update_id ?? null,
      chat_id: chatId,
      bot: diagnosticBotId,
    });
    return telegramJson({ ok: false, error: "telegram_update_processing_failed" }, 500);
  }
});
