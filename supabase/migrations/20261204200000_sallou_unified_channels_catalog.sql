-- Sallou unified channels, messaging billing and dynamic catalog upgrade.
-- Additive migration: preserves existing WhatsApp schema and all tenant data.
create schema if not exists private;

create table if not exists public.tenant_channels (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 platform text not null check (platform in ('whatsapp','telegram')),
 display_name text not null default '',
 phone_number_id text,
 bot_username text,
 connection_status text not null default 'disconnected'
   check (connection_status in ('disconnected','pending','connected','error')),
 is_active boolean not null default true,
 meta_base_cost numeric(14,6) not null default 0 check(meta_base_cost >= 0),
 per_message_markup_amount numeric(14,6) not null default 0 check(per_message_markup_amount >= 0),
 markup_percentage numeric(7,4) not null default 0 check(markup_percentage between 0 and 1000),
 telegram_message_cost numeric(14,6) not null default 0 check(telegram_message_cost >= 0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint tenant_channels_tenant_platform_key unique(tenant_id,platform),
 constraint tenant_channels_id_tenant_key unique(id,tenant_id)
);
create unique index if not exists tenant_channels_whatsapp_phone_uidx
 on public.tenant_channels(phone_number_id) where platform='whatsapp' and phone_number_id is not null;
create index if not exists tenant_channels_tenant_idx on public.tenant_channels(tenant_id,platform,is_active);

create table if not exists private.tenant_channel_credentials (
 channel_id uuid primary key references public.tenant_channels(id) on delete cascade,
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 access_token text,
 verify_token text,
 telegram_bot_token text,
 telegram_webhook_secret text,
 updated_at timestamptz not null default now(),
 constraint tenant_channel_credentials_channel_tenant_key unique(channel_id,tenant_id),
 foreign key(channel_id,tenant_id) references public.tenant_channels(id,tenant_id) on delete cascade
);
alter table private.tenant_channel_credentials enable row level security;
revoke all on schema private from public,anon,authenticated;
revoke all on private.tenant_channel_credentials from public,anon,authenticated;
grant usage on schema private to service_role;

create table if not exists public.tenant_catalog_items (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 title text not null,
 category text not null default '',
 description text not null default '',
 item_type text not null default 'product' check(item_type in ('product','service','definition','policy')),
 sku text,
 price numeric(14,2) check(price is null or price >= 0),
 currency_code char(3),
 availability text not null default 'available',
 keywords text[] not null default '{}'::text[],
 custom_attributes jsonb not null default '{}'::jsonb,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint tenant_catalog_items_id_tenant_key unique(id,tenant_id)
);
create index if not exists tenant_catalog_items_search_idx
 on public.tenant_catalog_items(tenant_id,is_active,item_type);
create index if not exists tenant_catalog_items_keywords_idx
 on public.tenant_catalog_items using gin(keywords);
create index if not exists tenant_catalog_items_attributes_idx
 on public.tenant_catalog_items using gin(custom_attributes);

create table if not exists public.tenant_training_docs (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 title text not null,
 document_type text not null default 'text' check(document_type in ('text','file','url','faq','policy')),
 content text not null default '',
 storage_path text,
 source_url text,
 metadata jsonb not null default '{}'::jsonb,
 is_active boolean not null default true,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists tenant_training_docs_search_idx
 on public.tenant_training_docs(tenant_id,is_active,document_type);

create table if not exists public.tenant_custom_field_definitions (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 field_label text not null,
 field_key text not null,
 field_purpose text not null,
 field_type text not null check(field_type in ('text','number','boolean','list')),
 applies_to text not null default 'catalog' check(applies_to in ('catalog','lead','both')),
 is_required boolean not null default false,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint tenant_custom_field_key unique(tenant_id,field_key)
);
create index if not exists tenant_custom_fields_active_idx
 on public.tenant_custom_field_definitions(tenant_id,is_active);

alter table public.tenant_catalog_items add column if not exists custom_attributes jsonb not null default '{}'::jsonb;
alter table public.catalog_items add column if not exists category text not null default '';
alter table public.catalog_items add column if not exists keywords text[] not null default '{}'::text[];
alter table public.catalog_items add column if not exists custom_attributes jsonb not null default '{}'::jsonb;
alter table public.leads add column if not exists external_customer_id text;
alter table public.leads add column if not exists username text;
alter table public.leads add column if not exists custom_attributes jsonb not null default '{}'::jsonb;
alter table public.conversations add column if not exists tenant_channel_id uuid;
alter table public.conversations add column if not exists channel_type text not null default 'whatsapp';
alter table public.conversations add column if not exists customer_external_id text;
alter table public.conversations add column if not exists last_inbound_at timestamptz;
alter table public.conversations add column if not exists auto_reply_enabled boolean not null default true;
alter table public.messages add column if not exists channel_type text not null default 'whatsapp';
alter table public.messages add column if not exists message_category text not null default 'inbound';
alter table public.messages add column if not exists sender_mode text not null default 'automatic';
alter table public.messages add column if not exists meta_base_cost numeric(14,6) not null default 0;
alter table public.messages add column if not exists markup_amount numeric(14,6) not null default 0;
alter table public.messages add column if not exists billed_cost numeric(14,6) not null default 0;
alter table public.messages add column if not exists currency_code char(3) not null default 'USD';
alter table public.messages add column if not exists provider_chat_id text;
alter table public.messages add column if not exists idempotency_key text;
alter table public.messages add column if not exists media_url text;

do $$ begin
 if not exists(select 1 from pg_constraint where conname='conversations_tenant_channel_fk') then
  alter table public.conversations add constraint conversations_tenant_channel_fk
   foreign key(tenant_channel_id,tenant_id) references public.tenant_channels(id,tenant_id) on delete set null;
 end if;
end $$;
create index if not exists conversations_channel_type_idx
 on public.conversations(tenant_id,channel_type,last_message_at desc);
create index if not exists messages_provider_chat_idx
 on public.messages(tenant_id,provider_chat_id,created_at desc);
create unique index if not exists messages_tenant_idempotency_uidx
 on public.messages(tenant_id,idempotency_key) where idempotency_key is not null;

alter table public.tenant_channels enable row level security;
alter table public.tenant_catalog_items enable row level security;
alter table public.tenant_training_docs enable row level security;
alter table public.tenant_custom_field_definitions enable row level security;

drop policy if exists tenant_channels_member_read on public.tenant_channels;
create policy tenant_channels_member_read on public.tenant_channels for select to authenticated
 using(private.is_tenant_member(tenant_id));
drop policy if exists tenant_channels_admin_write on public.tenant_channels;
create policy tenant_channels_admin_write on public.tenant_channels for all to authenticated
 using(private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]))
 with check(private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]));

drop policy if exists tenant_catalog_member_read on public.tenant_catalog_items;
create policy tenant_catalog_member_read on public.tenant_catalog_items for select to authenticated
 using(private.is_tenant_member(tenant_id));
drop policy if exists tenant_catalog_admin_write on public.tenant_catalog_items;
create policy tenant_catalog_admin_write on public.tenant_catalog_items for all to authenticated
 using(private.has_tenant_role(tenant_id,array['owner','admin','manager','sales']::text[]))
 with check(private.has_tenant_role(tenant_id,array['owner','admin','manager','sales']::text[]));

drop policy if exists tenant_training_member_read on public.tenant_training_docs;
create policy tenant_training_member_read on public.tenant_training_docs for select to authenticated
 using(private.is_tenant_member(tenant_id));
drop policy if exists tenant_training_admin_write on public.tenant_training_docs;
create policy tenant_training_admin_write on public.tenant_training_docs for all to authenticated
 using(private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]))
 with check(private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]));

drop policy if exists tenant_custom_fields_member_read on public.tenant_custom_field_definitions;
create policy tenant_custom_fields_member_read on public.tenant_custom_field_definitions for select to authenticated
 using(private.is_tenant_member(tenant_id));
drop policy if exists tenant_custom_fields_admin_write on public.tenant_custom_field_definitions;
create policy tenant_custom_fields_admin_write on public.tenant_custom_field_definitions for all to authenticated
 using(private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]))
 with check(private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]));

drop policy if exists catalog_items_member_all on public.catalog_items;
create policy catalog_items_member_all on public.catalog_items for all to authenticated
 using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));

drop trigger if exists set_updated_at on public.tenant_channels;
create trigger set_updated_at before update on public.tenant_channels for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.tenant_catalog_items;
create trigger set_updated_at before update on public.tenant_catalog_items for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.tenant_training_docs;
create trigger set_updated_at before update on public.tenant_training_docs for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.tenant_custom_field_definitions;
create trigger set_updated_at before update on public.tenant_custom_field_definitions for each row execute function public.set_updated_at();

create or replace function public.upsert_tenant_channel(
 p_tenant_id uuid,p_platform text,p_display_name text default '',p_phone_number_id text default null,
 p_bot_username text default null,p_access_token text default null,p_verify_token text default null,
 p_telegram_bot_token text default null,p_telegram_webhook_secret text default null
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_id uuid;
begin
 if auth.uid() is null or not private.has_tenant_role(p_tenant_id,array['owner','admin','manager']::text[]) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 if p_platform not in ('whatsapp','telegram') then raise exception 'invalid platform' using errcode='22023'; end if;
 if p_platform='whatsapp' and (nullif(btrim(p_phone_number_id),'') is null or nullif(p_access_token,'') is null or nullif(p_verify_token,'') is null) then
  raise exception 'WhatsApp phone number id, access token and verify token are required' using errcode='22023';
 end if;
 if p_platform='telegram' and nullif(p_telegram_bot_token,'') is null then
  raise exception 'Telegram bot token is required' using errcode='22023';
 end if;
 insert into public.tenant_channels(tenant_id,platform,display_name,phone_number_id,bot_username,connection_status)
 values(p_tenant_id,p_platform,coalesce(p_display_name,''),p_phone_number_id,p_bot_username,'pending')
 on conflict(tenant_id,platform) do update set
  display_name=excluded.display_name,phone_number_id=excluded.phone_number_id,
  bot_username=excluded.bot_username,connection_status='pending',is_active=true,updated_at=now()
 returning id into v_id;
 insert into private.tenant_channel_credentials(channel_id,tenant_id,access_token,verify_token,telegram_bot_token,telegram_webhook_secret)
 values(v_id,p_tenant_id,p_access_token,p_verify_token,p_telegram_bot_token,p_telegram_webhook_secret)
 on conflict(channel_id) do update set access_token=coalesce(excluded.access_token,private.tenant_channel_credentials.access_token),
 verify_token=coalesce(excluded.verify_token,private.tenant_channel_credentials.verify_token),
 telegram_bot_token=coalesce(excluded.telegram_bot_token,private.tenant_channel_credentials.telegram_bot_token),
 telegram_webhook_secret=coalesce(excluded.telegram_webhook_secret,private.tenant_channel_credentials.telegram_webhook_secret),updated_at=now();
 return v_id;
end $$;

create or replace function public.update_tenant_message_pricing(
 p_tenant_id uuid,p_platform text,p_meta_base_cost numeric,p_markup_amount numeric,p_markup_percentage numeric,p_telegram_cost numeric
) returns boolean language plpgsql security definer set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.has_tenant_role(p_tenant_id,array['owner','admin','manager']::text[]) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 update public.tenant_channels set meta_base_cost=greatest(0,p_meta_base_cost),
 per_message_markup_amount=greatest(0,p_markup_amount),markup_percentage=greatest(0,p_markup_percentage),
 telegram_message_cost=greatest(0,p_telegram_cost),updated_at=now()
 where tenant_id=p_tenant_id and platform=p_platform;
 if not found then raise exception 'channel not configured'; end if;
 return true;
end $$;

create or replace function public.search_tenant_knowledge(p_tenant_id uuid,p_query text,p_limit integer default 12)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare result jsonb;
begin
 if p_limit < 1 or p_limit > 30 then raise exception 'invalid limit'; end if;
 select jsonb_build_object(
  'catalog',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select id,title,category,description,item_type,sku,price,currency_code,availability,keywords,custom_attributes
   from public.tenant_catalog_items where tenant_id=p_tenant_id and is_active
    and (p_query is null or p_query='' or title ilike '%'||p_query||'%' or description ilike '%'||p_query||'%' or category ilike '%'||p_query||'%' or exists(select 1 from unnest(keywords) k where k ilike '%'||p_query||'%'))
   order by title limit p_limit) x),'[]'::jsonb),
  'legacy_catalog',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select id,name,description,item_type,unit,unit_price,currency_code,category,keywords,custom_attributes
   from public.catalog_items where tenant_id=p_tenant_id and is_available
    and (p_query is null or p_query='' or name ilike '%'||p_query||'%' or description ilike '%'||p_query||'%' or category ilike '%'||p_query||'%')
   order by name limit p_limit) x),'[]'::jsonb),
  'training_docs',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select id,title,document_type,content,metadata from public.tenant_training_docs
   where tenant_id=p_tenant_id and is_active and (p_query is null or p_query='' or title ilike '%'||p_query||'%' or content ilike '%'||p_query||'%')
   order by updated_at desc limit p_limit) x),'[]'::jsonb),
  'knowledge_base',coalesce((select jsonb_agg(jsonb_build_object('title',title,'content',content,'source_type',source_type)) from public.knowledge_base
   where tenant_id=p_tenant_id and is_active and (p_query is null or p_query='' or title ilike '%'||p_query||'%' or content ilike '%'||p_query||'%')),'[]'::jsonb),
  'field_definitions',coalesce((select jsonb_agg(jsonb_build_object('field_label',field_label,'field_key',field_key,'field_purpose',field_purpose,'field_type',field_type))
   from public.tenant_custom_field_definitions where tenant_id=p_tenant_id and is_active),'[]'::jsonb)
 ) into result;
 return result;
end $$;

create or replace function public.lookup_channel_for_webhook(p_platform text,p_lookup text)
returns table(channel_id uuid,tenant_id uuid,platform text,phone_number_id text,bot_username text,
 access_token text,verify_token text,telegram_bot_token text,telegram_webhook_secret text,
 meta_base_cost numeric,per_message_markup_amount numeric,markup_percentage numeric,telegram_message_cost numeric)
language sql security definer set search_path=pg_catalog,public,private as $$
 select c.id,c.tenant_id,c.platform,c.phone_number_id,c.bot_username,
  cr.access_token,cr.verify_token,cr.telegram_bot_token,cr.telegram_webhook_secret,
  c.meta_base_cost,c.per_message_markup_amount,c.markup_percentage,c.telegram_message_cost
 from public.tenant_channels c join private.tenant_channel_credentials cr on cr.channel_id=c.id and cr.tenant_id=c.tenant_id
 where c.platform=p_platform and c.is_active and
  ((p_platform='whatsapp' and c.phone_number_id=p_lookup) or
   (p_platform='telegram' and encode(digest(cr.telegram_bot_token,'sha256'),'hex')=p_lookup))
 limit 1
$$;

create or replace function public.record_message_cost(
 p_tenant_id uuid,p_conversation_id uuid,p_lead_id uuid,p_direction text,p_sender_type text,
 p_body text,p_platform text,p_category text,p_sender_mode text,p_provider_message_id text,
 p_provider_chat_id text,p_meta_base_cost numeric,p_markup_amount numeric,p_billed_cost numeric,
 p_currency_code char(3),p_payload jsonb default '{}'::jsonb,p_idempotency_key text default null
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 insert into public.messages(tenant_id,conversation_id,lead_id,direction,sender_type,body,channel_type,message_category,
 sender_mode,provider_message_id,provider_chat_id,meta_base_cost,markup_amount,billed_cost,currency_code,payload,idempotency_key,status)
 values(p_tenant_id,p_conversation_id,p_lead_id,p_direction,p_sender_type,p_body,p_platform,p_category,p_sender_mode,
 p_provider_message_id,p_provider_chat_id,coalesce(p_meta_base_cost,0),coalesce(p_markup_amount,0),coalesce(p_billed_cost,0),
 coalesce(p_currency_code,'USD'),coalesce(p_payload,'{}'::jsonb),p_idempotency_key,'sent')
 on conflict do nothing returning id into v_id;
 return v_id;
end $$;

revoke all on function public.lookup_channel_for_webhook(text,text) from public,anon,authenticated;
revoke all on function public.search_tenant_knowledge(uuid,text,integer) from public,anon,authenticated;
revoke all on function public.record_message_cost(uuid,uuid,uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,char,jsonb,text) from public,anon,authenticated;
grant execute on function public.lookup_channel_for_webhook(text,text) to service_role;
grant execute on function public.search_tenant_knowledge(uuid,text,integer) to service_role;
grant execute on function public.record_message_cost(uuid,uuid,uuid,text,text,text,text,text,text,text,text,numeric,numeric,numeric,char,jsonb,text) to service_role;
revoke all on function public.upsert_tenant_channel(uuid,text,text,text,text,text,text,text,text) from public,anon;
grant execute on function public.upsert_tenant_channel(uuid,text,text,text,text,text,text,text,text) to authenticated;
revoke all on function public.update_tenant_message_pricing(uuid,text,numeric,numeric,numeric,numeric) from public,anon;
grant execute on function public.update_tenant_message_pricing(uuid,text,numeric,numeric,numeric,numeric) to authenticated;

grant select,insert,update,delete on public.tenant_channels,public.tenant_catalog_items,public.tenant_training_docs,public.tenant_custom_field_definitions to authenticated,service_role;
grant select,insert,update,delete on public.catalog_items to authenticated,service_role;
