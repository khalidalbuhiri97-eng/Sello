-- Delegated Sello platform administrators with explicit, database-enforced scopes.
create table if not exists private.platform_admin_delegates (
  user_id uuid primary key references auth.users(id) on delete cascade,
  permissions text[] not null default '{}',
  is_active boolean not null default true,
  granted_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_admin_delegate_permissions_check
    check (permissions <@ array['view_companies','manage_channels','manage_integrations','manage_billing']::text[])
);
revoke all on private.platform_admin_delegates from public, anon, authenticated;
create or replace function private.has_platform_permission(p_user_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = pg_catalog, private as $$
 select exists(select 1 from private.platform_admins a where a.user_id=p_user_id)
 or exists(select 1 from private.platform_admin_delegates d where d.user_id=p_user_id and d.is_active and p_permission=any(d.permissions));
$$;
create or replace function public.current_user_is_platform_delegate()
returns boolean language sql stable security definer set search_path=pg_catalog,private as $$
 select auth.uid() is not null and exists(select 1 from private.platform_admin_delegates d where d.user_id=auth.uid() and d.is_active);
$$;
create or replace function public.current_user_platform_permissions()
returns text[] language sql stable security definer set search_path=pg_catalog,private as $$
 select case when auth.uid() is null then '{}'::text[]
 when exists(select 1 from private.platform_admins a where a.user_id=auth.uid()) then array['view_companies','manage_channels','manage_integrations','manage_billing']::text[]
 else coalesce((select d.permissions from private.platform_admin_delegates d where d.user_id=auth.uid() and d.is_active),'{}'::text[]) end;
$$;
create or replace function public.admin_list_platform_delegates()
returns table(user_id uuid,email text,full_name text,permissions text[],is_active boolean,created_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,private,auth as $$
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then raise exception 'super administrator required' using errcode='42501'; end if;
 return query select d.user_id,u.email,coalesce(u.raw_user_meta_data->>'full_name',''),d.permissions,d.is_active,d.created_at
 from private.platform_admin_delegates d join auth.users u on u.id=d.user_id order by d.created_at desc;
end; $$;
create or replace function public.admin_upsert_platform_delegate(p_email text,p_permissions text[])
returns uuid language plpgsql security definer set search_path=pg_catalog,public,private,auth as $$
declare target_id uuid; clean_permissions text[];
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then raise exception 'super administrator required' using errcode='42501'; end if;
 clean_permissions:=coalesce(p_permissions,'{}'::text[]);
 if cardinality(clean_permissions)=0 or not (clean_permissions <@ array['view_companies','manage_channels','manage_integrations','manage_billing']::text[]) then raise exception 'Choose at least one valid permission.' using errcode='22023'; end if;
 select u.id into target_id from auth.users u where lower(u.email)=lower(trim(p_email)) limit 1;
 if target_id is null then raise exception 'No Sello account found for this email. Ask the user to register first.' using errcode='P0002'; end if;
 if private.is_platform_admin(target_id) then raise exception 'The primary administrator cannot be delegated.' using errcode='22023'; end if;
 insert into private.platform_admin_delegates(user_id,permissions,is_active,granted_by,updated_at) values(target_id,clean_permissions,true,auth.uid(),now())
 on conflict(user_id) do update set permissions=excluded.permissions,is_active=true,granted_by=auth.uid(),updated_at=now();
 return target_id;
end; $$;
create or replace function public.admin_remove_platform_delegate(p_user_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then raise exception 'super administrator required' using errcode='42501'; end if;
 delete from private.platform_admin_delegates where user_id=p_user_id;
end; $$;
create or replace function public.admin_list_tenants()
returns table(id uuid,name text,slug text,currency_code text,is_active boolean,created_at timestamptz,member_count bigint,channel_count bigint)
language plpgsql stable security definer set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.has_platform_permission(auth.uid(),'view_companies') then raise exception 'company view permission required' using errcode='42501'; end if;
 return query select t.id,t.name,t.slug,t.currency_code,t.is_active,t.created_at,
 (select count(*) from public.tenant_members tm where tm.tenant_id=t.id),
 (select count(*) from public.tenant_channels tc where tc.tenant_id=t.id)
 from public.tenants t order by t.created_at desc;
end; $$;
revoke all on function public.current_user_is_platform_delegate() from public,anon;
revoke all on function public.current_user_platform_permissions() from public,anon;
revoke all on function public.admin_list_platform_delegates() from public,anon;
revoke all on function public.admin_upsert_platform_delegate(text,text[]) from public,anon;
revoke all on function public.admin_remove_platform_delegate(uuid) from public,anon;
revoke all on function public.admin_list_tenants() from public,anon;
grant execute on function public.current_user_is_platform_delegate() to authenticated;
grant execute on function public.current_user_platform_permissions() to authenticated;
grant execute on function public.admin_list_platform_delegates() to authenticated;
grant execute on function public.admin_upsert_platform_delegate(text,text[]) to authenticated;
grant execute on function public.admin_remove_platform_delegate(uuid) to authenticated;
grant execute on function public.admin_list_tenants() to authenticated;
