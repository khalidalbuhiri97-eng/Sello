-- Keep a single PostgREST-visible onboarding signature and attach the free plan atomically.
drop function if exists public.create_tenant_and_owner(text,text,text);
create or replace function public.create_tenant_and_owner(p_name text,p_slug text,p_currency_code char(3) default 'USD')
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_tenant_id uuid;
begin
 if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
 if p_name is null or length(btrim(p_name)) not between 2 and 160 then raise exception 'tenant name must be 2..160 characters'; end if;
 if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'slug must be lowercase URL-safe text'; end if;
 insert into public.tenants(name,slug,currency_code) values(btrim(p_name),p_slug,upper(p_currency_code)) returning id into v_tenant_id;
 insert into public.tenant_members(tenant_id,user_id,role) values(v_tenant_id,auth.uid(),'owner');
 insert into public.tenant_subscriptions(tenant_id,plan_code,status) values(v_tenant_id,'free','active');
 return v_tenant_id;
end $$;
revoke all on function public.create_tenant_and_owner(text,text,char) from public,anon;
grant execute on function public.create_tenant_and_owner(text,text,char) to authenticated;
