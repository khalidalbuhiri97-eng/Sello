-- Central Sello WhatsApp Cloud API credentials, isolated from tenant credentials.
create table if not exists private.central_whatsapp_credentials (
  id text primary key default 'central' check (id = 'central'),
  phone_number_id text not null,
  waba_id text not null,
  access_token text not null,
  verify_token text not null,
  display_phone_number text,
  verified_name text,
  configured_by uuid,
  updated_at timestamptz not null default now(),
  constraint central_whatsapp_phone_number_id_nonempty check (length(trim(phone_number_id)) > 0),
  constraint central_whatsapp_waba_id_nonempty check (length(trim(waba_id)) > 0),
  constraint central_whatsapp_access_token_nonempty check (length(trim(access_token)) > 20),
  constraint central_whatsapp_verify_token_nonempty check (length(trim(verify_token)) >= 8)
);
alter table private.central_whatsapp_credentials enable row level security;
revoke all on table private.central_whatsapp_credentials from public, anon, authenticated;
grant select, insert, update, delete on table private.central_whatsapp_credentials to service_role;
comment on table private.central_whatsapp_credentials is 'Central Sello WhatsApp Cloud API credentials. Service-role only; never exposed to clients.';
