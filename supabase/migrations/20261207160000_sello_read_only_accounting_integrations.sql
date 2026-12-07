create table if not exists public.tenant_integrations (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 provider_name text not null,
 base_url text not null,
 auth_type text not null default 'bearer' check (auth_type in ('bearer','api_key')),
 api_key_header text not null default 'X-API-Key',
 read_only boolean not null default true check (read_only = true),
 status text not null default 'pending' check (status in ('pending','connected','error','disabled')),
 endpoint_map jsonb not null default '{}'::jsonb,
 last_tested_at timestamptz,
 last_sync_at timestamptz,
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(tenant_id, provider_name)
);
create table if not exists private.tenant_integration_credentials (
 integration_id uuid primary key references public.tenant_integrations(id) on delete cascade,
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 api_secret text not null,
 updated_at timestamptz not null default now()
);
alter table public.tenant_integrations enable row level security;
alter table private.tenant_integration_credentials enable row level security;
revoke all on private.tenant_integration_credentials from anon, authenticated;
revoke insert, update, delete on public.tenant_integrations from anon, authenticated;
grant select on public.tenant_integrations to authenticated;
drop policy if exists tenant_integrations_member_read on public.tenant_integrations;
create policy tenant_integrations_member_read on public.tenant_integrations for select to authenticated
using (exists(select 1 from public.tenant_members m where m.tenant_id=tenant_integrations.tenant_id and m.user_id=auth.uid()));
comment on table public.tenant_integrations is 'Tenant-scoped accounting/ERP connectors. Read-only is enforced at schema and Edge Function layers.';
comment on column public.tenant_integrations.read_only is 'Always true. Sello integration never writes to external accounting systems.';
