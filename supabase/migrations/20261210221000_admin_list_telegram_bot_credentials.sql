create or replace function public.admin_list_telegram_bot_credentials()
returns table(
  bot_kind text,
  owner_id uuid,
  channel_id uuid,
  bot_id text,
  bot_username text,
  bot_token text,
  webhook_secret text
)
language sql
security definer
set search_path = pg_catalog, private, public
as $$
  select 'central'::text, null::uuid, null::uuid,
         c.bot_id::text, c.bot_username::text, c.bot_token, c.webhook_secret
  from private.central_telegram_bot_credentials c
  where c.singleton = true and c.bot_token is not null and c.webhook_secret is not null
  union all
  select 'company'::text, tc.tenant_id, tc.id,
         tc.telegram_private_bot_id::text, tc.telegram_private_bot_username::text,
         c.telegram_bot_token, c.telegram_webhook_secret
  from public.tenant_channels tc
  join private.tenant_channel_credentials c on c.channel_id = tc.id and c.tenant_id = tc.tenant_id
  where tc.platform = 'telegram' and tc.is_active = true and tc.telegram_private_is_active = true
    and c.telegram_bot_token is not null and c.telegram_webhook_secret is not null
  union all
  select 'personal'::text, p.user_id, null::uuid,
         p.telegram_private_bot_id::text, p.telegram_private_bot_username::text,
         c.bot_token, c.webhook_secret
  from public.personal_assistant_profiles p
  join private.personal_assistant_telegram_credentials c on c.user_id = p.user_id
  where p.telegram_private_is_active = true and c.bot_token is not null and c.webhook_secret is not null;
$$;
revoke all on function public.admin_list_telegram_bot_credentials() from public, anon, authenticated;
grant execute on function public.admin_list_telegram_bot_credentials() to service_role;
