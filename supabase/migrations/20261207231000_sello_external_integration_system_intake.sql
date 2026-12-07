create or replace function public.admin_create_integration_system(p_partner_id uuid,p_system_name text,p_category text default 'accounting',p_api_base_url text default null,p_api_version text default null,p_documentation_url text default null,p_auth_type text default 'not_provided',p_capabilities text[] default '{}',p_sandbox_available boolean default false,p_webhook_supported boolean default false)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if nullif(trim(p_system_name),'') is null then raise exception 'system_name_required'; end if;
 if not exists(select 1 from public.integration_partners where id=p_partner_id) then raise exception 'partner_not_found'; end if;
 insert into public.integration_provider_systems(partner_id,system_name,category,api_base_url,api_version,documentation_url,auth_type,capabilities,sandbox_available,webhook_supported)
 values(p_partner_id,trim(p_system_name),p_category,nullif(trim(p_api_base_url),''),nullif(trim(p_api_version),''),nullif(trim(p_documentation_url),''),p_auth_type,coalesce(p_capabilities,'{}'),p_sandbox_available,p_webhook_supported) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.admin_create_integration_system(uuid,text,text,text,text,text,text,text[],boolean,boolean) from public,anon,authenticated;
grant execute on function public.admin_create_integration_system(uuid,text,text,text,text,text,text,text[],boolean,boolean) to authenticated,service_role;