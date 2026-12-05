ALTER TABLE public.whatsapp_templates DROP CONSTRAINT IF EXISTS whatsapp_templates_channel_tenant_fk;
ALTER TABLE public.whatsapp_templates ADD CONSTRAINT whatsapp_templates_channel_tenant_fk
 FOREIGN KEY (channel_id,tenant_id) REFERENCES public.tenant_channels(id,tenant_id) ON DELETE CASCADE;