-- Sallou channel onboarding, tenant routing and platform administration.
-- Additive/idempotent: extends the existing tenant_channels and private credentials tables.
create schema if not exists private;

alter table public.tenant_channels drop constraint if exists tenant_channels_platform_check;
alter table public.tenant_channels add constraint tenant_channels_platform_check
 check (platform in ('whatsapp','telegram','email'));

alter table public.tenant_channels
 add column if not exists waba_id text,
 add column if not exists display_phone text,
 add column if not exists pending_phone text,
 add column if not exists avatar_url text,
 add column if not exists channel_bio text,
 add column if not exists telegram_bot_id text,
 add column if not exists telegram_bot_username text,
 add column if not exists email_address text,
 add column if not exists onboarding_status text not null default 'draft',
 add column if not exists otp_sent_at timestamptz,
 add column if not exists verified_at timestamptz,
 add column if not exists admin_notes text,
 add column if not exists email_message_cost numeric(14,6) not null default 0;

alter table public.tenant_channels drop constraint if exists tenant_channels_onboarding_status_check;
alter table public.tenant_channels add constraint tenant_channels_onboarding_status_check
 check(onboarding_status in ('draft','pending_admin_phone','admin_approved_otp_sent','active','suspended'));

alter table private.tenant_channel_credentials
 add column if not exists smtp_or_api_key text,
 add column if not exists email_webhook_secret text,
 add column if not exists last_otp_code_hash text,
 add column if not exists otp_expires_at timestamptz;

create unique index if not exists tenant_channels_telegram_bot_id_uidx
 on public.tenant_channels(telegram_bot_id) where telegram_bot_id is not null and platform='telegram';
create unique index if not exists tenant_channels_email_address_uidx
 on public.tenant_channels(lower(email_address)) where email_address is not null and platform='email';
create unique index if not exists tenant_channels_phone_number_id_uidx
 on public.tenant_channels(phone_number_id) where phone_number_id is not null and platform='whatsapp';
create index if not exists tenant_channels_onboarding_idx
 on public.tenant_channels(onboarding_status,updated_at desc);

create table if not exists private.platform_admins(
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 notes text
);
alter table private.platform_admins enable row level security;
revoke all on private.platform_admins from public,anon,authenticated;
revoke all on private.tenant_channel_credentials from public,anon,authenticated;
revoke all on schema private from public,anon,authenticated;
grant usage on schema private to service_role;
grant all on private.platform_admins to service_role;

create or replace function private.is_platform_admin(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer
set search_path=pg_catalog,private as $$
 select p_user_id is not null and exists(select 1 from private.platform_admins a where a.user_id=p_user_id)
$$;
revoke all on function private.is_platform_admin(uuid) from public,anon,authenticated;
grant execute on function private.is_platform_admin(uuid) to service_role;

create or replace function public.current_user_is_platform_admin()
returns boolean language sql stable security definer
set search_path=pg_catalog,private as $$
 select private.is_platform_admin(auth.uid())
$$;
revoke all on function public.current_user_is_platform_admin() from public,anon;
grant execute on function public.current_user_is_platform_admin() to authenticated;

create or replace function public.ensure_tenant_default_channels(p_tenant_id uuid)
returns setof public.tenant_channels language plpgsql security definer
set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.is_tenant_member(p_tenant_id) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 insert into public.tenant_channels(tenant_id,platform,display_name,connection_status,is_active,onboarding_status)
 values
  (p_tenant_id,'whatsapp','WhatsApp','disconnected',false,'draft'),
  (p_tenant_id,'telegram','Telegram','disconnected',false,'draft'),
  (p_tenant_id,'email','البريد الإلكتروني','disconnected',false,'draft')
 on conflict(tenant_id,platform) do nothing;
 return query select c.* from public.tenant_channels c where c.tenant_id=p_tenant_id
 order by case c.platform when 'whatsapp' then 1 when 'telegram' then 2 else 3 end;
end $$;
revoke all on function public.ensure_tenant_default_channels(uuid) from public,anon;
grant execute on function public.ensure_tenant_default_channels(uuid) to authenticated;

create or replace function public.submit_channel_setup_for_approval(
 p_tenant_id uuid,p_platform text,p_pending_phone text default null,p_display_name text default null,
 p_avatar_url text default null,p_channel_bio text default null,p_email_address text default null
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public,private as $$
declare v_id uuid;
begin
 if auth.uid() is null or not private.has_tenant_role(p_tenant_id,array['owner','admin','manager']::text[]) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 if p_platform not in ('whatsapp','telegram','email') then raise exception 'invalid platform' using errcode='22023'; end if;
 if p_platform='whatsapp' and nullif(btrim(p_pending_phone),'') is null then
  raise exception 'pending_phone is required' using errcode='22023';
 end if;
 if p_platform='email' and nullif(btrim(p_email_address),'') is null then
  raise exception 'email_address is required' using errcode='22023';
 end if;
 insert into public.tenant_channels(tenant_id,platform,display_name,pending_phone,avatar_url,channel_bio,email_address,connection_status,is_active,onboarding_status)
 values(p_tenant_id,p_platform,coalesce(nullif(btrim(p_display_name),''),p_platform),nullif(btrim(p_pending_phone),''),nullif(btrim(p_avatar_url),''),nullif(btrim(p_channel_bio),''),nullif(lower(btrim(p_email_address)),''),'pending',false,case when p_platform='whatsapp' then 'pending_admin_phone' else 'draft' end)
 on conflict(tenant_id,platform) do update set
  display_name=coalesce(nullif(btrim(p_display_name),''),public.tenant_channels.display_name),
  pending_phone=coalesce(nullif(btrim(p_pending_phone),''),public.tenant_channels.pending_phone),
  avatar_url=coalesce(nullif(btrim(p_avatar_url),''),public.tenant_channels.avatar_url),
  channel_bio=coalesce(nullif(btrim(p_channel_bio),''),public.tenant_channels.channel_bio),
  email_address=coalesce(nullif(lower(btrim(p_email_address)),''),public.tenant_channels.email_address),
  onboarding_status=case when p_platform='whatsapp' then 'pending_admin_phone' else public.tenant_channels.onboarding_status end,
  connection_status='pending',is_active=false,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;
revoke all on function public.submit_channel_setup_for_approval(uuid,text,text,text,text,text,text) from public,anon;
grant execute on function public.submit_channel_setup_for_approval(uuid,text,text,text,text,text,text) to authenticated;

create or replace function public.admin_approve_phone_and_send_otp(
 p_channel_id uuid,p_phone_number_id text,p_waba_id text,p_admin_user_id uuid
) returns table(channel_id uuid,tenant_id uuid,phone_number_id text,pending_phone text,waba_id text)
language plpgsql security definer set search_path=pg_catalog,public,private as $$
begin
 if p_admin_user_id is null or not private.is_platform_admin(p_admin_user_id) then
  raise exception 'platform admin required' using errcode='42501';
 end if;
 return query update public.tenant_channels c set
  phone_number_id=nullif(btrim(p_phone_number_id),''),waba_id=nullif(btrim(p_waba_id),''),
  onboarding_status='pending_admin_phone',connection_status='pending',is_active=false,
  admin_notes=coalesce(c.admin_notes,'')||case when c.admin_notes is null then '' else E'\n' end||'Admin approved phone setup request at '||now()::text,
  updated_at=now()
 where c.id=p_channel_id and c.platform='whatsapp' and c.pending_phone is not null
 returning c.id,c.tenant_id,c.phone_number_id,c.pending_phone,c.waba_id;
 if not found then raise exception 'WhatsApp channel or pending phone not found' using errcode='P0002'; end if;
end $$;
revoke all on function public.admin_approve_phone_and_send_otp(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.admin_approve_phone_and_send_otp(uuid,text,text,uuid) to service_role;

create or replace function public.customer_complete_channel_verification(p_channel_id uuid,p_verified boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,private as $$
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'') <> 'service_role' then
  raise exception 'service role required' using errcode='42501';
 end if;
 if not p_verified then raise exception 'Meta verification was not successful' using errcode='22023'; end if;
 update public.tenant_channels set onboarding_status='active',connection_status='connected',
  is_active=true,display_phone=pending_phone,verified_at=now(),otp_sent_at=coalesce(otp_sent_at,now()),updated_at=now()
 where id=p_channel_id and platform='whatsapp' and onboarding_status='admin_approved_otp_sent';
 if not found then raise exception 'channel is not awaiting customer verification' using errcode='P0002'; end if;
 update private.tenant_channel_credentials set last_otp_code_hash=null,otp_expires_at=null,updated_at=now()
 where channel_id=p_channel_id;
 return true;
end $$;
revoke all on function public.customer_complete_channel_verification(uuid,boolean) from public,anon,authenticated;
grant execute on function public.customer_complete_channel_verification(uuid,boolean) to service_role;

create or replace function public.resolve_tenant_by_channel_identifier(p_platform text,p_identifier text)
returns table(tenant_id uuid,channel_id uuid,platform text,display_name text,onboarding_status text)
language sql stable security definer set search_path=pg_catalog,public as $$
 select c.tenant_id,c.id,c.platform,c.display_name,c.onboarding_status
 from public.tenant_channels c
 where c.platform=p_platform and c.is_active and c.onboarding_status='active'
 and ((p_platform='whatsapp' and c.phone_number_id=p_identifier)
   or (p_platform='telegram' and (c.telegram_bot_id=p_identifier or c.id::text=p_identifier))
   or (p_platform='email' and lower(c.email_address)=lower(p_identifier)))
 limit 1
$$;
revoke all on function public.resolve_tenant_by_channel_identifier(text,text) from public,anon,authenticated;
grant execute on function public.resolve_tenant_by_channel_identifier(text,text) to service_role;

drop function if exists public.lookup_channel_for_webhook(text,text);
create function public.lookup_channel_for_webhook(p_platform text,p_lookup text)
returns table(channel_id uuid,tenant_id uuid,platform text,phone_number_id text,bot_username text,
 access_token text,verify_token text,telegram_bot_token text,telegram_webhook_secret text,
 meta_base_cost numeric,per_message_markup_amount numeric,markup_percentage numeric,telegram_message_cost numeric,
 telegram_bot_id text,email_address text,smtp_or_api_key text,email_webhook_secret text,waba_id text,email_message_cost numeric)
language sql security definer set search_path=pg_catalog,public,private as $$
 select c.id,c.tenant_id,c.platform,c.phone_number_id,coalesce(c.telegram_bot_username,c.bot_username),
  cr.access_token,cr.verify_token,cr.telegram_bot_token,cr.telegram_webhook_secret,
  c.meta_base_cost,c.per_message_markup_amount,c.markup_percentage,c.telegram_message_cost,
  c.telegram_bot_id,c.email_address,cr.smtp_or_api_key,cr.email_webhook_secret,c.waba_id,c.email_message_cost
 from public.tenant_channels c
 join private.tenant_channel_credentials cr on cr.channel_id=c.id and cr.tenant_id=c.tenant_id
 where c.platform=p_platform and c.is_active and c.onboarding_status in ('active','draft','admin_approved_otp_sent')
 and ((p_platform='whatsapp' and c.phone_number_id=p_lookup)
   or (p_platform='telegram' and (c.id::text=p_lookup or c.telegram_bot_id=p_lookup))
   or (p_platform='email' and lower(c.email_address)=lower(p_lookup)))
 limit 1
$$;
revoke all on function public.lookup_channel_for_webhook(text,text) from public,anon,authenticated;
grant execute on function public.lookup_channel_for_webhook(text,text) to service_role;

-- Secrets are never readable by authenticated tenant members.
alter table public.tenant_channels enable row level security;
alter table private.tenant_channel_credentials enable row level security;
