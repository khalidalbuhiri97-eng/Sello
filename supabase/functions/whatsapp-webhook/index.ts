import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createAdminClient } from "../_shared/auth.ts";
import { jsonResponse } from "../_shared/http.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function validSignature(raw: string, signature: string, secret: string): Promise<boolean> {
  if (!signature.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const expected = "sha256=" + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return constantTimeEqual(signature, expected);
}
async function sendWhatsApp(phoneId: string, token: string, to: string, text: string, version: string) {
  const response = await fetch("https://graph.facebook.com/" + version + "/" + phoneId + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/^\+/, ""), type: "text", text: { body: text } }),
  });
  const data = await response.jsonResponse().catch(() => ({}));
  return { ok: response.ok, data };
}
async function downloadWhatsAppMedia(mediaId: string, token: string, version: string) {
  const metadataResponse = await fetch("https://graph.facebook.com/" + version + "/" + mediaId, {
    headers: { Authorization: "Bearer " + token },
  });
  const metadata = await metadataResponse.jsonResponse().catch(() => ({}));
  if (!metadataResponse.ok || !metadata.url) throw new Error(metadata?.error?.message || "Could not resolve WhatsApp media URL.");
  const fileResponse = await fetch(metadata.url, { headers: { Authorization: "Bearer " + token } });
  if (!fileResponse.ok) throw new Error("Could not download WhatsApp media.");
  const contentType = (fileResponse.headers.get("content-type") || metadata.mime_type || "application/octet-stream").split(";")[0].toLowerCase();
  const bytes = new Uint8Array(await fileResponse.arrayBuffer());
  if (bytes.length > 20 * 1024 * 1024) throw new Error("Invoice attachment exceeds the 20 MB limit.");
  return { bytes, contentType, fileName: String(metadata.filename || mediaId) };
}

Deno.serve(async (req: Request) => {
  const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN") || "";
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    if (mode === "subscribe" && verifyToken && token === verifyToken && challenge) {
      return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }
    return new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const raw = await req.text();
  const appSecret = Deno.env.get("META_APP_SECRET") || "";
  const signature = req.headers.get("x-hub-signature-256") || "";
  if (!appSecret || !await validSignature(raw, signature, appSecret)) return jsonResponse({ error: "Invalid webhook signature." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "Supabase server configuration is incomplete." }, 503);
  const admin = createAdminClient(supabaseUrl, serviceKey);
  const version = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") || "v22.0";
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return jsonResponse({ error: "Invalid JSON payload." }, 400); }

  let processed = 0;
  let ignored = 0;
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      if (change.field !== "messages") continue;
      const phoneId = String(value.metadata?.phone_number_id || "");
      if (!phoneId) { ignored++; continue; }
      const { data: credentials, error: credentialError } = await admin.rpc("get_whatsapp_credentials_for_webhook", { p_phone_number_id: phoneId });
      if (credentialError) { console.error("WhatsApp credential lookup failed", credentialError.message); ignored++; continue; }
      const credential = credentials?.[0];
      if (!credential) { ignored++; continue; }

      for (const status of value.statuses || []) {
        const mapped = ["sent", "delivered", "read", "failed"].includes(status.status) ? status.status : "sent";
        await admin.from("messages").update({ status: mapped, payload: status })
          .eq("tenant_id", credential.tenant_id).eq("provider_message_id", status.id);
      }

      for (const message of value.messages || []) {
        const providerMessageId = String(message.id || "");
        const sender = String(message.from || "");
        if (!providerMessageId || !sender) { ignored++; continue; }
        const phone = "+" + sender.replace(/^\+/, "");
        const contact = (value.contacts || []).find((c: any) => c.wa_id === sender);
        let { data: lead } = await admin.from("leads").select("id,tenant_id,phone_e164,full_name")
          .eq("tenant_id", credential.tenant_id).eq("phone_e164", phone).maybeSingle();
        if (!lead) {
          const inserted = await admin.from("leads").insert({
            tenant_id: credential.tenant_id, phone_e164: phone, full_name: contact?.profile?.name || null,
            source: "whatsapp", stage: "new",
          }).select("id,tenant_id,phone_e164,full_name").single();
          if (inserted.error) {
            const retry = await admin.from("leads").select("id,tenant_id,phone_e164,full_name")
              .eq("tenant_id", credential.tenant_id).eq("phone_e164", phone).maybeSingle();
            if (!retry.data) { console.error("Lead insert failed", inserted.error.message); ignored++; continue; }
            lead = retry.data;
          } else lead = inserted.data;
        }
        let { data: conversation } = await admin.from("conversations").select("id,is_human_takeover")
          .eq("tenant_id", credential.tenant_id).eq("lead_id", lead.id).eq("status", "open")
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (!conversation) {
          const inserted = await admin.from("conversations").insert({
            tenant_id: credential.tenant_id, lead_id: lead.id, channel_id: credential.channel_id,
          }).select("id,is_human_takeover").single();
          if (inserted.error) { console.error("Conversation insert failed", inserted.error.message); ignored++; continue; }
          conversation = inserted.data;
        }

        let bodyText = "";
        let media: any = null;
        if (message.type === "text") bodyText = String(message.text?.body || "");
        else if (message.type === "image" || message.type === "document") {
          media = message[message.type] || {};
          bodyText = String(media.caption || (message.type === "image" ? "وصلت صورة تحتاج إلى فحص فاتورة." : "وصل مستند يحتاج إلى فحص فاتورة."));
        } else bodyText = "[رسالة WhatsApp من النوع: " + String(message.type || "unknown") + "]";

        const insertedMessage = await admin.from("messages").insert({
          tenant_id: credential.tenant_id, conversation_id: conversation.id, lead_id: lead.id,
          direction: "inbound", sender_type: "customer", body: bodyText,
          provider_message_id: providerMessageId, status: "received", payload: message,
        }).select("id").maybeSingle();
        if (insertedMessage.error) {
          if (insertedMessage.error.code === "23505") { ignored++; continue; }
          console.error("Message insert failed", insertedMessage.error.message); ignored++; continue;
        }
        processed++;

        if (media?.id && ["image", "document"].includes(message.type)) {
          try {
            const downloaded = await downloadWhatsAppMedia(String(media.id), credential.whatsapp_access_token, version);
            const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
            if (!allowed.includes(downloaded.contentType)) throw new Error("Only JPEG, PNG, WebP and PDF invoice files are supported.");
            const invoiceId = crypto.randomUUID();
            const extension = downloaded.contentType === "application/pdf" ? "pdf" : downloaded.contentType === "image/jpeg" ? "jpg" : downloaded.contentType.split("/")[1];
            const path = credential.tenant_id + "/" + invoiceId + "/whatsapp-" + invoiceId + "." + extension;
            const upload = await admin.storage.from("sello-invoices").upload(path, downloaded.bytes, { contentType: downloaded.contentType, upsert: false });
            if (upload.error) throw new Error("Could not securely store invoice media: " + upload.error.message);
            const extractionResponse = await fetch(supabaseUrl + "/functions/v1/extract-invoice", {
              method: "POST",
              headers: { Authorization: "Bearer " + serviceKey, apikey: serviceKey, "Content-Type": "application/json" },
              body: JSON.stringify({
                tenant_id: credential.tenant_id, storage_path: path, source: "whatsapp",
                file_name: downloaded.fileName, mime_type: downloaded.contentType,
                idempotency_key: "whatsapp-invoice:" + providerMessageId,
              }),
            });
            const extraction = await extractionResponse.jsonResponse().catch(() => ({}));
            let responseText: string;
            if (extractionResponse.ok && extraction.invoice) {
              const inv = extraction.invoice;
              responseText = (inv.needs_human_review ? "استلمت الفاتورة، لكن توجد أرقام أو فروقات تحتاج مراجعة بشرية." : "تم استخراج الفاتورة وفحص حساباتها بنجاح.") +
                "\\nرقم الفاتورة: " + (inv.invoice_number || "غير واضح") +
                "\\nالإجمالي: " + inv.total + " " + inv.currency_code +
                "\\nدرجة الثقة: " + Math.round(Number(inv.confidence || 0) * 100) + "%";
              await admin.from("messages").update({ payload: { ...message, invoice_id: inv.id, extraction } })
                .eq("tenant_id", credential.tenant_id).eq("provider_message_id", providerMessageId);
            } else responseText = "وصلت الفاتورة، لكن تعذر استخراجها آلياً الآن. تم الاحتفاظ بالملف لمراجعته. " + String(extraction.error || "");
            const sent = await sendWhatsApp(phoneId, credential.whatsapp_access_token, sender, responseText, version);
            await admin.from("messages").insert({
              tenant_id: credential.tenant_id, conversation_id: conversation.id, lead_id: lead.id,
              direction: "outbound", sender_type: "agent", body: responseText,
              provider_message_id: sent.data?.messages?.[0]?.id || null, status: sent.ok ? "sent" : "failed", payload: sent.data,
            });
          } catch (error) {
            const errorText = error instanceof Error ? error.message : "Invoice processing failed.";
            const fallback = "تعذر معالجة الملف المرسل: " + errorText;
            const sent = await sendWhatsApp(phoneId, credential.whatsapp_access_token, sender, fallback, version);
            await admin.from("messages").insert({
              tenant_id: credential.tenant_id, conversation_id: conversation.id, lead_id: lead.id,
              direction: "outbound", sender_type: "agent", body: fallback,
              provider_message_id: sent.data?.messages?.[0]?.id || null, status: sent.ok ? "sent" : "failed", payload: sent.data,
            });
          }
          continue;
        }

        if (message.type === "text" && !conversation.is_human_takeover) {
          const aiResponse = await fetch(supabaseUrl + "/functions/v1/ai-sales-agent", {
            method: "POST",
            headers: { Authorization: "Bearer " + serviceKey, apikey: serviceKey, "Content-Type": "application/json" },
            body: JSON.stringify({
              tenant_id: credential.tenant_id, lead_id: lead.id, conversation_id: conversation.id,
              message: bodyText, idempotency_key: "whatsapp-ai:" + providerMessageId, send_whatsapp: true,
            }),
          });
          if (!aiResponse.ok) {
            const aiError = await aiResponse.jsonResponse().catch(() => ({}));
            const fallback = "شكراً لتواصلك معنا. استلمنا رسالتك وسيقوم أحد أعضاء الفريق بالرد عليك قريباً.";
            const sent = await sendWhatsApp(phoneId, credential.whatsapp_access_token, sender, fallback, version);
            await admin.from("messages").insert({
              tenant_id: credential.tenant_id, conversation_id: conversation.id, lead_id: lead.id,
              direction: "outbound", sender_type: "agent", body: fallback,
              provider_message_id: sent.data?.messages?.[0]?.id || null, status: sent.ok ? "sent" : "failed",
              payload: { fallback: true, error: aiError.error || "AI agent failed" },
            });
          }
        }
      }
    }
  }
  return jsonResponse({ received: true, processed, ignored });
});
