-- Sallou channel registry: inspect-first, additive-only, rerunnable.
-- Reuses existing private.tenant_channel_credentials and existing RPCs; never duplicates secrets.

-- INSPECTION: tables, columns, policies and RPCs.
select table_schema,table_name from information_schema.tables where table_schema in ('public','private') and table_name in ('tenants','tenant_members','tenant_channels','tenant_channel_credentials','tenant_catalog_items','tenant_training_docs','tenant_custom_field_definitions','conversations','messages') order by 1,2;
select table_schema,table_name,column_name,data_type from information_schema.columns where (table_schema='public' and table_name in ('tenant_channels','conversations','messages','tenant_catalog_items','tenant_training_docs','tenant_custom_field_definitions')) or (table_schema='private' and table_name in ('tenant_channel_credentials','platform_admins')) order by 1,2,ordinal_position;
select schemaname,tablename,policyname,roles,cmd from pg_policies where (schemaname='public' and tablename in ('tenant_channels','tenant_catalog_items','tenant_training_docs','tenant_custom_field_definitions')) or (schemaname='private' and tablename in ('tenant_channel_credentials','platform_admins')) order by 1,2,3;
select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) arguments from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('ensure_tenant_default_channels','resolve_tenant_by_channel_identifier','submit_channel_setup_for_approval','admin_approve_phone_and_send_otp','customer_complete_channel_verification','lookup_channel_for_webhook') order by 1,2;

-- Add only missing fields. Existing rows and credentials remain untouched.
alter table public.tenant_channels add column if not exists waba_id text;
alter table public.tenant_channels add column if not exists display_phone text;
alter table public.tenant_channels add column if not exists pending_phone text;
alter table public.tenant_channels add column if not exists avatar_url text;
alter table public.tenant_channels add column if not exists channel_bio text;
alter table public.tenant_channels add column if not exists telegram_bot_id text;
alter table public.tenant_channels add column if not exists telegram_bot_username text;
alter table public.tenant_channels add column if not exists email_address text;
alter table public.tenant_channels add column if not exists onboarding_status text not null default 'draft';
alter table public.tenant_channels add column if not exists otp_sent_at timestamptz;
alter table public.tenant_channels add column if not exists verified_at timestamptz;
alter table public.tenant_channels add column if not exists admin_notes text;
alter table public.tenant_channels add column if not exists meta_base_cost numeric(14,6) not null default 0;
alter table public.tenant_channels add column if not exists per_message_markup_amount numeric(14,6) not null default 0;
alter table public.tenant_channels add column if not exists markup_percentage numeric(8,4) not null default 0;
alter table public.tenant_channels add column if not exists telegram_message_cost numeric(14,6) not null default 0;
alter table public.tenant_channels add column if not exists email_message_cost numeric(14,6) not null default 0;

-- Unique partial routing indexes; duplicate preflight was clean at migration time.
create unique index if not exists tenant_channels_phone_number_id_uidx on public.tenant_channels(phone_number_id) where phone_number_id is not null and btrim(phone_number_id)<>'';
create unique index if not exists tenant_channels_telegram_bot_id_uidx on public.tenant_channels(telegram_bot_id) where telegram_bot_id is not null and btrim(telegram_bot_id)<>'';
create unique index if not exists tenant_channels_email_address_uidx on public.tenant_channels(lower(email_address)) where email_address is not null and btrim(email_address)<>'';
create unique index if not exists tenant_channels_tenant_platform_uidx on public.tenant_channels(tenant_id,platform);
create index if not exists tenant_channels_onboarding_status_idx on public.tenant_channels(onboarding_status,created_at desc);
create index if not exists conversations_tenant_channel_type_idx on public.conversations(tenant_id,channel_type,last_message_at desc);
create index if not exists messages_tenant_conversation_created_idx on public.messages(tenant_id,conversation_id,created_at);

-- Defense in depth; existing RLS policies are preserved.
alter table private.tenant_channel_credentials enable row level security;
alter table public.tenant_channels enable row level security;
alter table public.tenant_catalog_items enable row level security;
alter table public.tenant_training_docs enable row level security;
alter table public.tenant_custom_field_definitions enable row level security;

-- Post-migration verification.
select indexname,tablename from pg_indexes where schemaname='public' and tablename in ('tenant_channels','conversations','messages') and indexname like '%tenant_channels_%' or indexname in ('conversations_tenant_channel_type_idx','messages_tenant_conversation_created_idx') order by tablename,indexname;
select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) arguments from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('ensure_tenant_default_channels','resolve_tenant_by_channel_identifier','submit_channel_setup_for_approval','admin_approve_phone_and_send_otp','customer_complete_channel_verification','lookup_channel_for_webhook') order by 1,2;
