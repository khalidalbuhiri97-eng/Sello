create table if not exists public.salla_link_codes (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 code_hash text not null unique,
 expires_at timestamptz not null,
 consumed_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create table if not exists public.salla_pending_authorizations (
 merchant_id text primary key,
 access_token text not null,
 refresh_token text,
 token_expires_at timestamptz,
 granted_scopes text[] not null default '{}',
 updated_at timestamptz not null default now()
);
alter table public.salla_link_codes enable row level security;
alter table public.salla_pending_authorizations enable row level security;
revoke all on public.salla_link_codes, public.salla_pending_authorizations from anon, authenticated;
grant all on public.salla_link_codes, public.salla_pending_authorizations to service_role;
create index if not exists idx_salla_link_codes_expiry on public.salla_link_codes(expires_at) where consumed_at is null;
