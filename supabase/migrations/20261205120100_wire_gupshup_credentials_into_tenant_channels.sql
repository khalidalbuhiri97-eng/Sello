BEGIN;
ALTER TABLE private.tenant_channel_credentials
 ADD COLUMN IF NOT EXISTS gupshup_api_key text,
 ADD COLUMN IF NOT EXISTS gupshup_cat_token text,
 ADD COLUMN IF NOT EXISTS gupshup_app_name text,
 ADD COLUMN IF NOT EXISTS gupshup_app_id text,
 ADD COLUMN IF NOT EXISTS gupshup_webhook_secret text;
UPDATE public.tenant_channels SET whatsapp_provider=COALESCE(whatsapp_provider,'meta') WHERE platform='whatsapp';
COMMENT ON COLUMN private.tenant_channel_credentials.gupshup_api_key IS 'Gupshup API key; server-side access only.';
COMMENT ON COLUMN private.tenant_channel_credentials.gupshup_cat_token IS 'Optional Gupshup CAT token for APIs explicitly requiring it.';
COMMENT ON COLUMN private.tenant_channel_credentials.gupshup_webhook_secret IS 'Shared secret configured in Gupshup callback URL/header for webhook authentication.';
CREATE OR REPLACE FUNCTION public.lookup_gupshup_channel_for_webhook(p_app_name text,p_source_phone text DEFAULT NULL)
RETURNS TABLE(channel_id uuid,tenant_id uuid,platform text,phone_number_id text,bot_username text,display_name text,onboarding_status text,is_active boolean,email_address text,smtp_or_api_key text,email_webhook_secret text,meta_base_cost numeric,per_message_markup_amount numeric,markup_percentage numeric,telegram_message_cost numeric,email_message_cost numeric,waba_id text,app_name text,source_phone text,gupshup_app_id text,gupshup_api_key text,gupshup_cat_token text,gupshup_webhook_secret text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','public','private'
AS $function$
 SELECT c.id,c.tenant_id,c.platform,c.phone_number_id,COALESCE(c.telegram_bot_username,c.bot_username),c.display_name,c.onboarding_status,c.is_active,c.email_address,cr.smtp_or_api_key,cr.email_webhook_secret,c.meta_base_cost,c.per_message_markup_amount,c.markup_percentage,c.telegram_message_cost,c.email_message_cost,c.waba_id,COALESCE(cr.gupshup_app_name,c.app_name),c.source_phone,c.gupshup_app_id,cr.gupshup_api_key,cr.gupshup_cat_token,cr.gupshup_webhook_secret
 FROM public.tenant_channels c JOIN private.tenant_channel_credentials cr ON cr.channel_id=c.id AND cr.tenant_id=c.tenant_id
 WHERE c.platform='whatsapp' AND c.whatsapp_provider='gupshup' AND c.is_active
 AND COALESCE(cr.gupshup_app_name,c.app_name)=p_app_name
 AND (p_source_phone IS NULL OR regexp_replace(COALESCE(c.source_phone,''),'[^0-9]','','g')=regexp_replace(p_source_phone,'[^0-9]','','g'))
 ORDER BY c.updated_at DESC LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.lookup_gupshup_channel_for_webhook(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_gupshup_channel_for_webhook(text,text) TO service_role;
COMMIT;