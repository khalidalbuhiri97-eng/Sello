alter table public.tenants
  add column if not exists assistant_name text,
  add column if not exists welcome_message text,
  add column if not exists brand_primary_color text not null default '#087F5B',
  add column if not exists brand_background_color text not null default '#F3F7F5',
  add column if not exists brand_logo_url text,
  add column if not exists assistant_avatar_url text,
  add column if not exists brand_voice_instructions text,
  add column if not exists brand_icon text not null default 'sparkles';

alter table public.tenants
  alter column assistant_name set default null;

alter table public.tenants
  add constraint tenants_brand_primary_color_hex_check
    check (brand_primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint tenants_brand_background_color_hex_check
    check (brand_background_color ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint tenants_brand_icon_check
    check (brand_icon in ('sparkles', 'building', 'shopping', 'handshake', 'heart'));

comment on column public.tenants.assistant_name is 'Tenant-specific display name for the AI assistant.';
comment on column public.tenants.welcome_message is 'Tenant-specific customer greeting used by messaging channels.';
comment on column public.tenants.brand_voice_instructions is 'Tenant-specific conversational voice and customer engagement instructions.';
comment on column public.tenants.brand_logo_url is 'Public URL for the tenant company logo stored in tenant-logos.';
comment on column public.tenants.assistant_avatar_url is 'Public URL for the tenant AI assistant avatar stored in tenant-logos.';
