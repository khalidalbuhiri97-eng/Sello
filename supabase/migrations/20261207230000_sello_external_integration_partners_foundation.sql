create table if not exists public.integration_partners (
 id uuid primary key default gen_random_uuid(), legal_name text not null, brand_name text,
 website_url text, country text, contact_name text, contact_email text, contact_phone text,
 partnership_status text not null default 'prospect' check (partnership_status in ('prospect','contacted','negotiating','technical_review','development','testing','approved','paused','rejected')),
 notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.integration_provider_systems (
 id uuid primary key default gen_random_uuid(), partner_id uuid not null references public.integration_partners(id) on delete cascade,
 system_name text not null, category text not null default 'accounting' check (category in ('accounting','erp','pos','inventory','other')),
 website_url text, api_base_url text, api_version text, documentation_url text,
 auth_type text not null default 'not_provided' check (auth_type in ('oauth2','bearer','api_key','basic','custom','not_provided')),
 capabilities text[] not null default '{}', api_received boolean not null default false,
 sandbox_available boolean not null default false, webhook_supported boolean not null default false,
 integration_status text not null default 'discovery' check (integration_status in ('discovery','waiting_partner','technical_review','development','testing','approved','paused')),
 last_tested_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.integration_partners enable row level security;
alter table public.integration_provider_systems enable row level security;
revoke all on public.integration_partners from anon, authenticated;
revoke all on public.integration_provider_systems from anon, authenticated;
create or replace function public.admin_list_integration_partners()
returns table(partner_id uuid,legal_name text,brand_name text,website_url text,country text,contact_name text,contact_email text,contact_phone text,partnership_status text,notes text,created_at timestamptz,systems jsonb)
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 return query select p.id,p.legal_name,p.brand_name,p.website_url,p.country,p.contact_name,p.contact_email,p.contact_phone,p.partnership_status,p.notes,p.created_at,
 coalesce((select jsonb_agg(jsonb_build_object('system_id',s.id,'system_name',s.system_name,'category',s.category,'api_base_url',s.api_base_url,'api_version',s.api_version,'documentation_url',s.documentation_url,'auth_type',s.auth_type,'capabilities',s.capabilities,'api_received',s.api_received,'sandbox_available',s.sandbox_available,'webhook_supported',s.webhook_supported,'integration_status',s.integration_status,'last_tested_at',s.last_tested_at) order by s.created_at desc) from public.integration_provider_systems s where s.partner_id=p.id),'[]'::jsonb)
 from public.integration_partners p order by p.created_at desc;
end; $$;
create or replace function public.admin_create_integration_partner(p_legal_name text,p_brand_name text default null,p_website_url text default null,p_country text default null,p_contact_name text default null,p_contact_email text default null,p_contact_phone text default null,p_notes text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if nullif(trim(p_legal_name),'') is null then raise exception 'partner_name_required'; end if;
 insert into public.integration_partners(legal_name,brand_name,website_url,country,contact_name,contact_email,contact_phone,notes)
 values(trim(p_legal_name),nullif(trim(p_brand_name),''),nullif(trim(p_website_url),''),nullif(trim(p_country),''),nullif(trim(p_contact_name),''),nullif(trim(p_contact_email),''),nullif(trim(p_contact_phone),''),nullif(trim(p_notes),'')) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.admin_list_integration_partners() from public,anon,authenticated;
revoke all on function public.admin_create_integration_partner(text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.admin_list_integration_partners() to authenticated,service_role;
grant execute on function public.admin_create_integration_partner(text,text,text,text,text,text,text,text) to authenticated,service_role;
comment on table public.integration_partners is 'Sello platform-owned directory of external accounting/ERP technology partners, separate from Sello tenant integrations.';
comment on table public.integration_provider_systems is 'External partner products and API capabilities; no tenant financial records or API secrets.';
