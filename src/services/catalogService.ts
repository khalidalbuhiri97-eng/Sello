import { getSupabaseClient } from "../lib/supabase";
import type { CatalogItem, CatalogItemInsert, CatalogItemUpdate } from "../types/database";

function normalizeCatalogItem(row: Record<string, unknown>): CatalogItem {
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    sku: row.sku ? String(row.sku) : null,
    name: String(row.name ?? ""),
    description: row.description ? String(row.description) : null,
    item_type: row.item_type === "service" ? "service" : "product",
    unit: String(row.unit ?? "unit"),
    unit_price: Number(row.unit_price ?? 0),
    currency_code: String(row.currency_code ?? "USD").trim(),
    is_available: Boolean(row.is_available),
    metadata: (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function fetchCatalogByTenant(tenantId: string): Promise<CatalogItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("catalog_items").select("*")
    .eq("tenant_id", tenantId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeCatalogItem(row as Record<string, unknown>));
}

export async function createCatalogItem(payload: CatalogItemInsert): Promise<CatalogItem> {
  const supabase = getSupabaseClient();
  const sanitized: CatalogItemInsert = {
    tenant_id: payload.tenant_id,
    sku: payload.sku?.trim() || null,
    name: payload.name.trim(),
    description: payload.description?.trim() || null,
    item_type: payload.item_type,
    unit: payload.unit.trim() || "unit",
    unit_price: Math.max(0, Number(Number(payload.unit_price || 0).toFixed(2))),
    currency_code: payload.currency_code.toUpperCase(),
    is_available: Boolean(payload.is_available),
    metadata: payload.metadata || {},
  };
  const { data, error } = await supabase.from("catalog_items").insert(sanitized).select("*").single();
  if (error) throw error;
  return normalizeCatalogItem(data as Record<string, unknown>);
}

export async function updateCatalogItem(id: string, updates: CatalogItemUpdate): Promise<CatalogItem> {
  const supabase = getSupabaseClient();
  const sanitized: CatalogItemUpdate = {};
  if (updates.sku !== undefined) sanitized.sku = updates.sku?.trim() || null;
  if (updates.name !== undefined) sanitized.name = updates.name.trim();
  if (updates.description !== undefined) sanitized.description = updates.description?.trim() || null;
  if (updates.item_type !== undefined) sanitized.item_type = updates.item_type;
  if (updates.unit !== undefined) sanitized.unit = updates.unit.trim() || "unit";
  if (updates.unit_price !== undefined) sanitized.unit_price = Math.max(0, Number(Number(updates.unit_price).toFixed(2)));
  if (updates.currency_code !== undefined) sanitized.currency_code = updates.currency_code.toUpperCase();
  if (updates.is_available !== undefined) sanitized.is_available = Boolean(updates.is_available);
  if (updates.metadata !== undefined) sanitized.metadata = updates.metadata;
  const { data, error } = await supabase.from("catalog_items").update(sanitized).eq("id", id).select("*").single();
  if (error) throw error;
  return normalizeCatalogItem(data as Record<string, unknown>);
}

export async function deleteCatalogItem(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("catalog_items").delete().eq("id", id);
  if (error) throw error;
}
