-- Persist the complete per-company Telegram deep link on its own channel row.
-- The opaque start key remains the authoritative tenant identifier.
alter table public.tenant_channels
  add column if not exists telegram_deep_link text;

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
      if new.telegram_start_key is not null then
        new.telegram_deep_link := 'https://t.me/' || regexp_replace(v_username, '^@', '') ||
          '?start=' || new.telegram_start_key;
      else
        new.telegram_deep_link := null;
      end if;
    else
      new.telegram_deep_link := null;
    end if;
  else
    new.telegram_deep_link := null;
  end if;
  return new;
end;
$$;

revoke all on function private.sync_tenant_telegram_bot_identity() from public, anon, authenticated;

drop trigger if exists tenant_channels_sync_central_telegram_identity on public.tenant_channels;
create trigger tenant_channels_sync_central_telegram_identity
before insert or update of platform, is_active, telegram_start_key, telegram_bot_username
on public.tenant_channels
for each row execute function private.sync_tenant_telegram_bot_identity();

-- Backfill links for existing Telegram channels when the central bot is configured.
update public.tenant_channels tc
set telegram_bot_username = c.bot_username
from private.central_telegram_bot_credentials c
where c.singleton = true
  and tc.platform = 'telegram'
  and tc.telegram_start_key is not null
  and c.bot_username is not null;

comment on column public.tenant_channels.telegram_deep_link is
  'Full company-specific Telegram deep link; generated from the central bot username and this channel start key.';
