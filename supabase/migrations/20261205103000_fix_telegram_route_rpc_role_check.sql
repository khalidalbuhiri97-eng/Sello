-- The three Telegram route RPCs are already restricted by EXECUTE grants:
-- PUBLIC/anon/authenticated have no EXECUTE; only service_role is granted.
-- Do not re-check JWT claim settings inside SECURITY DEFINER functions because
-- PostgREST's request.jwt.claim.role is not reliably populated for every key type.
-- The grants are the authorization boundary; keep the private table unexposed.

create or replace function public.telegram_upsert_chat_route(
  p_telegram_chat_id text, p_tenant_id uuid, p_channel_id uuid,
  p_telegram_user_id text default null, p_telegram_username text default null,
  p_telegram_first_name text default null
) returns void
language plpgsql security definer set search_path = pg_catalog, private
as $$
begin
  insert into private.telegram_chat_routes (
    telegram_chat_id, tenant_id, channel_id, telegram_user_id,
    telegram_username, telegram_first_name, last_message_at
  ) values (
    p_telegram_chat_id, p_tenant_id, p_channel_id, p_telegram_user_id,
    p_telegram_username, p_telegram_first_name, now()
  )
  on conflict (telegram_chat_id) do update set
    tenant_id = excluded.tenant_id, channel_id = excluded.channel_id,
    telegram_user_id = excluded.telegram_user_id,
    telegram_username = excluded.telegram_username,
    telegram_first_name = excluded.telegram_first_name, last_message_at = now();
end;
$$;

create or replace function public.telegram_get_chat_route(p_telegram_chat_id text)
returns table(tenant_id uuid, channel_id uuid)
language plpgsql security definer set search_path = pg_catalog, private
as $$
begin
  return query select r.tenant_id, r.channel_id
    from private.telegram_chat_routes r
    where r.telegram_chat_id = p_telegram_chat_id;
end;
$$;

create or replace function public.telegram_touch_chat_route(
  p_telegram_chat_id text, p_telegram_user_id text default null,
  p_telegram_username text default null, p_telegram_first_name text default null
) returns void
language plpgsql security definer set search_path = pg_catalog, private
as $$
begin
  update private.telegram_chat_routes
  set telegram_user_id = p_telegram_user_id, telegram_username = p_telegram_username,
      telegram_first_name = p_telegram_first_name, last_message_at = now()
  where telegram_chat_id = p_telegram_chat_id;
end;
$$;

revoke all on function public.telegram_upsert_chat_route(text,uuid,uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.telegram_get_chat_route(text) from public, anon, authenticated;
revoke all on function public.telegram_touch_chat_route(text,text,text,text) from public, anon, authenticated;
grant execute on function public.telegram_upsert_chat_route(text,uuid,uuid,text,text,text) to service_role;
grant execute on function public.telegram_get_chat_route(text) to service_role;
grant execute on function public.telegram_touch_chat_route(text,text,text,text) to service_role;
