BEGIN;
ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'meta',
  ADD COLUMN IF NOT EXISTS app_name text,
  ADD COLUMN IF NOT EXISTS source_phone text,
  ADD COLUMN IF NOT EXISTS gupshup_app_id text,
  ADD COLUMN IF NOT EXISTS provider_account_id text,
  ADD COLUMN IF NOT EXISTS provider_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.whatsapp_channels ALTER COLUMN whatsapp_phone_id DROP NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.whatsapp_channels'::regclass AND conname='whatsapp_channels_provider_check') THEN
  ALTER TABLE public.whatsapp_channels ADD CONSTRAINT whatsapp_channels_provider_check CHECK (provider IN ('meta','gupshup'));
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_whatsapp_channels_provider_tenant ON public.whatsapp_channels(tenant_id,provider);
CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_channels_gupshup_app ON public.whatsapp_channels(tenant_id,app_name) WHERE provider='gupshup' AND app_name IS NOT NULL;
ALTER TABLE private.whatsapp_credentials
 ADD COLUMN IF NOT EXISTS gupshup_api_key text,
 ADD COLUMN IF NOT EXISTS gupshup_cat_token text,
 ADD COLUMN IF NOT EXISTS gupshup_app_name text,
 ADD COLUMN IF NOT EXISTS gupshup_app_id text,
 ADD COLUMN IF NOT EXISTS gupshup_webhook_secret text;
ALTER TABLE private.whatsapp_credentials ALTER COLUMN whatsapp_access_token DROP NOT NULL;
COMMENT ON COLUMN private.whatsapp_credentials.gupshup_api_key IS 'Secret Gupshup API key; server-side only.';
COMMENT ON COLUMN private.whatsapp_credentials.gupshup_cat_token IS 'Optional Gupshup CAT token for APIs explicitly requiring it.';
COMMENT ON COLUMN private.whatsapp_credentials.gupshup_webhook_secret IS 'Optional secret used to authenticate Gupshup webhook requests.';
ALTER TABLE public.tenant_channels
 ADD COLUMN IF NOT EXISTS whatsapp_provider text,
 ADD COLUMN IF NOT EXISTS app_name text,
 ADD COLUMN IF NOT EXISTS source_phone text,
 ADD COLUMN IF NOT EXISTS gupshup_app_id text,
 ADD COLUMN IF NOT EXISTS provider_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.tenant_channels'::regclass AND conname='tenant_channels_whatsapp_provider_check') THEN
  ALTER TABLE public.tenant_channels ADD CONSTRAINT tenant_channels_whatsapp_provider_check CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN ('meta','gupshup'));
 END IF;
END $$;
ALTER TABLE public.messages
 ADD COLUMN IF NOT EXISTS provider text,
 ADD COLUMN IF NOT EXISTS gupshup_message_uuid uuid,
 ADD COLUMN IF NOT EXISTS provider_status text,
 ADD COLUMN IF NOT EXISTS provider_error jsonb;
CREATE INDEX IF NOT EXISTS idx_messages_gupshup_uuid ON public.messages(tenant_id,gupshup_message_uuid) WHERE gupshup_message_uuid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_provider ON public.messages(tenant_id,provider) WHERE provider IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.whatsapp_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
 channel_id uuid NOT NULL,
 provider text NOT NULL DEFAULT 'gupshup',
 provider_template_id text NOT NULL,
 template_name text NOT NULL,
 language_code text NOT NULL DEFAULT 'en',
 category text,
 status text NOT NULL DEFAULT 'pending',
 components jsonb NOT NULL DEFAULT '[]'::jsonb,
 parameter_schema jsonb NOT NULL DEFAULT '[]'::jsonb,
 rejection_reason text,
 provider_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT whatsapp_templates_provider_check CHECK (provider IN ('meta','gupshup')),
 CONSTRAINT whatsapp_templates_status_check CHECK (status IN ('pending','approved','rejected','paused','disabled')),
 CONSTRAINT whatsapp_templates_channel_tenant_fk FOREIGN KEY (channel_id,tenant_id) REFERENCES public.tenant_channels(id,tenant_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_templates_provider_unique ON public.whatsapp_templates(channel_id,provider,provider_template_id,language_code);
CREATE INDEX IF NOT EXISTS idx_whatsapp_templates_tenant ON public.whatsapp_templates(tenant_id,channel_id);
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS whatsapp_templates_tenant_access ON public.whatsapp_templates;
CREATE POLICY whatsapp_templates_tenant_access ON public.whatsapp_templates FOR ALL TO authenticated
 USING (private.is_tenant_member(tenant_id)) WITH CHECK (private.is_tenant_member(tenant_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.whatsapp_templates TO authenticated;
GRANT ALL ON public.whatsapp_templates TO service_role;
COMMIT;