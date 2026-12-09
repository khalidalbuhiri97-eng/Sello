-- Super-admin company editing and secure per-tenant Telegram bot credentials.
create or replace function public.admin_get_tenant_admin_details(p_tenant_id uuid)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,private as $$
declare result jsonb;
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then raise exception 'super administrator required' using errcode='42501'; end if;
 select to_jsonb(t) into result from public.tenants t where t.id=p_tenant_id;
 if result is null then raise exception 'company not found' using errcode='P0002'; end if;
 return result;
end; $$;

create or replace function public.admin_update_tenant(p_tenant_id uuid,p_patch jsonb)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then raise exception 'super administrator required' using errcode='42501'; end if;
 if p_patch is null or jsonb_typeof(p_patch)<>'object' or p_patch='{}'::jsonb then raise exception 'valid company changes are required' using errcode='22023'; end if;
 if (p_patch-array['name','slug','currency_code','is_active','industry','max_discount_percent','reply_style','custom_reply_instructions','owner_phone','welcome_message','assistant_name','brand_primary_color','brand_background_color','logo_url','brand_logo_url','bot_display_name','bot_agent_name','bot_role','brand_voice'])<>'{}'::jsonb then raise exception 'unsupported company field' using errcode='22023'; end if;
 update public.tenants set
  name=case when p_patch?'name' then p_patch->>'name' else name end,
  slug=case when p_patch?'slug' then lower(p_patch->>'slug') else slug end,
  currency_code=case when p_patch?'currency_code' then upper(p_patch->>'currency_code') else currency_code end,
  is_active=case when p_patch?'is_active' then (p_patch->>'is_active')::boolean else is_active end,
  industry=case when p_patch?'industry' then p_patch->>'industry' else industry end,
  max_discount_percent=case when p_patch?'max_discount_percent' then (p_patch->>'max_discount_percent')::numeric else max_discount_percent end,
  reply_style=case when p_patch?'reply_style' then p_patch->>'reply_style' else reply_style end,
  custom_reply_instructions=case when p_patch?'custom_reply_instructions' then nullif(p_patch->>'custom_reply_instructions','') else custom_reply_instructions end,
  owner_phone=case when p_patch?'owner_phone' then nullif(p_patch->>'owner_phone','') else owner_phone end,
  welcome_message=case when p_patch?'welcome_message' then nullif(p_patch->>'welcome_message','') else welcome_message end,
  assistant_name=case when p_patch?'assistant_name' then nullif(p_patch->>'assistant_name','') else assistant_name end,
  brand_primary_color=case when p_patch?'brand_primary_color' then p_patch->>'brand_primary_color' else brand_primary_color end,
  brand_background_color=case when p_patch?'brand_background_color' then p_patch->>'brand_background_color' else brand_background_color end,
  logo_url=case when p_patch?'logo_url' then nullif(p_patch->>'logo_url','') else logo_url end,
  brand_logo_url=case when p_patch?'brand_logo_url' then nullif(p_patch->>'brand_logo_url','') else brand_logo_url end,
  bot_display_name=case when p_patch?'bot_display_name' then nullif(p_patch->>'bot_display_name','') else bot_display_name end,
  bot_agent_name=case when p_patch?'bot_agent_name' then nullif(p_patch->>'bot_agent_name','') else bot_agent_name end,
  bot_role=case when p_patch?'bot_role' then nullif(p_patch->>'bot_role','') else bot_role end,
  brand_voice=case when p_patch?'brand_voice' then nullif(p_patch->>'brand_voice','') else brand_voice end,
  updated_at=now()
 where id=p_tenant_id;
 if not found then raise exception 'company not found' using errcode='P0002'; end if;
end; $$;

create or replace function public.admin_save_private_telegram_credentials(p_channel_id uuid,p_tenant_id uuid,p_bot_token text,p_webhook_secret text,p_admin_user_id uuid)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private as $$
begin
 if p_admin_user_id is null or not private.has_platform_permission(p_admin_user_id,'manage_integrations') then raise exception 'platform integration permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.tenant_channels c where c.id=p_channel_id and c.tenant_id=p_tenant_id and c.platform='telegram') then raise exception 'Telegram channel not found for this company' using errcode='P0002'; end if;
 insert into private.tenant_channel_credentials(channel_id,tenant_id,telegram_bot_token,telegram_webhook_secret,updated_at)
 values(p_channel_id,p_tenant_id,p_bot_token,p_webhook_secret,now())
 on conflict(channel_id) do update set telegram_bot_token=excluded.telegram_bot_token,telegram_webhook_secret=excluded.telegram_webhook_secret,updated_at=now()
 where private.tenant_channel_credentials.tenant_id=excluded.tenant_id;
end; $$;

create or replace function public.admin_get_private_telegram_credentials(p_channel_id uuid,p_tenant_id uuid,p_admin_user_id uuid)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,private as $$
declare result jsonb;
begin
 if p_admin_user_id is null or not private.has_platform_permission(p_admin_user_id,'manage_integrations') then raise exception 'platform integration permission required' using errcode='42501'; end if;
 select jsonb_build_object('bot_token',c.telegram_bot_token,'webhook_secret',c.telegram_webhook_secret) into result
 from private.tenant_channel_credentials c join public.tenant_channels ch on ch.id=c.channel_id and ch.tenant_id=c.tenant_id
 where c.channel_id=p_channel_id and c.tenant_id=p_tenant_id and ch.platform='telegram';
 return result;
end; $$;

revoke all on function public.admin_get_tenant_admin_details(uuid) from public,anon;
revoke all on function public.admin_update_tenant(uuid,jsonb) from public,anon;
revoke all on function public.admin_save_private_telegram_credentials(uuid,uuid,text,text,uuid) from public,anon,authenticated;
revoke all on function public.admin_get_private_telegram_credentials(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_get_tenant_admin_details(uuid) to authenticated;
grant execute on function public.admin_update_tenant(uuid,jsonb) to authenticated;
grant execute on function public.admin_save_private_telegram_credentials(uuid,uuid,text,text,uuid) to service_role;
grant execute on function public.admin_get_private_telegram_credentials(uuid,uuid,uuid) to service_role;
