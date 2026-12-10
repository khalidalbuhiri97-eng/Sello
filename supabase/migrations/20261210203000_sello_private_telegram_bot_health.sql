alter table public.tenant_channels
  add column if not exists telegram_private_status text not null default 'pending',
  add column if not exists telegram_private_checked_at timestamptz,
  add column if not exists telegram_private_last_error text,
  add column if not exists telegram_private_pending_updates integer not null default 0;

update public.tenant_channels
set telegram_private_status = case
  when telegram_private_is_active then 'connected'
  else coalesce(telegram_private_status, 'pending')
end
where platform = 'telegram';
