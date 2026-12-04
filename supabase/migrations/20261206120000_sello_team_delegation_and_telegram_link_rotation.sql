-- Sello: secure tenant staff delegation with plan-based seat limits and Telegram deep-link rotation.
create table if not exists private.tenant_member_invite_reservations (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager','accountant','sales','agent','viewer')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tenant_id, email)
);
alter table private.tenant_member_invite_reservations enable row level security;
revoke all on private.tenant_member_invite_reservations from public, anon, authenticated;
grant usage on schema private to service_role;
grant all on private.tenant_member_invite_reservations to service_role;

create or replace function public.reserve_tenant_member_seat(
  p_tenant_id uuid, p_actor_id uuid, p_email text, p_role text
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_plan_code text;
  v_limit integer;
  v_members integer;
  v_pending integer;
begin
  if p_actor_id is null or p_tenant_id is null or p_email is null
     or lower(btrim(p_email)) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+
     or p_role not in ('manager','accountant','sales','agent','viewer') then
    raise exception 'Invalid invitation details' using errcode='22023';
  end if;

  perform 1 from public.tenants where id=p_tenant_id and is_active=true for update;
  if not found then raise exception 'Workspace not found or inactive' using errcode='P0002'; end if;

  if not exists (
    select 1 from public.tenant_members
    where tenant_id=p_tenant_id and user_id=p_actor_id
      and role in ('owner','admin','manager')
  ) then
    raise exception 'Insufficient tenant permission' using errcode='42501';
  end if;

  select coalesce(ts.plan_code,'free') into v_plan_code
  from public.tenant_subscriptions ts
  where ts.tenant_id=p_tenant_id
  order by ts.created_at desc limit 1;
  v_plan_code := coalesce(v_plan_code,'free');

  select sp.max_members into v_limit
  from public.subscription_plans sp where sp.code=v_plan_code;
  v_limit := coalesce(v_limit,2);

  select count(*)::integer into v_members
  from public.tenant_members where tenant_id=p_tenant_id;
  select count(*)::integer into v_pending
  from private.tenant_member_invite_reservations where tenant_id=p_tenant_id;

  if v_limit >= 0 and v_members + v_pending >= v_limit then
    raise exception 'SUBSCRIPTION_MEMBER_LIMIT: Your plan allows % members.', v_limit using errcode='23514';
  end if;

  insert into private.tenant_member_invite_reservations(tenant_id,email,role,invited_by)
  values(p_tenant_id,lower(btrim(p_email)),p_role,p_actor_id);
end;
$$;
revoke all on function public.reserve_tenant_member_seat(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.reserve_tenant_member_seat(uuid,uuid,text,text) to service_role;

create or replace function public.release_tenant_member_seat(p_tenant_id uuid,p_email text)
returns void
language sql
security definer
set search_path = pg_catalog, private
as $$
  delete from private.tenant_member_invite_reservations
  where tenant_id=p_tenant_id and email=lower(btrim(p_email));
$$;
revoke all on function public.release_tenant_member_seat(uuid,text) from public, anon, authenticated;
grant execute on function public.release_tenant_member_seat(uuid,text) to service_role;

create or replace function public.rotate_tenant_telegram_link(p_tenant_id uuid)
returns table(telegram_start_key text, telegram_deep_link text)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_channel_id uuid;
  v_slug text;
  v_key text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.tenant_members
    where tenant_id=p_tenant_id and user_id=auth.uid()
      and role in ('owner','admin','manager')
  ) then
    raise exception 'Insufficient tenant permission' using errcode='42501';
  end if;

  select tc.id,t.slug into v_channel_id,v_slug
  from public.tenant_channels tc
  join public.tenants t on t.id=tc.tenant_id
  where tc.tenant_id=p_tenant_id and tc.platform='telegram'
  order by tc.created_at asc limit 1 for update of tc;
  if v_channel_id is null then
    raise exception 'Telegram channel is not configured' using errcode='P0002';
  end if;

  v_key := left(regexp_replace(lower(v_slug),'[^a-z0-9_-]','','g'),47)
    || '-' || right(replace(gen_random_uuid()::text,'-',''),16);
  update public.tenant_channels
  set telegram_start_key=v_key, updated_at=now()
  where id=v_channel_id and tenant_id=p_tenant_id;
  return query
    select tc.telegram_start_key,tc.telegram_deep_link
    from public.tenant_channels tc where tc.id=v_channel_id;
end;
$$;
revoke all on function public.rotate_tenant_telegram_link(uuid) from public, anon;
grant execute on function public.rotate_tenant_telegram_link(uuid) to authenticated;

     or p_role not in ('manager','accountant','sales','agent','viewer') then
    raise exception 'Invalid invitation details' using errcode='22023';
  end if;

  perform 1 from public.tenants where id=p_tenant_id and is_active=true for update;
  if not found then raise exception 'Workspace not found or inactive' using errcode='P0002'; end if;

  if not exists (
    select 1 from public.tenant_members
    where tenant_id=p_tenant_id and user_id=p_actor_id
      and role in ('owner','admin','manager')
  ) then
    raise exception 'Insufficient tenant permission' using errcode='42501';
  end if;

  select coalesce(ts.plan_code,'free') into v_plan_code
  from public.tenant_subscriptions ts
  where ts.tenant_id=p_tenant_id
  order by ts.created_at desc limit 1;
  v_plan_code := coalesce(v_plan_code,'free');

  select sp.max_members into v_limit
  from public.subscription_plans sp where sp.code=v_plan_code;
  v_limit := coalesce(v_limit,2);

  select count(*)::integer into v_members
  from public.tenant_members where tenant_id=p_tenant_id;
  select count(*)::integer into v_pending
  from private.tenant_member_invite_reservations where tenant_id=p_tenant_id;

  if v_limit >= 0 and v_members + v_pending >= v_limit then
    raise exception 'SUBSCRIPTION_MEMBER_LIMIT: Your plan allows % members.', v_limit using errcode='23514';
  end if;

  insert into private.tenant_member_invite_reservations(tenant_id,email,role,invited_by)
  values(p_tenant_id,lower(btrim(p_email)),p_role,p_actor_id);
end;
$$;
revoke all on function public.reserve_tenant_member_seat(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.reserve_tenant_member_seat(uuid,uuid,text,text) to service_role;

create or replace function public.release_tenant_member_seat(p_tenant_id uuid,p_email text)
returns void
language sql
security definer
set search_path = pg_catalog, private
as $$
  delete from private.tenant_member_invite_reservations
  where tenant_id=p_tenant_id and email=lower(btrim(p_email));
$$;
revoke all on function public.release_tenant_member_seat(uuid,text) from public, anon, authenticated;
grant execute on function public.release_tenant_member_seat(uuid,text) to service_role;

create or replace function public.rotate_tenant_telegram_link(p_tenant_id uuid)
returns table(telegram_start_key text, telegram_deep_link text)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_channel_id uuid;
  v_slug text;
  v_key text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.tenant_members
    where tenant_id=p_tenant_id and user_id=auth.uid()
      and role in ('owner','admin','manager')
  ) then
    raise exception 'Insufficient tenant permission' using errcode='42501';
  end if;

  select tc.id,t.slug into v_channel_id,v_slug
  from public.tenant_channels tc
  join public.tenants t on t.id=tc.tenant_id
  where tc.tenant_id=p_tenant_id and tc.platform='telegram'
  order by tc.created_at asc limit 1 for update of tc;
  if v_channel_id is null then
    raise exception 'Telegram channel is not configured' using errcode='P0002';
  end if;

  v_key := left(regexp_replace(lower(v_slug),'[^a-z0-9_-]','','g'),47)
    || '-' || right(replace(gen_random_uuid()::text,'-',''),16);
  update public.tenant_channels
  set telegram_start_key=v_key, updated_at=now()
  where id=v_channel_id and tenant_id=p_tenant_id;
  return query
    select tc.telegram_start_key,tc.telegram_deep_link
    from public.tenant_channels tc where tc.id=v_channel_id;
end;
$$;
revoke all on function public.rotate_tenant_telegram_link(uuid) from public, anon;
grant execute on function public.rotate_tenant_telegram_link(uuid) to authenticated;
