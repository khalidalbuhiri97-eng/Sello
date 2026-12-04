-- Secure platform-wide read model for the isolated Super Admin workspace.
-- No tenant data is exposed to regular authenticated users.
create or replace function public.admin_list_tenants()
returns table (
  id uuid,
  name text,
  slug text,
  currency_code text,
  is_active boolean,
  created_at timestamptz,
  member_count bigint,
  channel_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if auth.uid() is null or not private.is_platform_admin(auth.uid()) then
    raise exception 'platform admin required' using errcode = '42501';
  end if;

  return query
  select t.id, t.name, t.slug, t.currency_code, t.is_active, t.created_at,
    (select count(*) from public.tenant_members tm where tm.tenant_id = t.id),
    (select count(*) from public.tenant_channels tc where tc.tenant_id = t.id)
  from public.tenants t
  order by t.created_at desc;
end;
$$;

revoke all on function public.admin_list_tenants() from public, anon;
grant execute on function public.admin_list_tenants() to authenticated;

-- Preserve the explicitly designated Sello platform administrator account.
insert into private.platform_admins(user_id, notes)
select u.id, 'Sello platform administrator account'
from auth.users u
where lower(u.email) = lower('khalidalbuhiri08@gmail.com')
on conflict (user_id) do nothing;
