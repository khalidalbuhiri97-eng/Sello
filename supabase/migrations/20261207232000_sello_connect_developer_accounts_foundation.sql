create table if not exists public.integration_developer_accounts (
 id uuid primary key default gen_random_uuid(),
 partner_id uuid not null references public.integration_partners(id) on delete restrict,
 provider_system_id uuid references public.integration_provider_systems(id) on delete set null,
 auth_user_id uuid unique references auth.users(id) on delete set null,
 full_name text not null,
 email text not null,
 job_title text,
 status text not null default 'invited' check (status in ('invited','active','suspended','revoked')),
 permissions text[] not null default array['read_docs','read_api_contracts','run_sandbox_tests']::text[],
 invited_by uuid references auth.users(id) on delete set null,
 invited_at timestamptz not null default now(),
 email_verified_at timestamptz,
 last_login_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint integration_developer_email_not_empty check (length(trim(email)) > 3),
 constraint integration_developer_name_not_empty check (length(trim(full_name)) > 1)
);
create unique index if not exists integration_developer_email_lower_uidx
 on public.integration_developer_accounts (lower(email));
create index if not exists integration_developer_partner_idx
 on public.integration_developer_accounts (partner_id, status);
alter table public.integration_developer_accounts enable row level security;
revoke all on public.integration_developer_accounts from anon, authenticated;
comment on table public.integration_developer_accounts is
 'Private developer identities invited only by Sello platform super-admins; never exposed to tenant/company users.';
comment on column public.integration_developer_accounts.permissions is
 'Developer-scoped permissions; never grants tenant data access or production customer financial data.';
create or replace function public.admin_list_integration_developers()
returns table(developer_id uuid,partner_id uuid,provider_system_id uuid,full_name text,email text,job_title text,status text,permissions text[],invited_at timestamptz,email_verified_at timestamptz,last_login_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 return query
 select d.id,d.partner_id,d.provider_system_id,d.full_name,d.email,d.job_title,d.status,d.permissions,d.invited_at,d.email_verified_at,d.last_login_at
 from public.integration_developer_accounts d order by d.created_at desc;
end; $$;
revoke all on function public.admin_list_integration_developers() from public,anon,authenticated;
grant execute on function public.admin_list_integration_developers() to authenticated,service_role;
