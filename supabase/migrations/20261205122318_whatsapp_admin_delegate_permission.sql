-- Allow delegated platform administrators with manage_channels permission
-- to approve WhatsApp phone onboarding. The Edge Function performs the
-- permission check before invoking this service-role-only RPC.
create or replace function public.admin_approve_phone_and_send_otp(
 p_channel_id uuid,p_phone_number_id text,p_waba_id text,p_admin_user_id uuid
) returns table(channel_id uuid,tenant_id uuid,phone_number_id text,pending_phone text,waba_id text)
language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
begin
 if p_admin_user_id is null or not public.admin_user_has_platform_permission(p_admin_user_id,'manage_channels') then
  raise exception 'platform channel-management permission required' using errcode='42501';
 end if;
 return query update public.tenant_channels c set
  phone_number_id=nullif(btrim(p_phone_number_id),''),
  waba_id=nullif(btrim(p_waba_id),''),
  onboarding_status='pending_admin_phone',
  connection_status='pending',
  is_active=false,
  admin_notes=coalesce(c.admin_notes,'')||case when c.admin_notes is null then '' else E'\n' end||'Admin approved phone setup request at '||now()::text,
  updated_at=now()
 where c.id=p_channel_id and c.platform='whatsapp' and c.pending_phone is not null
 returning c.id,c.tenant_id,c.phone_number_id,c.pending_phone,c.waba_id;
 if not found then raise exception 'WhatsApp channel or pending phone not found' using errcode='P0002'; end if;
end
$function$;
