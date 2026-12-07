alter table public.tenant_channels
 add column if not exists connection_mode text not null default 'central'
 check (connection_mode in ('central','private')),
 add column if not exists email_provider text not null default 'brevo'
 check (email_provider in ('brevo'));

create index if not exists tenant_channel_credentials_telegram_secret_idx
 on private.tenant_channel_credentials(telegram_webhook_secret)
 where telegram_webhook_secret is not null;

create or replace function public.admin_save_tenant_channel_credentials(
 p_channel_id uuid,
 p_tenant_id uuid,
 p_telegram_bot_token text default null,
 p_telegram_webhook_secret text default null,
 p_access_token text default null,
 p_verify_token text default null,
 p_smtp_or_api_key text default null,
 p_email_webhook_secret text default null
) returns void
language plpgsql security definer
set search_path=pg_catalog,private as $$
begin
 insert into private.tenant_channel_credentials(
  channel_id,tenant_id,telegram_bot_token,telegram_webhook_secret,
  access_token,verify_token,smtp_or_api_key,email_webhook_secret,updated_at
 ) values (
  p_channel_id,p_tenant_id,p_telegram_bot_token,p_telegram_webhook_secret,
  p_access_token,p_verify_token,p_smtp_or_api_key,p_email_webhook_secret,now()
 )
 on conflict(channel_id) do update set
  telegram_bot_token=coalesce(p_telegram_bot_token,private.tenant_channel_credentials.telegram_bot_token),
  telegram_webhook_secret=coalesce(p_telegram_webhook_secret,private.tenant_channel_credentials.telegram_webhook_secret),
  access_token=coalesce(p_access_token,private.tenant_channel_credentials.access_token),
  verify_token=coalesce(p_verify_token,private.tenant_channel_credentials.verify_token),
  smtp_or_api_key=coalesce(p_smtp_or_api_key,private.tenant_channel_credentials.smtp_or_api_key),
  email_webhook_secret=coalesce(p_email_webhook_secret,private.tenant_channel_credentials.email_webhook_secret),
  updated_at=now()
 where private.tenant_channel_credentials.tenant_id=p_tenant_id;
end;
$$;
revoke all on function public.admin_save_tenant_channel_credentials(uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.admin_save_tenant_channel_credentials(uuid,uuid,text,text,text,text,text,text) to service_role;

comment on column public.tenant_channels.connection_mode is 'central uses Sello shared channel; private uses company-owned provider credentials stored in private.tenant_channel_credentials.';
