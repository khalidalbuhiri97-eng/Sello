-- Sello unified store identity, WhatsApp Hub routing fields and quota aliases.
-- Additive only: existing rows and current quota accounting remain the source of truth.

alter table public.tenants
  add column if not exists store_code text
    default ('store_' || lower(substr(replace(gen_random_uuid()::text,'-',''),1,6))),
  add column if not exists logo_url text,
  add column if not exists owner_phone text,
  add column if not exists welcome_message text;

update public.tenants
set store_code = 'store_' || lower(substr(replace(gen_random_uuid()::text,'-',''),1,6))
where store_code is null or btrim(store_code) = '';

update public.tenants
set logo_url = brand_logo_url
where logo_url is null and brand_logo_url is not null;

create unique index if not exists tenants_store_code_uidx
  on public.tenants(store_code);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.tenants'::regclass and conname='tenants_store_code_format_check'
  ) then
    alter table public.tenants add constraint tenants_store_code_format_check
      check (store_code ~ '^store_[a-z0-9]{6,20}$') not valid;
  end if;
end $$;
alter table public.tenants validate constraint tenants_store_code_format_check;

create or replace function public.sync_tenant_logo_aliases()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.logo_url is null then new.logo_url := new.brand_logo_url;
    else new.brand_logo_url := new.logo_url;
    end if;
  elsif new.logo_url is distinct from old.logo_url then
    new.brand_logo_url := new.logo_url;
  elsif new.brand_logo_url is distinct from old.brand_logo_url then
    new.logo_url := new.brand_logo_url;
  end if;
  return new;
end;
$$;

drop trigger if exists tenants_sync_logo_aliases on public.tenants;
create trigger tenants_sync_logo_aliases
before insert or update of logo_url, brand_logo_url on public.tenants
for each row execute function public.sync_tenant_logo_aliases();

alter table public.conversations
  add column if not exists customer_phone text,
  add column if not exists channel text generated always as (channel_type) stored;

update public.conversations c
set customer_phone = nullif(regexp_replace(coalesce(l.phone_e164,''),'[^0-9+]','','g'),'')
from public.leads l
where l.id=c.lead_id and l.tenant_id=c.tenant_id
  and c.customer_phone is null
  and c.channel_type='whatsapp'
  and coalesce(l.phone_e164,'') !~ '^(telegram:|email:)';

create index if not exists conversations_customer_route_idx
  on public.conversations(tenant_id, channel_type, customer_phone, updated_at desc)
  where customer_phone is not null;

create index if not exists conversations_tenant_updated_idx
  on public.conversations(tenant_id, updated_at desc);

alter table public.tenant_quotas
  add column if not exists monthly_quota integer
    generated always as (ai_messages_limit) stored,
  add column if not exists used_count integer
    generated always as (ai_messages_used) stored,
  add column if not exists reset_at date
    generated always as (period_end) stored;

create index if not exists tenant_quotas_tenant_period_idx
  on public.tenant_quotas(tenant_id, period_start desc);

comment on column public.tenants.store_code is 'Stable public store identifier used by the unified WhatsApp Hub deep link.';
comment on column public.tenants.logo_url is 'Public store logo URL; synchronized with legacy brand_logo_url.';
comment on column public.tenants.owner_phone is 'Store owner WhatsApp phone in international E.164 format for customer handoff.';
comment on column public.conversations.customer_phone is 'Normalized customer phone used to resume unified WhatsApp Hub conversations.';
comment on column public.conversations.channel is 'Read-only compatibility alias of channel_type.';
comment on column public.tenant_quotas.monthly_quota is 'Read-only alias of ai_messages_limit; quota accounting remains atomic in existing RPCs.';
comment on column public.tenant_quotas.used_count is 'Read-only alias of ai_messages_used.';
comment on column public.tenant_quotas.reset_at is 'Read-only alias of period_end.';
