-- Sello Store Data Hub: additive foundation for connected commerce platforms.
-- Existing tenants, chats, catalog and channel records remain untouched.

create table if not exists public.store_connections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  provider text not null check (provider in ('salla','zid','shopify','woocommerce','custom')),
  external_store_id text not null,
  store_name text,
  store_url text,
  connection_status text not null default 'pending'
    check (connection_status in ('pending','connected','needs_reauth','paused','error','disconnected')),
  granted_scopes text[] not null default '{}',
  last_sync_at timestamptz,
  last_webhook_at timestamptz,
  last_error text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, provider, external_store_id)
);

create table if not exists public.store_products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  connection_id uuid not null references public.store_connections(id) on delete cascade,
  external_id text not null,
  sku text, name text not null, description text, product_url text, image_url text,
  currency_code char(3), price numeric(14,2), compare_at_price numeric(14,2),
  quantity_on_hand numeric(14,3), quantity_reserved numeric(14,3), quantity_available numeric(14,3),
  is_active boolean not null default true, product_type text, vendor text,
  tags text[] not null default '{}', source_updated_at timestamptz,
  synced_at timestamptz not null default now(), raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (connection_id, external_id)
);

create table if not exists public.store_customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  connection_id uuid not null references public.store_connections(id) on delete cascade,
  external_id text not null, full_name text, email text, phone text,
  orders_count integer, total_spent numeric(14,2), currency_code char(3),
  city text, country text, source_updated_at timestamptz,
  synced_at timestamptz not null default now(), raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (connection_id, external_id)
);

create table if not exists public.store_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  connection_id uuid not null references public.store_connections(id) on delete cascade,
  external_id text not null, order_number text, customer_external_id text,
  customer_name text, customer_phone text, status text, payment_status text, fulfillment_status text,
  currency_code char(3), subtotal numeric(14,2), discount_total numeric(14,2),
  shipping_total numeric(14,2), tax_total numeric(14,2), grand_total numeric(14,2),
  items jsonb not null default '[]'::jsonb, placed_at timestamptz, source_updated_at timestamptz,
  synced_at timestamptz not null default now(), raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (connection_id, external_id)
);

create table if not exists public.store_sync_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  connection_id uuid not null references public.store_connections(id) on delete cascade,
  sync_type text not null check (sync_type in ('initial','incremental','webhook','manual')),
  status text not null default 'running' check (status in ('running','completed','partial','failed')),
  products_seen integer not null default 0, customers_seen integer not null default 0,
  orders_seen integer not null default 0, error_count integer not null default 0,
  started_at timestamptz not null default now(), finished_at timestamptz,
  details jsonb not null default '{}'::jsonb
);

create table if not exists public.store_webhook_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  connection_id uuid not null references public.store_connections(id) on delete cascade,
  provider_event_id text not null, event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  processing_status text not null default 'received'
    check (processing_status in ('received','processing','processed','failed','ignored')),
  processing_error text, received_at timestamptz not null default now(), processed_at timestamptz,
  unique (connection_id, provider_event_id)
);

create index if not exists idx_store_connections_tenant on public.store_connections(tenant_id, connection_status);
create index if not exists idx_store_products_tenant_name on public.store_products(tenant_id, name);
create index if not exists idx_store_products_connection_updated on public.store_products(connection_id, source_updated_at desc);
create index if not exists idx_store_customers_tenant on public.store_customers(tenant_id);
create index if not exists idx_store_orders_tenant_placed on public.store_orders(tenant_id, placed_at desc);
create index if not exists idx_store_orders_connection_status on public.store_orders(connection_id, status);
create index if not exists idx_store_sync_runs_connection on public.store_sync_runs(connection_id, started_at desc);
create index if not exists idx_store_webhook_events_pending on public.store_webhook_events(processing_status, received_at)
  where processing_status in ('received','failed');

alter table public.store_connections enable row level security;
alter table public.store_products enable row level security;
alter table public.store_customers enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_sync_runs enable row level security;
alter table public.store_webhook_events enable row level security;

drop policy if exists store_connections_member_read on public.store_connections;
create policy store_connections_member_read on public.store_connections for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists store_products_member_read on public.store_products;
create policy store_products_member_read on public.store_products for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists store_customers_member_read on public.store_customers;
create policy store_customers_member_read on public.store_customers for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists store_orders_member_read on public.store_orders;
create policy store_orders_member_read on public.store_orders for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists store_sync_runs_manager_read on public.store_sync_runs;
create policy store_sync_runs_manager_read on public.store_sync_runs for select to authenticated using (private.has_tenant_role(tenant_id, array['owner','admin','manager']));
drop policy if exists store_webhook_events_manager_read on public.store_webhook_events;
create policy store_webhook_events_manager_read on public.store_webhook_events for select to authenticated using (private.has_tenant_role(tenant_id, array['owner','admin','manager']));

grant select on public.store_connections, public.store_products, public.store_customers, public.store_orders, public.store_sync_runs, public.store_webhook_events to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.store_connections, public.store_products, public.store_customers, public.store_orders, public.store_sync_runs, public.store_webhook_events from anon, authenticated;
