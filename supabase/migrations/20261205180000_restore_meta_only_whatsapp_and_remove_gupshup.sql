-- Restore WhatsApp to Meta Cloud API only.
-- Historical Gupshup migrations remain in history; this migration removes their schema additions.
drop function if exists public.lookup_gupshup_channel_for_webhook(text,text);
drop table if exists public.whatsapp_templates cascade;

alter table private.tenant_channel_credentials
  drop column if exists gupshup_api_key,
  drop column if exists gupshup_cat_token,
  drop column if exists gupshup_app_name,
  drop column if exists gupshup_app_id,
  drop column if exists gupshup_webhook_secret;

alter table private.whatsapp_credentials
  drop column if exists gupshup_api_key,
  drop column if exists gupshup_cat_token,
  drop column if exists gupshup_app_name,
  drop column if exists gupshup_app_id,
  drop column if exists gupshup_webhook_secret;

alter table public.tenant_channels
  drop column if exists whatsapp_provider,
  drop column if exists app_name,
  drop column if exists source_phone,
  drop column if exists gupshup_app_id,
  drop column if exists provider_metadata;

alter table public.whatsapp_channels
  drop column if exists provider,
  drop column if exists app_name,
  drop column if exists source_phone,
  drop column if exists gupshup_app_id,
  drop column if exists provider_account_id,
  drop column if exists provider_metadata;
alter table public.whatsapp_channels alter column whatsapp_phone_id set not null;

alter table public.messages
  drop column if exists provider,
  drop column if exists provider_status,
  drop column if exists gupshup_message_uuid;

create or replace function public.lookup_channel_for_webhook(p_platform text, p_lookup text)
returns table(
  channel_id uuid, tenant_id uuid, platform text, phone_number_id text,
  bot_username text, access_token text, verify_token text,
  telegram_bot_token text, telegram_webhook_secret text,
  meta_base_cost numeric, per_message_markup_amount numeric,
  markup_percentage numeric, telegram_message_cost numeric,
  telegram_bot_id text, email_address text, smtp_or_api_key text,
  email_webhook_secret text, waba_id text, email_message_cost numeric
)
language sql
security definer
set search_path = pg_catalog, public, private
as $function$
 select c.id,c.tenant_id,c.platform,c.phone_number_id,
  coalesce(c.telegram_bot_username,c.bot_username),
  cr.access_token,cr.verify_token,cr.telegram_bot_token,cr.telegram_webhook_secret,
  c.meta_base_cost,c.per_message_markup_amount,c.markup_percentage,c.telegram_message_cost,
  c.telegram_bot_id,c.email_address,cr.smtp_or_api_key,cr.email_webhook_secret,c.waba_id,c.email_message_cost
 from public.tenant_channels c
 join private.tenant_channel_credentials cr on cr.channel_id=c.id and cr.tenant_id=c.tenant_id
 where c.platform=p_platform and (
  (p_platform='whatsapp' and c.onboarding_status in ('pending_admin_phone','admin_approved_otp_sent','active','draft') and c.phone_number_id=p_lookup)
  or (p_platform='telegram' and c.is_active and (c.id::text=p_lookup or c.telegram_bot_id=p_lookup))
  or (p_platform='email' and c.is_active and lower(c.email_address)=lower(p_lookup))
 )
 limit 1
$function$;
revoke all on function public.lookup_channel_for_webhook(text,text) from public, anon, authenticated;
grant execute on function public.lookup_channel_for_webhook(text,text) to service_role;
