create or replace function public.admin_list_tenant_integrations()
returns table (
 integration_id uuid,
 tenant_id uuid,
 company_name text,
 provider_name text,
 base_url text,
 read_only boolean,
 status text,
 last_tested_at timestamptz,
 last_sync_at timestamptz,
 last_error text,
 created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
 if not coalesce(public.current_user_is_platform_admin(), false) then
   raise exception 'not_authorized';
 end if;
 return query
 select i.id,i.tenant_id,t.name,i.provider_name,i.base_url,i.read_only,i.status,
        i.last_tested_at,i.last_sync_at,i.last_error,i.created_at
 from public.tenant_integrations i
 join public.tenants t on t.id=i.tenant_id
 order by i.created_at desc;
end;
$$;
revoke all on function public.admin_list_tenant_integrations() from public, anon, authenticated;
grant execute on function public.admin_list_tenant_integrations() to authenticated, service_role;