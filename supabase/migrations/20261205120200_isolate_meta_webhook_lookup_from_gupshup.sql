CREATE OR REPLACE FUNCTION public.lookup_channel_for_webhook(p_platform text,p_lookup text)
RETURNS TABLE(channel_id uuid,tenant_id uuid,platform text,phone_number_id text,bot_username text,access_token text,verify_token text,telegram_bot_token text,telegram_webhook_secret text,meta_base_cost numeric,per_message_markup_amount numeric,markup_percentage numeric,telegram_message_cost numeric,telegram_bot_id text,email_address text,smtp_or_api_key text,email_webhook_secret text,waba_id text,email_message_cost numeric)
LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','public','private'
AS $function$
 SELECT c.id,c.tenant_id,c.platform,c.phone_number_id,COALESCE(c.telegram_bot_username,c.bot_username),cr.access_token,cr.verify_token,cr.telegram_bot_token,cr.telegram_webhook_secret,c.meta_base_cost,c.per_message_markup_amount,c.markup_percentage,c.telegram_message_cost,c.telegram_bot_id,c.email_address,cr.smtp_or_api_key,cr.email_webhook_secret,c.waba_id,c.email_message_cost
 FROM public.tenant_channels c JOIN private.tenant_channel_credentials cr ON cr.channel_id=c.id AND cr.tenant_id=c.tenant_id
 WHERE c.platform=p_platform AND (
  (p_platform='whatsapp' AND COALESCE(c.whatsapp_provider,'meta')='meta' AND c.onboarding_status IN ('pending_admin_phone','admin_approved_otp_sent','active','draft') AND c.phone_number_id=p_lookup)
  OR (p_platform='telegram' AND c.is_active AND (c.id::text=p_lookup OR c.telegram_bot_id=p_lookup))
  OR (p_platform='email' AND c.is_active AND lower(c.email_address)=lower(p_lookup))
 ) LIMIT 1
$function$;