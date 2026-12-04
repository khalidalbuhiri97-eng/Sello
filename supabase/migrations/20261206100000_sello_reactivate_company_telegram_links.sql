-- Restore tenant Telegram links that were generated while the channel was inactive.
-- A centrally configured Sello bot is sufficient to activate the tenant deep-link route.
do $$
declare
  v_bot_username text;
begin
  select bot_username into v_bot_username
  from private.central_telegram_bot_credentials
  where singleton = true;

  if v_bot_username is not null and length(trim(v_bot_username)) > 0 then
    update public.tenant_channels
       set is_active = true,
           connection_status = 'connected',
           telegram_bot_username = v_bot_username,
           updated_at = now()
     where platform = 'telegram'
       and telegram_start_key is not null
       and (is_active is distinct from true or connection_status is distinct from 'connected'
            or telegram_bot_username is distinct from v_bot_username);
  end if;
end $$;
