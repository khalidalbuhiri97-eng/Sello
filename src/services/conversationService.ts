import { getSupabaseClient } from '../lib/supabase';
import type {
  Lead,
  LeadInsert,
  LeadStage,
  Message,
  MessageInsert,
  Quote,
  QuoteInsert,
  QuoteItem,
  QuoteStatus,
} from '../types/database';

function normalizeLead(row: Record<string, unknown>): Lead {
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    customer_phone: String(row.customer_phone ?? ''),
    customer_name: row.customer_name ? String(row.customer_name) : null,
    stage: String(row.stage ?? 'ai_active') as LeadStage,
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

function normalizeMessage(row: Record<string, unknown>): Message {
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    lead_id: String(row.lead_id),
    role: String(row.role ?? 'customer'),
    content: String(row.content ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function normalizeQuoteItems(raw: unknown): QuoteItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const qty = Math.max(0, Number(obj.quantity ?? obj.qty ?? 1));
    const unitPrice = Math.max(0, Number(obj.unit_price ?? obj.price ?? 0));
    const lineTotal =
      obj.line_total !== undefined
        ? Number(obj.line_total)
        : Number((qty * unitPrice).toFixed(2));
    return {
      catalog_item_id: obj.catalog_item_id ? String(obj.catalog_item_id) : null,
      name: String(obj.name ?? obj.item_name ?? 'منتج'),
      quantity: qty,
      unit_price: unitPrice,
      line_total: lineTotal,
    };
  });
}

function normalizeQuote(row: Record<string, unknown>): Quote {
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    lead_id: String(row.lead_id),
    items: normalizeQuoteItems(row.items),
    subtotal: Number(row.subtotal ?? 0),
    discount_percent: Number(row.discount_percent ?? 0),
    total_price: Number(row.total_price ?? 0),
    status: String(row.status ?? 'draft') as QuoteStatus,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function fetchLeadsByTenant(tenantId: string): Promise<Lead[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => normalizeLead(row as Record<string, unknown>));
}

export async function createLead(payload: LeadInsert): Promise<Lead> {
  const supabase = getSupabaseClient();
  const sanitized: LeadInsert = {
    tenant_id: payload.tenant_id,
    customer_phone: payload.customer_phone.trim(),
    customer_name: payload.customer_name?.trim() || null,
    stage: payload.stage || 'ai_active',
  };

  const { data, error } = await supabase
    .from('leads')
    .insert(sanitized)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeLead(data as Record<string, unknown>);
}

export async function updateLeadStage(leadId: string, stage: LeadStage): Promise<Lead> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('leads')
    .update({ stage })
    .eq('id', leadId)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeLead(data as Record<string, unknown>);
}

export async function fetchMessagesByLead(leadId: string): Promise<Message[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((row) => normalizeMessage(row as Record<string, unknown>));
}

export async function createMessage(payload: MessageInsert): Promise<Message> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('messages')
    .insert({
      tenant_id: payload.tenant_id,
      lead_id: payload.lead_id,
      role: payload.role,
      content: payload.content.trim(),
    })
    .select('*')
    .single();

  if (error) throw error;
  return normalizeMessage(data as Record<string, unknown>);
}

export async function fetchQuotesByLead(leadId: string): Promise<Quote[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('quotes')
    .select('*')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => normalizeQuote(row as Record<string, unknown>));
}

export async function createQuote(payload: QuoteInsert): Promise<Quote> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('quotes')
    .insert({
      tenant_id: payload.tenant_id,
      lead_id: payload.lead_id,
      items: payload.items,
      subtotal: Number(payload.subtotal.toFixed(2)),
      discount_percent: Number(payload.discount_percent.toFixed(2)),
      total_price: Number(payload.total_price.toFixed(2)),
      status: payload.status || 'draft',
    })
    .select('*')
    .single();

  if (error) throw error;
  return normalizeQuote(data as Record<string, unknown>);
}

export async function updateQuoteStatus(quoteId: string, status: QuoteStatus): Promise<Quote> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('quotes')
    .update({ status })
    .eq('id', quoteId)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeQuote(data as Record<string, unknown>);
}
