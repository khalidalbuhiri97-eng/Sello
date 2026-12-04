drop policy if exists tenant_member_all on public.catalog_items;
drop policy if exists catalog_items_member_all on public.catalog_items;
create policy catalog_items_member_read on public.catalog_items for select to authenticated using(private.is_tenant_member(tenant_id));
create policy catalog_items_sales_write on public.catalog_items for all to authenticated
using(private.has_tenant_role(tenant_id,array['owner','admin','manager','sales']::text[]))
with check(private.has_tenant_role(tenant_id,array['owner','admin','manager','sales']::text[]));