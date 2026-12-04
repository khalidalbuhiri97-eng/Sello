-- Make each central Telegram deep-link payload recognizable by the company slug.
-- Telegram start payloads accept only ASCII letters, digits, '_' and '-' (max 64 chars).
-- Keep a random suffix so similarly named companies remain independently routable.

create or replace function private.sync_tenant_telegram_bot_identity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_username text;
  v_company_slug text;
  v_random_suffix text;
begin
  if new.platform = 'telegram' then
    select t.slug into v_company_slug
    from public.tenants t
    where t.id = new.tenant_id;

    -- tenants.slug is already normalized and unique; sanitize defensively.
    v_company_slug := coalesce(
      nullif(regexp_replace(lower(v_company_slug), '[^a-z0-9_-]', '', 'g'), ''),
      'company'
    );

    -- Preserve the random part of the existing key while prefixing the company slug.
    -- 47 + 1 + 16 = 64 characters, within Telegram's start parameter limit.
    if new.telegram_start_key is null then
      v_random_suffix := replace(gen_random_uuid()::text, '-', '');
    else
      v_random_suffix := right(regexp_replace(new.telegram_start_key, '[^A-Za-z0-9_-]', '', 'g'), 16);
    end if;
    if length(v_random_suffix) < 16 then
      v_random_suffix := right(replace(gen_random_uuid()::text, '-', ''), 16);
    end if;
    new.telegram_start_key := left(v_company_slug, 47) || '-' || v_random_suffix;

    select bot_username into v_username
    from private.central_telegram_bot_credentials
    where singleton = true;

    if v_username is not null then
      new.telegram_bot_username := v_username;
      if new.is_active then
        new.connection_status := 'connected';
      end if;
      new.telegram_deep_link := 'https://t.me/' || regexp_replace(v_username, '^@', '') ||
        '?start=' || new.telegram_start_key;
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
before insert or update of tenant_id, platform, is_active, telegram_start_key, telegram_bot_username
on public.tenant_channels
for each row execute function private.sync_tenant_telegram_bot_identity();

-- Rebuild existing Telegram keys and links using each company's existing unique slug.
update public.tenant_channels
set telegram_start_key = coalesce(telegram_start_key, replace(gen_random_uuid()::text, '-', ''))
where platform = 'telegram';

comment on column public.tenant_channels.telegram_start_key is
  'Company-slug-prefixed, random-suffixed Telegram start payload; unique per company and within Telegram 64-character limit.';
