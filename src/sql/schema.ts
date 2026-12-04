export const SUPABASE_SCHEMA_SQL = `-- Sello Multi-Tenant WhatsApp AI Sales & Support Schema
-- Run this SQL inside your Supabase SQL Editor

create extension if not exists "pgcrypto";

-- 1. tenants: بيانات الشركات وإعدادات الوكيل وواتساب
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text default '',
  sales_persona text default '',
  max_discount_percent numeric(5, 2) not null default 0 check (max_discount_percent >= 0 and max_discount_percent <= 100),
  currency text not null default 'SAR',
  whatsapp_phone_id text default '',
  whatsapp_access_token text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. catalog_items: منتجات وخدمات كل شركة
create table if not exists public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  description text default '',
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  min_qty integer not null default 1 check (min_qty >= 1),
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. leads: العملاء المحتملون لكل شركة
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_phone text not null,
  customer_name text,
  stage text not null default 'ai_active',
  created_at timestamptz not null default now(),
  unique (tenant_id, customer_phone)
);

-- 4. messages: سجل محادثات واتساب والوكيل
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  role text not null check (role in ('customer', 'assistant', 'agent', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

-- 5. quotes: عروض الأسعار المحسوبة لكل عميل
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(12, 2) not null default 0,
  discount_percent numeric(5, 2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  total_price numeric(12, 2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

-- Indexes for fast multi-tenant queries
create index if not exists idx_catalog_items_tenant on public.catalog_items(tenant_id);
create index if not exists idx_leads_tenant_stage on public.leads(tenant_id, stage);
create index if not exists idx_messages_lead_created on public.messages(lead_id, created_at asc);
create index if not exists idx_quotes_lead_created on public.quotes(lead_id, created_at desc);

-- Enable Row Level Security (RLS)
alter table public.tenants enable row level security;
alter table public.catalog_items enable row level security;
alter table public.leads enable row level security;
alter table public.messages enable row level security;
alter table public.quotes enable row level security;

-- Development / Dashboard Policies (Replace with auth.uid() tenant scoping in production)
create policy "Allow dashboard access to tenants" on public.tenants for all using (true) with check (true);
create policy "Allow dashboard access to catalog_items" on public.catalog_items for all using (true) with check (true);
create policy "Allow dashboard access to leads" on public.leads for all using (true) with check (true);
create policy "Allow dashboard access to messages" on public.messages for all using (true) with check (true);
create policy "Allow dashboard access to quotes" on public.quotes for all using (true) with check (true);
`;
