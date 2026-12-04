-- Platform-wide operational analytics for the Sello Control Center.
-- Read-only aggregate endpoint; all rows remain tenant-isolated from tenant clients.
create or replace function public.admin_platform_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 30), 90));
  v_payload jsonb;
begin
  if auth.uid() is null or not private.has_platform_permission(auth.uid(), 'view_companies') then
    raise exception 'platform analytics permission required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'period_days', v_days,
    'totals', jsonb_build_object(
      'companies', (select count(*) from public.tenants),
      'active_companies', (select count(*) from public.tenants where is_active),
      'members', (select count(*) from public.tenant_members),
      'channels', (select count(*) from public.tenant_channels),
      'active_channels', (select count(*) from public.tenant_channels where is_active and connection_status = 'connected'),
      'conversations', (select count(*) from public.conversations),
      'human_takeover_conversations', (select count(*) from public.conversations where is_human_takeover),
      'messages', (select count(*) from public.messages),
      'inbound_messages', (select count(*) from public.messages where direction = 'inbound'),
      'outbound_messages', (select count(*) from public.messages where direction = 'outbound'),
      'ai_messages', (select count(*) from public.messages where sender_type = 'ai'),
      'invoices', (select count(*) from public.invoices),
      'invoices_needing_review', (select count(*) from public.invoices where needs_human_review),
      'quotes', (select count(*) from public.quotes),
      'active_subscriptions', (select count(*) from public.tenant_subscriptions where status = 'active'),
      'ai_events', (select count(*) from public.usage_events),
      'ai_units', (select coalesce(sum(units), 0) from public.usage_events),
      'ai_input_tokens', (select coalesce(sum(input_tokens), 0) from public.usage_events),
      'ai_output_tokens', (select coalesce(sum(output_tokens), 0) from public.usage_events)
    ),
    'channels_by_platform', coalesce((
      select jsonb_agg(jsonb_build_object(
        'platform', platform,
        'total', total,
        'active', active
      ) order by platform)
      from (
        select platform, count(*) as total,
          count(*) filter (where is_active and connection_status = 'connected') as active
        from public.tenant_channels
        group by platform
      ) channel_stats
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day::date,
        'conversations', (select count(*) from public.conversations c where c.created_at >= d.day and c.created_at < d.day + interval '1 day'),
        'messages', (select count(*) from public.messages m where m.created_at >= d.day and m.created_at < d.day + interval '1 day'),
        'ai_events', (select count(*) from public.usage_events u where u.created_at >= d.day and u.created_at < d.day + interval '1 day')
      ) order by d.day)
      from generate_series(
        (current_date - (v_days - 1))::timestamp,
        current_date::timestamp,
        interval '1 day'
      ) as d(day)
    ), '[]'::jsonb)
  ) into v_payload;

  return v_payload;
end;
$function$;

revoke all on function public.admin_platform_analytics(integer) from public, anon;
grant execute on function public.admin_platform_analytics(integer) to authenticated;
