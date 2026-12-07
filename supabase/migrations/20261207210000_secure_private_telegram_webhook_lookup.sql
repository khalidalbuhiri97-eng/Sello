create or replace function public.lookup_private_telegram_credentials(p_webhook_secret text)
returns table(channel_id uuid,tenant_id uuid,telegram_bot_token text,telegram_webhook_secret text)
language sql
security definer
set search_path=pg_catalog,public,private
as $function$
 select c.channel_id,c.tenant_id,c.telegram_bot_token,c.telegram_webhook_secret
 from private.tenant_channel_credentials c
 join public.tenant_channels t on t.id=c.channel_id and t.tenant_id=c.tenant_id
 where c.telegram_webhook_secret=p_webhook_secret
   and c.telegram_bot_token is not null
   and t.platform='telegram' and t.connection_mode='private' and t.is_active=true
 limit 1
$function$;
revoke all on function public.lookup_private_telegram_credentials(text) from public,anon,authenticated;
grant execute on function public.lookup_private_telegram_credentials(text) to service_role;
