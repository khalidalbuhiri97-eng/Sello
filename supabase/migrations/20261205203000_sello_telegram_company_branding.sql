-- Sello: company-specific Telegram visual identity and welcome settings.
alter table public.tenant_channels
  alter column telegram_start_key drop default;

drop function if exists public.upsert_tenant_telegram_channel(uuid,text,text);

create function public.upsert_tenant_telegram_channel(
  p_tenant_id uuid,
  p_display_name text,
  p_welcome_message text default null,
  p_avatar_url text default null
) returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_channel_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = p_tenant_id
      and tm.user_id = auth.uid()
      and tm.role in ('owner','admin','manager')
  ) then
    raise exception 'Insufficient tenant role' using errcode = '42501';
  end if;

  select id into v_channel_id
  from public.tenant_channels
  where tenant_id = p_tenant_id and platform = 'telegram'
  order by created_at asc
  limit 1;

  if v_channel_id is null then
    insert into public.tenant_channels(
      tenant_id, platform, display_name, connection_status, is_active,
      telegram_start_key, telegram_welcome_message, avatar_url
    ) values (
      p_tenant_id, 'telegram', nullif(trim(p_display_name), ''),
      'pending', true, lower(replace(gen_random_uuid()::text, '-', '')),
      nullif(trim(p_welcome_message), ''), nullif(trim(p_avatar_url), '')
    )
    returning id into v_channel_id;
  else
    update public.tenant_channels
    set display_name = nullif(trim(p_display_name), ''),
        telegram_welcome_message = nullif(trim(p_welcome_message), ''),
        avatar_url = nullif(trim(p_avatar_url), ''),
        is_active = true,
        connection_status = case when connection_status = 'connected' then 'connected' else 'pending' end,
        telegram_start_key = coalesce(telegram_start_key, lower(replace(gen_random_uuid()::text, '-', ''))),
        updated_at = now()
    where id = v_channel_id and tenant_id = p_tenant_id;
  end if;
  return v_channel_id;
end;
$$;

revoke all on function public.upsert_tenant_telegram_channel(uuid,text,text,text) from public, anon;
grant execute on function public.upsert_tenant_telegram_channel(uuid,text,text,text) to authenticated;
