create schema if not exists private;
create table if not exists private.store_connection_secrets (
 connection_id uuid primary key references public.store_connections(id) on delete cascade,
 access_token text not null, refresh_token text, token_expires_at timestamptz,
 token_updated_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table private.store_connection_secrets enable row level security;
revoke all on private.store_connection_secrets from anon, authenticated;
grant usage on schema private to service_role;
grant all on private.store_connection_secrets to service_role;
create table if not exists private.salla_oauth_states (
 state_hash text primary key, tenant_id uuid not null references public.tenants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 pending_connection_id uuid not null references public.store_connections(id) on delete cascade,
 expires_at timestamptz not null, consumed_at timestamptz, created_at timestamptz not null default now()
);
alter table private.salla_oauth_states enable row level security;
revoke all on private.salla_oauth_states from anon, authenticated;
grant all on private.salla_oauth_states to service_role;
create index if not exists idx_salla_oauth_states_expiry on private.salla_oauth_states(expires_at);
