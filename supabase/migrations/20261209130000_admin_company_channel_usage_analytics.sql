create or replace function public.admin_platform_usage_by_tenant(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  v_result jsonb;
begin
  if auth.uid() is null or not private.has_platform_permission(auth.uid(), 'view_companies') then
    raise exception 'platform usage permission required' using errcode = '42501';
  end if;

  with message_stats as (
    select
      m.tenant_id,
      coalesce(nullif(lower(trim(m.channel_type)), ''), nullif(lower(trim(c.channel_type)), ''), nullif(lower(trim(c.channel)), ''), nullif(lower(trim(tc.platform)), ''), 'other') as platform,
      count(*)::bigint as messages,
      count(*) filter (where lower(coalesce(m.direction, '')) = 'inbound')::bigint as inbound_messages,
      count(*) filter (where lower(coalesce(m.direction, '')) = 'outbound')::bigint as outbound_messages,
      count(*) filter (where lower(coalesce(m.sender_type, '')) = 'ai')::bigint as ai_outputs
    from public.messages m
    left join public.conversations c on c.id = m.conversation_id and c.tenant_id = m.tenant_id
    left join public.tenant_channels tc on tc.id = coalesce(c.tenant_channel_id, c.channel_id) and tc.tenant_id = m.tenant_id
    where m.created_at >= now() - make_interval(days => v_days)
    group by m.tenant_id,
      coalesce(nullif(lower(trim(m.channel_type)), ''), nullif(lower(trim(c.channel_type)), ''), nullif(lower(trim(c.channel)), ''), nullif(lower(trim(tc.platform)), ''), 'other')
  ),
  channel_rows as (
    select tc.tenant_id, lower(coalesce(nullif(trim(tc.platform), ''), 'other')) as platform from public.tenant_channels tc
    union
    select ms.tenant_id, ms.platform from message_stats ms
  ),
  tenant_channels_json as (
    select cr.tenant_id,
      jsonb_agg(jsonb_build_object(
        'platform', cr.platform,
        'messages', coalesce(ms.messages, 0),
        'inbound_messages', coalesce(ms.inbound_messages, 0),
        'outbound_messages', coalesce(ms.outbound_messages, 0),
        'ai_outputs', coalesce(ms.ai_outputs, 0)
      ) order by cr.platform) as channels,
      coalesce(sum(ms.messages), 0)::bigint as messages,
      coalesce(sum(ms.inbound_messages), 0)::bigint as inbound_messages,
      coalesce(sum(ms.outbound_messages), 0)::bigint as outbound_messages,
      coalesce(sum(ms.ai_outputs), 0)::bigint as ai_outputs
    from channel_rows cr
    left join message_stats ms on ms.tenant_id = cr.tenant_id and ms.platform = cr.platform
    group by cr.tenant_id
  )
  select jsonb_build_object(
    'period_days', v_days,
    'totals', jsonb_build_object(
      'messages', coalesce(sum(coalesce(tj.messages, 0)), 0),
      'inbound_messages', coalesce(sum(coalesce(tj.inbound_messages, 0)), 0),
      'outbound_messages', coalesce(sum(coalesce(tj.outbound_messages, 0)), 0),
      'ai_outputs', coalesce(sum(coalesce(tj.ai_outputs, 0)), 0)
    ),
    'companies', coalesce(jsonb_agg(jsonb_build_object(
      'tenant_id', t.id,
      'company_name', t.name,
      'slug', t.slug,
      'messages', coalesce(tj.messages, 0),
      'inbound_messages', coalesce(tj.inbound_messages, 0),
      'outbound_messages', coalesce(tj.outbound_messages, 0),
      'ai_outputs', coalesce(tj.ai_outputs, 0),
      'channels', coalesce(tj.channels, '[]'::jsonb)
    ) order by t.created_at desc), '[]'::jsonb)
  ) into v_result
  from public.tenants t
  left join tenant_channels_json tj on tj.tenant_id = t.id;

  return coalesce(v_result, jsonb_build_object('period_days', v_days, 'totals', '{}'::jsonb, 'companies', '[]'::jsonb));
end;
$function$;

revoke all on function public.admin_platform_usage_by_tenant(integer) from public, anon;
grant execute on function public.admin_platform_usage_by_tenant(integer) to authenticated;
