drop policy if exists tenant_member_all on public.leads;
create policy leads_company_manager_only on public.leads
for all to authenticated
using (private.has_tenant_role(tenant_id, array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id, array['owner','admin','manager']));

drop policy if exists tenant_member_all on public.conversations;
create policy conversations_company_manager_only on public.conversations
for all to authenticated
using (private.has_tenant_role(tenant_id, array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id, array['owner','admin','manager']));

drop policy if exists tenant_member_all on public.messages;
create policy messages_company_manager_only on public.messages
for all to authenticated
using (private.has_tenant_role(tenant_id, array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id, array['owner','admin','manager']));

drop policy if exists invoices_member_read on public.invoices;
create policy invoices_company_manager_read on public.invoices
for select to authenticated
using (private.has_tenant_role(tenant_id, array['owner','admin','manager']));

drop policy if exists tenant_member_all on public.quotes;
create policy quotes_company_manager_only on public.quotes
for all to authenticated
using (private.has_tenant_role(tenant_id, array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id, array['owner','admin','manager']));
