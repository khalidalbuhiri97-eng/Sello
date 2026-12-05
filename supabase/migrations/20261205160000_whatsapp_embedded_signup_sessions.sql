create table if not exists private.whatsapp_embedded_signup_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  state_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_embedded_signup_sessions_expiry_idx
  on private.whatsapp_embedded_signup_sessions (expires_at)
  where used_at is null;
alter table private.whatsapp_embedded_signup_sessions enable row level security;
revoke all on private.whatsapp_embedded_signup_sessions from public, anon, authenticated;
grant usage on schema private to service_role;
grant all on private.whatsapp_embedded_signup_sessions to service_role;
