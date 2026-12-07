create or replace function public.upsert_tenant_telegram_channel(
 p_tenant_id uuid,p_display_name text,p_welcome_message text default null,p_avatar_url text default null
) returns uuid
language plpgsql security definer set search_path=pg_catalog,public as $function$
declare v_channel_id uuid; v_bot_username text; v_start_key text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.tenant_members tm where tm.tenant_id=p_tenant_id and tm.user_id=auth.uid() and tm.role in ('owner','admin','manager')) then
  raise exception 'Insufficient tenant role' using errcode='42501';
 end if;
 select bot_username into v_bot_username from private.central_telegram_bot_credentials where singleton=true;
 select id,telegram_start_key into v_channel_id,v_start_key from public.tenant_channels where tenant_id=p_tenant_id and platform='telegram' limit 1;
 v_start_key:=coalesce(v_start_key,lower(replace(gen_random_uuid()::text,'-','')));
 if v_channel_id is null then
  insert into public.tenant_channels(tenant_id,platform,display_name,connection_status,is_active,telegram_start_key,telegram_welcome_message,avatar_url,connection_mode,telegram_bot_id,telegram_bot_username,telegram_deep_link)
  values(p_tenant_id,'telegram',nullif(trim(p_display_name),''),'pending',true,v_start_key,nullif(trim(p_welcome_message),''),nullif(trim(p_avatar_url),''),'central',null,v_bot_username,case when v_bot_username is not null then 'https://t.me/'||v_bot_username||'?start='||v_start_key else null end)
  returning id into v_channel_id;
 else
  update public.tenant_channels set display_name=nullif(trim(p_display_name),''),telegram_welcome_message=nullif(trim(p_welcome_message),''),avatar_url=nullif(trim(p_avatar_url),''),
   is_active=true,connection_status=case when connection_status='connected' then 'connected' else 'pending' end,
   telegram_start_key=v_start_key,connection_mode='central',telegram_bot_id=null,telegram_bot_username=v_bot_username,
   telegram_deep_link=case when v_bot_username is not null then 'https://t.me/'||v_bot_username||'?start='||v_start_key else null end,updated_at=now()
  where id=v_channel_id and tenant_id=p_tenant_id;
 end if;
 return v_channel_id;
end;$function$;
