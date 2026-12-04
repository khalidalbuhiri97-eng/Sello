-- Sello SaaS plans, tenant subscriptions, and usage metering.
create table if not exists public.subscription_plans (
 code text primary key check (code in ('free','starter','growth','business')),
 name_en text not null, name_ar text not null,
 monthly_price numeric(12,2) not null default 0 check(monthly_price>=0),
 currency_code char(3) not null default 'USD',
 max_members integer not null check(max_members>0),
 max_channels integer not null check(max_channels>0),
 monthly_ai_messages integer not null check(monthly_ai_messages>0),
 features jsonb not null default '{}'::jsonb,
 is_public boolean not null default true,
 created_at timestamptz not null default now()
);
insert into public.subscription_plans(code,name_en,name_ar,monthly_price,currency_code,max_members,max_channels,monthly_ai_messages,features) values
('free','Free','مجانية',0,'USD',2,1,300,'{"analytics":false,"team_inbox":true,"ai_models":["gemini"]}'),
('starter','Starter','البداية',19,'USD',5,2,2000,'{"analytics":true,"team_inbox":true,"ai_models":["gemini","openai"]}'),
('growth','Growth','النمو',49,'USD',15,5,10000,'{"analytics":true,"team_inbox":true,"ai_models":["gemini","openai"],"automation":true}'),
('business','Business','الأعمال',129,'USD',50,20,50000,'{"analytics":true,"team_inbox":true,"ai_models":["gemini","openai"],"automation":true,"priority_support":true}')
on conflict(code) do nothing;
create table if not exists public.tenant_subscriptions (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null unique references public.tenants(id) on delete cascade,
 plan_code text not null default 'free' references public.subscription_plans(code),
 status text not null default 'trialing' check(status in ('trialing','active','past_due','cancelled','paused')),
 billing_provider text, provider_customer_id text, provider_subscription_id text,
 current_period_start timestamptz not null default now(), current_period_end timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.tenant_subscriptions enable row level security;
create policy tenant_subscription_read on public.tenant_subscriptions for select to authenticated using(private.is_tenant_member(tenant_id));
create policy tenant_subscription_manage on public.tenant_subscriptions for all to authenticated using(private.has_tenant_role(tenant_id,array['owner','admin'])) with check(private.has_tenant_role(tenant_id,array['owner','admin']));
grant select,insert,update,delete on public.tenant_subscriptions to authenticated,service_role;
alter table public.subscription_plans enable row level security;
create policy subscription_plans_read on public.subscription_plans for select to authenticated using(is_public=true);
grant select on public.subscription_plans to authenticated,service_role;
create table if not exists public.usage_events (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 event_type text not null check(event_type in ('ai_message','whatsapp_message','api_call')),
 provider text, model text, units integer not null default 1 check(units>0),
 input_tokens integer not null default 0 check(input_tokens>=0),
 output_tokens integer not null default 0 check(output_tokens>=0),
 metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists usage_events_tenant_created_idx on public.usage_events(tenant_id,created_at desc);
alter table public.usage_events enable row level security;
create policy usage_events_read on public.usage_events for select to authenticated using(private.has_tenant_role(tenant_id,array['owner','admin','manager']));
grant select on public.usage_events to authenticated;
grant all on public.usage_events to service_role;
