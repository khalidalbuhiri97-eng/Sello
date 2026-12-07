create or replace function public.admin_update_integration_partner_status(p_partner_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if p_status not in ('prospect','contacted','negotiating','technical_review','development','testing','approved','paused','rejected') then raise exception 'invalid_partner_status'; end if;
 update public.integration_partners set partnership_status=p_status,updated_at=now() where id=p_partner_id;
 return found;
end; $$;
create or replace function public.admin_update_integration_system_status(p_system_id uuid,p_status text,p_api_received boolean default null)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if p_status not in ('discovery','waiting_partner','technical_review','development','testing','approved','paused') then raise exception 'invalid_system_status'; end if;
 update public.integration_provider_systems set integration_status=p_status,
 api_received=coalesce(p_api_received,api_received),updated_at=now() where id=p_system_id;
 return found;
end; $$;
revoke all on function public.admin_update_integration_partner_status(uuid,text) from public,anon,authenticated;
revoke all on function public.admin_update_integration_system_status(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_update_integration_partner_status(uuid,text) to authenticated,service_role;
grant execute on function public.admin_update_integration_system_status(uuid,text,boolean) to authenticated,service_role;