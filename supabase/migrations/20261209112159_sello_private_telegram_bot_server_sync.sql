create or replace function public.admin_get_tenant_telegram_credentials(p_tenant_id uuid)
returns table(telegram_bot_token text, telegram_webhook_secret text)
language sql
security definer
set search_path = pg_catalog, public, private
as $function$
  select credentials.telegram_bot_token, credentials.telegram_webhook_secret
  from private.tenant_channel_credentials as credentials
  join public.tenant_channels as channel
    on channel.id = credentials.channel_id
   and channel.tenant_id = credentials.tenant_id
  where channel.tenant_id = p_tenant_id
    and channel.platform = 'telegram'
    and channel.connection_mode = 'private'
    and channel.is_active = true
  order by credentials.updated_at desc
  limit 1;
$function$;

revoke all on function public.admin_get_tenant_telegram_credentials(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_tenant_telegram_credentials(uuid) to service_role;

comment on function public.admin_get_tenant_telegram_credentials(uuid)
is 'Service-role-only retrieval of a company-owned Telegram bot credential for server-side webhook resynchronization. Never expose the returned token to clients.';
