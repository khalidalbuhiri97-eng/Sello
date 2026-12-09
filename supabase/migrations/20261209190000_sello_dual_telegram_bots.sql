-- Preserve both the Sello central Telegram bot and each tenant-owned BotFather bot.
ALTER TABLE public.tenant_channels
  ADD COLUMN IF NOT EXISTS telegram_private_bot_id text,
  ADD COLUMN IF NOT EXISTS telegram_private_bot_username text,
  ADD COLUMN IF NOT EXISTS telegram_private_deep_link text,
  ADD COLUMN IF NOT EXISTS telegram_private_is_active boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.tenant_channels.telegram_private_bot_id IS 'BotFather-owned private Telegram bot identity; separate from the Sello central bot.';
COMMENT ON COLUMN public.tenant_channels.telegram_private_bot_username IS 'Username of the tenant-owned Telegram bot.';
COMMENT ON COLUMN public.tenant_channels.telegram_private_deep_link IS 'Direct link to the tenant-owned Telegram bot; independent of the central Sello deep link.';

-- Migrate previously exclusive private-bot configuration into the new independent fields.
UPDATE public.tenant_channels
SET telegram_private_bot_id = COALESCE(telegram_private_bot_id, telegram_bot_id),
    telegram_private_bot_username = COALESCE(telegram_private_bot_username, telegram_bot_username),
    telegram_private_deep_link = COALESCE(telegram_private_deep_link, telegram_deep_link,
      CASE WHEN telegram_bot_username IS NOT NULL THEN 'https://t.me/' || telegram_bot_username END),
    telegram_private_is_active = CASE WHEN connection_mode = 'private' THEN is_active ELSE telegram_private_is_active END,
    connection_mode = 'central',
    telegram_bot_id = NULL,
    telegram_bot_username = NULL,
    telegram_deep_link = NULL,
    is_active = true,
    updated_at = now()
WHERE platform = 'telegram' AND connection_mode = 'private';

CREATE OR REPLACE FUNCTION public.lookup_private_telegram_credentials(p_webhook_secret text)
RETURNS TABLE(channel_id uuid, tenant_id uuid, telegram_bot_token text, telegram_webhook_secret text)
LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,public,private
AS $function$
 SELECT c.channel_id,c.tenant_id,c.telegram_bot_token,c.telegram_webhook_secret
 FROM private.tenant_channel_credentials c
 JOIN public.tenant_channels t ON t.id=c.channel_id AND t.tenant_id=c.tenant_id
 WHERE c.telegram_webhook_secret=p_webhook_secret
   AND c.telegram_bot_token IS NOT NULL
   AND t.platform='telegram'
   AND t.telegram_private_is_active=true
   AND t.is_active=true
 LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.lookup_private_telegram_credentials(text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_private_telegram_credentials(text) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_get_tenant_telegram_credentials(p_tenant_id uuid)
RETURNS TABLE(telegram_bot_token text, telegram_webhook_secret text)
LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog,public,private
AS $function$
 SELECT credentials.telegram_bot_token,credentials.telegram_webhook_secret
 FROM private.tenant_channel_credentials credentials
 JOIN public.tenant_channels channel
   ON channel.id=credentials.channel_id AND channel.tenant_id=credentials.tenant_id
 WHERE channel.tenant_id=p_tenant_id
   AND channel.platform='telegram'
   AND channel.telegram_private_is_active=true
   AND channel.is_active=true
 ORDER BY credentials.updated_at DESC
 LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.admin_get_tenant_telegram_credentials(uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_tenant_telegram_credentials(uuid) TO service_role;
