alter table public.tenant_channels
  add column if not exists telegram_bot_config jsonb not null default '{}'::jsonb;

comment on column public.tenant_channels.telegram_bot_config is
  'Tenant-scoped Telegram bot experience configuration: welcome card, menu buttons, brand colors, sales and support options. Contains no credentials.';
