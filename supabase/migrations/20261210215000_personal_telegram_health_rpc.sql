create or replace function public.admin_get_personal_assistant_telegram_credentials(p_user_id uuid)
returns table(bot_token text, webhook_secret text)
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
    select c.bot_token, c.webhook_secret
    from private.personal_assistant_telegram_credentials c
    where c.user_id = p_user_id
    limit 1;
end;
$$;
revoke all on function public.admin_get_personal_assistant_telegram_credentials(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_personal_assistant_telegram_credentials(uuid) to service_role;
