import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { adminClient, findChannel, getOrCreateLead, getConversation, saveInbound, answerCustomer, json } from "../_shared/sallou-core.ts";

Deno.serve(async (req: Request) => {
 if (req.method === "OPTIONS") return json({ ok: true });
 if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
 const secret = req.headers.get("x-sello-email-secret") || "";
 if (!secret) return json({ error: "Missing webhook authentication" }, 401);
 let event: any;
 try { event = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
 const data = event.data || event;
 const recipient = String(data.to?.[0]?.email || data.to || data.recipient || "").trim().toLowerCase();
 const sender = String(data.from?.email || data.from || data.sender || "").trim().toLowerCase();
 const providerId = String(data.email_id || data.id || data.message_id || event.id || "");
 const text = String(data.text || data.text_body || data.html || data.subject || "").trim();
 if (!recipient || !sender || !providerId || !text) return json({ error: "Email payload requires from, to, id and text." }, 400);
 const db = adminClient();
 try {
  const channel = await findChannel(db, "email", recipient);
  if (!channel || !channel.email_webhook_secret || channel.email_webhook_secret !== secret) return json({ error: "Unknown email channel or invalid signature." }, 401);
  const lead = await getOrCreateLead(db, channel.tenant_id, "email", sender, String(data.from_name || sender), null);
  const conversation = await getConversation(db, channel, "email", lead, sender);
  await saveInbound(db, channel, "email", conversation, lead, sender, text.slice(0, 20000), providerId, { subject: data.subject || "", from: sender, to: recipient, provider: event.type || "generic" });
  if (conversation.auto_reply_enabled !== false && !conversation.is_human_takeover) {
   await answerCustomer(db, channel, "email", sender, text.slice(0, 12000), conversation, lead, providerId);
  }
  return json({ ok: true });
 } catch (error) {
  console.error("email-webhook failed", error);
  return json({ error: error instanceof Error ? error.message : "Email processing failed" }, 500);
 }
});