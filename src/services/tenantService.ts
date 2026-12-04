import { getSupabaseClient } from '../lib/supabase';
import type { Tenant, TenantInsert, TenantUpdate } from '../types/database';

function normalizeTenant(row: Record<string, unknown>): Tenant {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    industry: row.industry ? String(row.industry) : null,
    sales_persona: row.sales_persona ? String(row.sales_persona) : null,
    max_discount_percent: Number(row.max_discount_percent ?? 0),
    currency: String(row.currency ?? 'SAR'),
    whatsapp_phone_id: row.whatsapp_phone_id ? String(row.whatsapp_phone_id) : null,
    whatsapp_access_token: row.whatsapp_access_token ? String(row.whatsapp_access_token) : null,
    is_active: Boolean(row.is_active),
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

export async function fetchTenants(): Promise<Tenant[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((row) => normalizeTenant(row as Record<string, unknown>));
}

export async function createTenant(payload: TenantInsert): Promise<Tenant> {
  const supabase = getSupabaseClient();
  const sanitized: TenantInsert = {
    name: payload.name.trim(),
    industry: payload.industry?.trim() || '',
    sales_persona: payload.sales_persona?.trim() || '',
    max_discount_percent: Math.max(0, Math.min(100, Number(payload.max_discount_percent) || 0)),
    currency: (payload.currency || 'SAR').trim().toUpperCase(),
    whatsapp_phone_id: payload.whatsapp_phone_id?.trim() || '',
    whatsapp_access_token: payload.whatsapp_access_token?.trim() || '',
    is_active: Boolean(payload.is_active),
  };

  const { data, error } = await supabase
    .from('tenants')
    .insert(sanitized)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeTenant(data as Record<string, unknown>);
}

export async function updateTenant(id: string, updates: TenantUpdate): Promise<Tenant> {
  const supabase = getSupabaseClient();
  const sanitized: TenantUpdate = {};

  if (updates.name !== undefined) sanitized.name = updates.name.trim();
  if (updates.industry !== undefined) sanitized.industry = updates.industry?.trim() ?? '';
  if (updates.sales_persona !== undefined) sanitized.sales_persona = updates.sales_persona?.trim() ?? '';
  if (updates.max_discount_percent !== undefined) {
    sanitized.max_discount_percent = Math.max(
      0,
      Math.min(100, Number(updates.max_discount_percent) || 0),
    );
  }
  if (updates.currency !== undefined) sanitized.currency = updates.currency.trim().toUpperCase() || 'SAR';
  if (updates.whatsapp_phone_id !== undefined) {
    sanitized.whatsapp_phone_id = updates.whatsapp_phone_id?.trim() ?? '';
  }
  if (updates.whatsapp_access_token !== undefined) {
    sanitized.whatsapp_access_token = updates.whatsapp_access_token?.trim() ?? '';
  }
  if (updates.is_active !== undefined) sanitized.is_active = Boolean(updates.is_active);

  const { data, error } = await supabase
    .from('tenants')
    .update(sanitized)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return normalizeTenant(data as Record<string, unknown>);
}

export async function deleteTenant(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('tenants').delete().eq('id', id);
  if (error) throw error;
}
