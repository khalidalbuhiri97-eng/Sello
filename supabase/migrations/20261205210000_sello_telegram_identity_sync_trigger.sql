-- Keep tenant-facing Telegram links aligned with the one centrally configured bot.
create or replace function private.sync_tenant_telegram_bot_identity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_username text;
begin
  if new.platform = 'telegram' then
    select bot_username into v_username
    from private.central_telegram_bot_credentials
    where singleton = true;
    if v_username is not null then
      new.telegram_bot_username := v_username;
      if new.is_active then
        new.connection_status := 'connected';
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.sync_tenant_telegram_bot_identity() from public, anon, authenticated;
drop trigger if exists tenant_channels_sync_central_telegram_identity on public.tenant_channels;
create trigger tenant_channels_sync_central_telegram_identity
before insert or update of platform, is_active on public.tenant_channels
for each row execute function private.sync_tenant_telegram_bot_identity();

comment on function private.sync_tenant_telegram_bot_identity() is
  'Copies the centrally configured Telegram bot username to tenant channel records without exposing central credentials.';
