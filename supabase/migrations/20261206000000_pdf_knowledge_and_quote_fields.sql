-- Allow quote-specific dynamic fields and expose stored PDF paths to the AI knowledge lookup.
alter table public.tenant_custom_field_definitions
  drop constraint if exists tenant_custom_field_definitions_applies_to_check;

alter table public.tenant_custom_field_definitions
  add constraint tenant_custom_field_definitions_applies_to_check
  check (applies_to = any (array['catalog'::text,'lead'::text,'both'::text,'quote'::text]));

create or replace function public.search_tenant_knowledge(
  p_tenant_id uuid,
  p_query text,
  p_limit integer default 12
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare result jsonb;
begin
  if p_limit < 1 or p_limit > 30 then
    raise exception 'invalid limit';
  end if;

  select jsonb_build_object(
    'catalog', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select id,title,category,description,item_type,sku,price,currency_code,availability,keywords,custom_attributes
        from public.tenant_catalog_items
        where tenant_id=p_tenant_id and is_active
          and (p_query is null or p_query='' or title ilike '%'||p_query||'%' or description ilike '%'||p_query||'%' or category ilike '%'||p_query||'%' or exists(select 1 from unnest(keywords) k where k ilike '%'||p_query||'%'))
        order by title limit p_limit
      ) x
    ),'[]'::jsonb),
    'legacy_catalog', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select id,name,description,item_type,unit,unit_price,currency_code,category,keywords,custom_attributes,metadata
        from public.catalog_items
        where tenant_id=p_tenant_id and is_available
          and (p_query is null or p_query='' or name ilike '%'||p_query||'%' or description ilike '%'||p_query||'%' or category ilike '%'||p_query||'%' or exists(select 1 from unnest(keywords) k where k ilike '%'||p_query||'%'))
        order by name limit p_limit
      ) x
    ),'[]'::jsonb),
    'training_docs', coalesce((
      select jsonb_agg(to_jsonb(x)) from (
        select id,title,document_type,content,storage_path,metadata
        from public.tenant_training_docs
        where tenant_id=p_tenant_id and is_active
          and (p_query is null or p_query='' or title ilike '%'||p_query||'%' or content ilike '%'||p_query||'%')
        order by updated_at desc limit p_limit
      ) x
    ),'[]'::jsonb),
    'knowledge_base', coalesce((
      select jsonb_agg(jsonb_build_object('title',title,'content',content,'source_type',source_type))
      from public.knowledge_base
      where tenant_id=p_tenant_id and is_active
        and (p_query is null or p_query='' or title ilike '%'||p_query||'%' or content ilike '%'||p_query||'%')
    ),'[]'::jsonb),
    'field_definitions', coalesce((
      select jsonb_agg(jsonb_build_object('field_label',field_label,'field_key',field_key,'field_purpose',field_purpose,'field_type',field_type,'applies_to',applies_to))
      from public.tenant_custom_field_definitions
      where tenant_id=p_tenant_id and is_active
    ),'[]'::jsonb)
  ) into result;

  return result;
end;
$function$;
