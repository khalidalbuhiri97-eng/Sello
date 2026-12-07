-- Only company owners, admins and managers can view accounting integration configuration.
drop policy if exists tenant_integrations_member_read on public.tenant_integrations;
create policy tenant_integrations_manager_read
on public.tenant_integrations
for select
to authenticated
using (private.has_tenant_role(tenant_id, array['owner','admin','manager']::text[]));
