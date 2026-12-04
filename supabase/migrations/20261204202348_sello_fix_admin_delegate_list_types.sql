create or replace function public.admin_list_platform_delegates()
returns table(user_id uuid,email text,full_name text,permissions text[],is_active boolean,created_at timestamptz)
language plpgsql stable security definer
set search_path=pg_catalog,public,private,auth as $$
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then
  raise exception 'super administrator required' using errcode='42501';
 end if;
 return query
 select d.user_id,u.email::text,coalesce(u.raw_user_meta_data->>'full_name','')::text,d.permissions,d.is_active,d.created_at
 from private.platform_admin_delegates d join auth.users u on u.id=d.user_id
 order by d.created_at desc;
end;
$$;
revoke all on function public.admin_list_platform_delegates() from public,anon;
grant execute on function public.admin_list_platform_delegates() to authenticated;
