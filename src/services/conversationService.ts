import { getSupabaseClient } from "../lib/supabase";
import type { Conversation, Lead, LeadInsert, LeadStage, Message, MessageInsert, Quote, QuoteItem, QuoteStatus } from "../types/database";

function normalizeLead(row: Record<string, unknown>): Lead {
  return {
    id: String(row.id), tenant_id: String(row.tenant_id),
    full_name: row.full_name ? String(row.full_name) : null,
    phone_e164: String(row.phone_e164 ?? ""), email: row.email ? String(row.email) : null,
    source: String(row.source ?? "manual"), stage: String(row.stage ?? "new") as LeadStage,
    notes: row.notes ? String(row.notes) : null, assigned_to: row.assigned_to ? String(row.assigned_to) : null,
    intent: row.intent ? String(row.intent) : null, lead_score: Number(row.lead_score ?? 0),
    created_at: String(row.created_at ?? ""), updated_at: String(row.updated_at ?? ""),
  };
}
function normalizeMessage(row: Record<string, unknown>): Message {
  return {
    id: String(row.id), tenant_id: String(row.tenant_id), conversation_id: String(row.conversation_id),
    lead_id: String(row.lead_id), direction: String(row.direction) as Message["direction"],
    sender_type: String(row.sender_type) as Message["sender_type"], body: row.body ? String(row.body) : null,
    provider_message_id: row.provider_message_id ? String(row.provider_message_id) : null,
    status: String(row.status ?? "received"),
    payload: (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>,
    created_at: String(row.created_at ?? ""),
  };
}
function normalizeQuote(row: Record<string, unknown>): Quote {
  return {
    id: String(row.id), tenant_id: String(row.tenant_id), lead_id: String(row.lead_id),
    quote_number: Number(row.quote_number), status: String(row.status ?? "draft") as QuoteStatus,
    currency_code: String(row.currency_code ?? "USD"), subtotal: Number(row.subtotal ?? 0),
    requested_discount_percent: Number(row.requested_discount_percent ?? 0),
    applied_discount_percent: Number(row.applied_discount_percent ?? 0),
    discount_amount: Number(row.discount_amount ?? 0), tax_percent: Number(row.tax_percent ?? 0),
    tax_amount: Number(row.tax_amount ?? 0), total: Number(row.total ?? 0),
    notes: row.notes ? String(row.notes) : null, valid_until: row.valid_until ? String(row.valid_until) : null,
    created_by: row.created_by ? String(row.created_by) : null,
    idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    created_at: String(row.created_at ?? ""), updated_at: String(row.updated_at ?? ""),
  };
}
function normalizeQuoteItem(row: Record<string, unknown>): QuoteItem {
  return {
    id: String(row.id), tenant_id: String(row.tenant_id), quote_id: String(row.quote_id),
    catalog_item_id: row.catalog_item_id ? String(row.catalog_item_id) : null,
    item_name: String(row.item_name ?? ""), sku: row.sku ? String(row.sku) : null,
    quantity: Number(row.quantity ?? 0), unit_price: Number(row.unit_price ?? 0),
    line_total: Number(row.line_total ?? 0), created_at: String(row.created_at ?? ""),
  };
}

export async function fetchLeadsByTenant(tenantId: string): Promise<Lead[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("leads").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeLead(row as Record<string, unknown>));
}
export async function createLead(payload: LeadInsert): Promise<Lead> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("leads").insert({
    tenant_id: payload.tenant_id, phone_e164: payload.phone_e164.trim(),
    full_name: payload.full_name?.trim() || null, email: payload.email?.trim() || null,
    source: payload.source || "manual", stage: payload.stage || "new",
    notes: payload.notes || null, assigned_to: payload.assigned_to || null,
    intent: payload.intent || null, lead_score: Math.max(0, Math.min(100, Number(payload.lead_score) || 0)),
  }).select("*").single();
  if (error) throw error;
  return normalizeLead(data as Record<string, unknown>);
}
export async function updateLeadStage(leadId: string, stage: LeadStage): Promise<Lead> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("leads").update({ stage }).eq("id", leadId).select("*").single();
  if (error) throw error;
  return normalizeLead(data as Record<string, unknown>);
}
export async function fetchConversationsByTenant(tenantId: string): Promise<Conversation[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("conversations").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Conversation[];
}
export async function fetchMessagesByLead(leadId: string): Promise<Message[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("messages").select("*").eq("lead_id", leadId).order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeMessage(row as Record<string, unknown>));
}
export async function createMessage(payload: MessageInsert): Promise<Message> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("messages").insert({
    tenant_id: payload.tenant_id, conversation_id: payload.conversation_id, lead_id: payload.lead_id,
    direction: payload.direction, sender_type: payload.sender_type, body: payload.body,
    provider_message_id: payload.provider_message_id, status: payload.status, payload: payload.payload,
  }).select("*").single();
  if (error) throw error;
  return normalizeMessage(data as Record<string, unknown>);
}
export async function fetchQuotesByLead(leadId: string): Promise<Quote[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("quotes").select("*").eq("lead_id", leadId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeQuote(row as Record<string, unknown>));
}
export async function fetchQuoteItems(quoteId: string): Promise<QuoteItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("quote_items").select("*").eq("quote_id", quoteId).order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeQuoteItem(row as Record<string, unknown>));
}
export async function updateQuoteStatus(quoteId: string, status: QuoteStatus): Promise<Quote> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("quotes").update({ status }).eq("id", quoteId).select("*").single();
  if (error) throw error;
  return normalizeQuote(data as Record<string, unknown>);
}
