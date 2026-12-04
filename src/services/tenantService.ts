import { getSupabaseClient } from "../lib/supabase";
import type { Tenant, TenantInsert, TenantUpdate } from "../types/database";

const TENANT_COLUMNS = [
  "id", "name", "slug", "currency_code", "max_discount_percent", "reply_style",
  "custom_reply_instructions", "industry", "sales_persona", "tone", "payment_terms",
  "delivery_terms", "default_tax_percent", "is_active", "created_at", "updated_at",
].join(",");

function normalizeTenant(row: Record<string, unknown>): Tenant {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    currency_code: String(row.currency_code ?? "USD").trim(),
    max_discount_percent: Number(row.max_discount_percent ?? 0),
    reply_style: String(row.reply_style ?? "professional"),
    custom_reply_instructions: row.custom_reply_instructions ? String(row.custom_reply_instructions) : null,
    industry: String(row.industry ?? "general"),
    sales_persona: String(row.sales_persona ?? ""),
    tone: String(row.tone ?? "professional"),
    payment_terms: String(row.payment_terms ?? ""),
    delivery_terms: String(row.delivery_terms ?? ""),
    default_tax_percent: Number(row.default_tax_percent ?? 0),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function fetchTenants(): Promise<Tenant[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("tenants").select(TENANT_COLUMNS).order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeTenant(row as Record<string, unknown>));
}

export async function createTenant(payload: TenantInsert): Promise<Tenant> {
  const supabase = getSupabaseClient();
  const slug = (payload.slug || ("sello-" + crypto.randomUUID().slice(0, 8)))
    .toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const { data: tenantId, error: createError } = await supabase.rpc("create_tenant_with_owner", {
    p_name: payload.name.trim(),
    p_slug: slug,
    p_currency_code: (payload.currency_code || "USD").toUpperCase(),
  });
  if (createError) throw createError;

  const updates: Record<string, unknown> = {};
  for (const key of ["industry", "sales_persona", "tone", "max_discount_percent", "reply_style", "custom_reply_instructions", "payment_terms", "delivery_terms", "default_tax_percent"] as const) {
    if (payload[key] !== undefined) updates[key] = payload[key];
  }
  if (Object.keys(updates).length) {
    const { error } = await supabase.from("tenants").update(updates).eq("id", tenantId);
    if (error) throw error;
  }
  const { data, error } = await supabase.from("tenants").select(TENANT_COLUMNS).eq("id", tenantId).single();
  if (error) throw error;
  return normalizeTenant(data as Record<string, unknown>);
}

export async function updateTenant(id: string, updates: TenantUpdate): Promise<Tenant> {
  const supabase = getSupabaseClient();
  const safeUpdates: Record<string, unknown> = {};
  for (const key of ["name", "currency_code", "max_discount_percent", "reply_style", "custom_reply_instructions", "industry", "sales_persona", "tone", "payment_terms", "delivery_terms", "default_tax_percent", "is_active"] as const) {
    if (updates[key] !== undefined) safeUpdates[key] = updates[key];
  }
  const { data, error } = await supabase.from("tenants").update(safeUpdates).eq("id", id).select(TENANT_COLUMNS).single();
  if (error) throw error;
  return normalizeTenant(data as Record<string, unknown>);
}

export async function deleteTenant(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("tenants").delete().eq("id", id);
  if (error) throw error;
}
