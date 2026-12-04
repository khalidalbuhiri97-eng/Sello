-- Keep private credential tables private; Edge Functions access them through service-role-only RPCs.
create or replace function public.admin_user_has_platform_permission(p_user_id uuid,p_permission text)
returns boolean language sql stable security definer
set search_path=pg_catalog,private as $$
 select p_permission = any(array['view_companies','manage_channels','manage_integrations','manage_billing']::text[])
   and private.has_platform_permission(p_user_id,p_permission);
$$;
create or replace function public.admin_get_channel_credentials(p_channel_id uuid,p_tenant_id uuid)
returns jsonb language sql stable security definer
set search_path=pg_catalog,private as $$
 select to_jsonb(c) from private.tenant_channel_credentials c
 where c.channel_id=p_channel_id and c.tenant_id=p_tenant_id;
$$;
create or replace function public.admin_save_channel_credentials(
 p_channel_id uuid,p_tenant_id uuid,p_access_token text default null,p_verify_token text default null,
 p_smtp_or_api_key text default null,p_email_webhook_secret text default null
) returns void language plpgsql security definer
set search_path=pg_catalog,private as $$
begin
 insert into private.tenant_channel_credentials(channel_id,tenant_id,access_token,verify_token,smtp_or_api_key,email_webhook_secret,updated_at)
 values(p_channel_id,p_tenant_id,p_access_token,p_verify_token,p_smtp_or_api_key,p_email_webhook_secret,now())
 on conflict(channel_id) do update set
  access_token=coalesce(p_access_token,private.tenant_channel_credentials.access_token),
  verify_token=coalesce(p_verify_token,private.tenant_channel_credentials.verify_token),
  smtp_or_api_key=coalesce(p_smtp_or_api_key,private.tenant_channel_credentials.smtp_or_api_key),
  email_webhook_secret=coalesce(p_email_webhook_secret,private.tenant_channel_credentials.email_webhook_secret),
  updated_at=now()
 where private.tenant_channel_credentials.tenant_id=p_tenant_id;
end;
$$;
create or replace function public.admin_get_central_telegram_credentials()
returns jsonb language sql stable security definer
set search_path=pg_catalog,private as $$
 select to_jsonb(c) from private.central_telegram_bot_credentials c where c.singleton=true;
$$;
create or replace function public.admin_save_central_telegram_credentials(p_bot_token text,p_webhook_secret text,p_configured_by uuid)
returns void language plpgsql security definer
set search_path=pg_catalog,private as $$
begin
 insert into private.central_telegram_bot_credentials(singleton,bot_token,webhook_secret,configured_by,bot_id,bot_username,configured_at,updated_at)
 values(true,p_bot_token,p_webhook_secret,p_configured_by,null,null,now(),now())
 on conflict(singleton) do update set bot_token=excluded.bot_token,webhook_secret=excluded.webhook_secret,
  configured_by=excluded.configured_by,bot_id=null,bot_username=null,configured_at=now(),updated_at=now();
end;
$$;
create or replace function public.admin_update_central_telegram_identity(p_bot_id text,p_bot_username text)
returns void language sql security definer
set search_path=pg_catalog,private as $$
 update private.central_telegram_bot_credentials set bot_id=p_bot_id,bot_username=p_bot_username,updated_at=now()
 where singleton=true;
$$;
revoke all on function public.admin_user_has_platform_permission(uuid,text) from public,anon,authenticated;
revoke all on function public.admin_get_channel_credentials(uuid,uuid) from public,anon,authenticated;
revoke all on function public.admin_save_channel_credentials(uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.admin_get_central_telegram_credentials() from public,anon,authenticated;
revoke all on function public.admin_save_central_telegram_credentials(text,text,uuid) from public,anon,authenticated;
revoke all on function public.admin_update_central_telegram_identity(text,text) from public,anon,authenticated;
grant execute on function public.admin_user_has_platform_permission(uuid,text) to service_role;
grant execute on function public.admin_get_channel_credentials(uuid,uuid) to service_role;
grant execute on function public.admin_save_channel_credentials(uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.admin_get_central_telegram_credentials() to service_role;
grant execute on function public.admin_save_central_telegram_credentials(text,text,uuid) to service_role;
grant execute on function public.admin_update_central_telegram_identity(text,text) to service_role;
