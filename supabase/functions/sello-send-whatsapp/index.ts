import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient, findChannel, findGupshupChannel, sendOutbound, json } from "../_shared/sallou-core.ts";

Deno.serve(async (req: Request) => {
 if (req.method === "OPTIONS") return json({ ok: true });
 if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
 const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
 const url = Deno.env.get("SUPABASE_URL") || "";
 const key = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
 if (!token || !url || !key) return json({ error: "Authentication configuration missing" }, 401);
 const userClient = createClient(url, key, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
 const auth = await userClient.auth.getUser();
 if (auth.error || !auth.data.user) return json({ error: "Unauthenticated" }, 401);
 const body = await req.json().catch(() => null);
 const tenantId = String(body?.tenant_id || "");
 const leadId = String(body?.lead_id || "");
 const message = String(body?.body || "").trim();
 if (!tenantId || !leadId || !message || message.length > 4000) return json({ error: "tenant_id, lead_id and a message up to 4000 characters are required" }, 400);
 const member = await userClient.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", auth.data.user.id).maybeSingle();
 if (member.error || !member.data || !["owner", "admin", "manager", "sales", "agent"].includes(member.data.role)) return json({ error: "Workspace access denied" }, 403);
 const db = adminClient();
 const lead = await db.from("leads").select("id,tenant_id,phone_e164").eq("tenant_id", tenantId).eq("id", leadId).single();
 if (lead.error || !lead.data) return json({ error: "Lead not found" }, 404);
 const conversation = await db.from("conversations").select("id,tenant_id,lead_id,channel_type,tenant_channel_id,last_inbound_at")
  .eq("tenant_id", tenantId).eq("lead_id", leadId).eq("status", "open").eq("channel_type", "whatsapp")
  .order("created_at", { ascending: false }).limit(1).maybeSingle();
 if (conversation.error || !conversation.data) return json({ error: "No open WhatsApp conversation exists for this lead" }, 404);
 if (!conversation.data.tenant_channel_id) return json({ error: "Conversation is not linked to a WhatsApp channel" }, 409);
 const channelRow = await db.from("tenant_channels").select("id,tenant_id,platform,phone_number_id,whatsapp_provider,app_name,source_phone,is_active")
  .eq("id", conversation.data.tenant_channel_id).eq("tenant_id", tenantId).single();
 if (channelRow.error || !channelRow.data || !channelRow.data.is_active) return json({ error: "WhatsApp channel is not active" }, 409);
 let channel:any;
 if (channelRow.data.whatsapp_provider === "gupshup") channel = await findGupshupChannel(db, String(channelRow.data.app_name || ""), String(channelRow.data.source_phone || ""));
 else channel = await findChannel(db, "whatsapp", String(channelRow.data.phone_number_id || ""));
 if (!channel) return json({ error: "WhatsApp provider credentials are unavailable" }, 409);
 const lastInbound = conversation.data.last_inbound_at ? new Date(conversation.data.last_inbound_at).getTime() : 0;
 if (!lastInbound || Date.now() - lastInbound > 24 * 60 * 60 * 1000) return json({ error: "انتهت نافذة خدمة واتساب 24 ساعة. أرسل قالباً معتمداً من مزود واتساب." }, 409);
 try {
  const sent = await sendOutbound(db, channel, "whatsapp", String(lead.data.phone_e164 || ""), message, { id: conversation.data.id }, { id: lead.data.id }, "manual", "service", "legacy-manual:" + auth.data.user.id + ":" + crypto.randomUUID());
  return json({ ok: true, provider: channel.whatsapp_provider || "meta", provider_message_id: sent.id, cost: sent.cost });
 } catch (error) { return json({ error: error instanceof Error ? error.message : "WhatsApp send failed" }, 502); }
});
