create or replace function public.admin_list_tenants()
returns table (
 id uuid,name text,slug text,currency_code text,is_active boolean,created_at timestamptz,
 member_count bigint,channel_count bigint
)
language plpgsql stable security definer
set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.has_platform_permission(auth.uid(),'view_companies') then
  raise exception 'company view permission required' using errcode='42501';
 end if;
 return query
 select t.id,t.name,t.slug,t.currency_code::text,t.is_active,t.created_at,
  (select count(*) from public.tenant_members tm where tm.tenant_id=t.id),
  (select count(*) from public.tenant_channels tc where tc.tenant_id=t.id)
 from public.tenants t order by t.created_at desc;
end;
$$;
revoke all on function public.admin_list_tenants() from public,anon;
grant execute on function public.admin_list_tenants() to authenticated;
