import { getSupabaseClient } from '../lib/supabase';
import type { CatalogItem, CatalogItemInsert, CatalogItemUpdate } from '../types/database';

function normalizeCatalogItem(row: Record<string, unknown>): CatalogItem {
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    name: String(row.name ?? ''),
    description: row.description ? String(row.description) : null,
    unit_price: Number(row.unit_price ?? 0),
    min_qty: Math.max(1, Number(row.min_qty ?? 1)),
    is_available: Boolean(row.is_available),
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

export async function fetchCatalogByTenant(tenantId: string): Promise<CatalogItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('catalog_items')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => normalizeCatalogItem(row as Record<string, unknown>));
}

export async function createCatalogItem(payload: CatalogItemInsert): Promise<CatalogItem> {
  const supabase = getSupabaseClient();
  const sanitized: CatalogItemInsert = {
    tenant_id: payload.tenant_id,
    name: payload.name.trim(),
    description: payload.description?.trim() || '',
    unit_price: Math.max(0, Number(Number(payload.unit_price || 0).toFixed(2))),
    min_qty: Math.max(1, Math.floor(Number(payload.min_qty) || 1)),
    is_available: Boolean(payload.is_available),
  };

  const { data, error } = await supabase
    .from('catalog_items')
    .insert(sanitized)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeCatalogItem(data as Record<string, unknown>);
}

export async function updateCatalogItem(
  id: string,
  updates: CatalogItemUpdate,
): Promise<CatalogItem> {
  const supabase = getSupabaseClient();
  const sanitized: CatalogItemUpdate = {};

  if (updates.name !== undefined) sanitized.name = updates.name.trim();
  if (updates.description !== undefined) sanitized.description = updates.description?.trim() ?? '';
  if (updates.unit_price !== undefined) {
    sanitized.unit_price = Math.max(0, Number(Number(updates.unit_price || 0).toFixed(2)));
  }
  if (updates.min_qty !== undefined) {
    sanitized.min_qty = Math.max(1, Math.floor(Number(updates.min_qty) || 1));
  }
  if (updates.is_available !== undefined) sanitized.is_available = Boolean(updates.is_available);

  const { data, error } = await supabase
    .from('catalog_items')
    .update(sanitized)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeCatalogItem(data as Record<string, unknown>);
}

export async function deleteCatalogItem(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('catalog_items').delete().eq('id', id);
  if (error) throw error;
}
