DROP POLICY IF EXISTS whatsapp_templates_tenant_access ON public.whatsapp_templates;
DROP POLICY IF EXISTS whatsapp_templates_member_read ON public.whatsapp_templates;
DROP POLICY IF EXISTS whatsapp_templates_admin_insert ON public.whatsapp_templates;
DROP POLICY IF EXISTS whatsapp_templates_admin_update ON public.whatsapp_templates;
DROP POLICY IF EXISTS whatsapp_templates_admin_delete ON public.whatsapp_templates;
CREATE POLICY whatsapp_templates_member_read ON public.whatsapp_templates FOR SELECT TO authenticated USING (private.is_tenant_member(tenant_id));
CREATE POLICY whatsapp_templates_admin_insert ON public.whatsapp_templates FOR INSERT TO authenticated WITH CHECK (private.has_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));
CREATE POLICY whatsapp_templates_admin_update ON public.whatsapp_templates FOR UPDATE TO authenticated USING (private.has_tenant_role(tenant_id, ARRAY['owner','admin']::text[])) WITH CHECK (private.has_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));
CREATE POLICY whatsapp_templates_admin_delete ON public.whatsapp_templates FOR DELETE TO authenticated USING (private.has_tenant_role(tenant_id, ARRAY['owner','admin']::text[]));