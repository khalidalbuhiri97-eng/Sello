-- Sello: one centrally managed Telegram bot shared by all tenant workspaces.
-- Tenant identity is resolved from the deep-link start key; credentials are platform-wide.
alter table public.tenant_channels
  add column if not exists telegram_start_key text,
  add column if not exists telegram_welcome_message text;

update public.tenant_channels
set telegram_start_key = lower(replace(gen_random_uuid()::text, '-', ''))
where platform = 'telegram' and telegram_start_key is null;

alter table public.tenant_channels
  alter column telegram_start_key set default lower(replace(gen_random_uuid()::text, '-', ''));

create unique index if not exists tenant_channels_telegram_start_key_uidx
  on public.tenant_channels(telegram_start_key)
  where platform = 'telegram' and telegram_start_key is not null;

create table if not exists private.central_telegram_bot_credentials (
  singleton boolean primary key default true check (singleton),
  bot_token text not null,
  webhook_secret text not null,
  bot_id text,
  bot_username text,
  configured_by uuid references auth.users(id) on delete set null,
  configured_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.central_telegram_bot_credentials enable row level security;
revoke all on private.central_telegram_bot_credentials from public, anon, authenticated;

create table if not exists private.telegram_chat_routes (
  telegram_chat_id text primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  channel_id uuid not null references public.tenant_channels(id) on delete cascade,
  telegram_user_id text,
  telegram_username text,
  telegram_first_name text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists telegram_chat_routes_tenant_idx
  on private.telegram_chat_routes(tenant_id, channel_id);
alter table private.telegram_chat_routes enable row level security;
revoke all on private.telegram_chat_routes from public, anon, authenticated;

create or replace function public.upsert_tenant_telegram_channel(
  p_tenant_id uuid,
  p_display_name text,
  p_welcome_message text default null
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
      telegram_start_key, telegram_welcome_message
    ) values (
      p_tenant_id, 'telegram', nullif(trim(p_display_name), ''),
      'pending', true, lower(replace(gen_random_uuid()::text, '-', '')),
      nullif(trim(p_welcome_message), '')
    )
    returning id into v_channel_id;
  else
    update public.tenant_channels
    set display_name = nullif(trim(p_display_name), ''),
        telegram_welcome_message = nullif(trim(p_welcome_message), ''),
        is_active = true,
        connection_status = case when connection_status = 'connected' then 'connected' else 'pending' end,
        telegram_start_key = coalesce(telegram_start_key, lower(replace(gen_random_uuid()::text, '-', ''))),
        updated_at = now()
    where id = v_channel_id and tenant_id = p_tenant_id;
  end if;
  return v_channel_id;
end;
$$;

revoke all on function public.upsert_tenant_telegram_channel(uuid,text,text) from public, anon;
grant execute on function public.upsert_tenant_telegram_channel(uuid,text,text) to authenticated;

comment on table private.central_telegram_bot_credentials is
  'Single platform-wide Telegram bot credential. Never expose to tenant clients.';
comment on table private.telegram_chat_routes is
  'Maps each Telegram private chat to its currently selected Sello tenant context.';
comment on column public.tenant_channels.telegram_start_key is
  'Opaque per-tenant Telegram deep-link key used with the central Sello bot.';
