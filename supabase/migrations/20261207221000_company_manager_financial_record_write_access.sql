drop policy if exists invoices_accounting_delete on public.invoices;
create policy invoices_company_manager_delete on public.invoices for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','manager']));
drop policy if exists invoices_accounting_insert on public.invoices;
create policy invoices_company_manager_insert on public.invoices for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin','manager']));
drop policy if exists invoices_accounting_update on public.invoices;
create policy invoices_company_manager_update on public.invoices for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id,array['owner','admin','manager']));

drop policy if exists invoice_items_accounting_delete on public.invoice_items;
create policy invoice_items_company_manager_delete on public.invoice_items for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','manager']));
drop policy if exists invoice_items_accounting_insert on public.invoice_items;
create policy invoice_items_company_manager_insert on public.invoice_items for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin','manager']));
drop policy if exists invoice_items_accounting_update on public.invoice_items;
create policy invoice_items_company_manager_update on public.invoice_items for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id,array['owner','admin','manager']));
drop policy if exists invoice_items_member_read on public.invoice_items;
create policy invoice_items_company_manager_read on public.invoice_items for select to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','manager']));

drop policy if exists tenant_member_all on public.quote_items;
create policy quote_items_company_manager_only on public.quote_items for all to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','manager']))
with check (private.has_tenant_role(tenant_id,array['owner','admin','manager']));
