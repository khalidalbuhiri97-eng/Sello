-- Sello Phase 2: additive invoice, knowledge-base and quota foundation.
-- Existing tables and data are preserved. Safe to re-run.

alter table public.tenants
  add column if not exists industry text not null default 'general',
  add column if not exists sales_persona text not null default '',
  add column if not exists tone text not null default 'professional',
  add column if not exists payment_terms text not null default '',
  add column if not exists delivery_terms text not null default '',
  add column if not exists default_tax_percent numeric(7,4) not null default 0;
alter table public.leads add column if not exists intent text, add column if not exists lead_score smallint not null default 0;
alter table public.quotes
  add column if not exists tax_percent numeric(7,4) not null default 0,
  add column if not exists tax_amount numeric(14,2) not null default 0,
  add column if not exists idempotency_key text;

alter table public.tenant_members drop constraint if exists tenant_members_role_check;
alter table public.tenant_members add constraint tenant_members_role_check
  check (role = any (array['owner','admin','accountant','sales','manager','agent','viewer']::text[]));
alter table public.leads drop constraint if exists leads_stage_check;
alter table public.leads add constraint leads_stage_check
  check (stage = any (array['new','discovery','contacted','qualified','quoted','negotiating','won','lost']::text[]));
alter table public.leads drop constraint if exists leads_lead_score_check;
alter table public.leads add constraint leads_lead_score_check check (lead_score between 0 and 100);
alter table public.quotes drop constraint if exists quotes_tax_percent_check;
alter table public.quotes add constraint quotes_tax_percent_check check (tax_percent between 0 and 100);
alter table public.quotes drop constraint if exists quotes_tax_amount_check;
alter table public.quotes add constraint quotes_tax_amount_check check (tax_amount >= 0);

create table if not exists public.knowledge_base (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 title text not null, content text not null, source_type text not null default 'manual',
 metadata jsonb not null default '{}'::jsonb, is_active boolean not null default true,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint knowledge_base_source_type_check check (source_type in ('manual','file','url','faq','policy'))
);
create index if not exists knowledge_base_tenant_active_idx on public.knowledge_base(tenant_id,is_active,created_at desc);

create table if not exists public.invoices (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 invoice_number text, supplier_name text, issue_date date, currency_code char(3) not null default 'USD',
 subtotal numeric(14,2) not null default 0, tax_amount numeric(14,2) not null default 0,
 discount_amount numeric(14,2) not null default 0, total numeric(14,2) not null default 0,
 status text not null default 'processing', source text not null default 'upload', source_file_path text,
 fingerprint text, idempotency_key text, extracted_data jsonb not null default '{}'::jsonb,
 confidence numeric(5,4), overall_confidence numeric(5,4), unclear_fields text[] not null default '{}'::text[],
 math_audit jsonb not null default '{}'::jsonb, needs_human_review boolean not null default false,
 review_notes text, created_by uuid references auth.users(id) on delete set null,
 reviewed_by uuid references auth.users(id) on delete set null, reviewed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint invoices_status_check check (status in ('processing','extracted','review_required','approved','rejected','failed')),
 constraint invoices_source_check check (source in ('upload','whatsapp','api')),
 constraint invoices_amounts_check check (subtotal >= 0 and tax_amount >= 0 and discount_amount >= 0 and total >= 0),
 constraint invoices_confidence_check check ((confidence is null or confidence between 0 and 1) and (overall_confidence is null or overall_confidence between 0 and 1)),
 constraint invoices_id_tenant_id_key unique(id,tenant_id)
);
create unique index if not exists invoices_tenant_fingerprint_uidx on public.invoices(tenant_id,fingerprint) where fingerprint is not null;
create unique index if not exists invoices_tenant_idempotency_uidx on public.invoices(tenant_id,idempotency_key) where idempotency_key is not null;
create index if not exists invoices_tenant_created_idx on public.invoices(tenant_id,created_at desc);
create index if not exists invoices_review_queue_idx on public.invoices(tenant_id,needs_human_review,created_at desc);

create table if not exists public.invoice_items (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 invoice_id uuid not null, description text not null, sku text, quantity numeric(14,4) not null default 1,
 unit_price numeric(14,4) not null default 0, line_total numeric(14,2) not null default 0,
 confidence numeric(5,4), unclear_fields text[] not null default '{}'::text[], created_at timestamptz not null default now(),
 constraint invoice_items_quantity_check check (quantity > 0),
 constraint invoice_items_prices_check check (unit_price >= 0 and line_total >= 0),
 constraint invoice_items_confidence_check check (confidence is null or confidence between 0 and 1),
 constraint invoice_items_invoice_tenant_fk foreign key(invoice_id,tenant_id) references public.invoices(id,tenant_id) on delete cascade
);
create index if not exists invoice_items_invoice_idx on public.invoice_items(tenant_id,invoice_id);

create table if not exists public.tenant_quotas (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 period_start date not null, period_end date not null, ai_messages_limit integer not null default 100,
 ai_messages_used integer not null default 0, ai_messages_reserved integer not null default 0,
 updated_at timestamptz not null default now(),
 constraint tenant_quotas_period_check check (period_end > period_start),
 constraint tenant_quotas_limit_check check (ai_messages_limit >= 0),
 constraint tenant_quotas_used_check check (ai_messages_used >= 0 and ai_messages_reserved >= 0),
 constraint tenant_quotas_tenant_period_key unique(tenant_id,period_start)
);
create index if not exists tenant_quotas_tenant_period_idx on public.tenant_quotas(tenant_id,period_start desc);

create table if not exists private.idempotency_records (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 event_type text not null, idempotency_key text not null, units integer not null default 1,
 period_start date not null, status text not null default 'processing', result jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint idempotency_records_units_check check (units > 0),
 constraint idempotency_records_status_check check (status in ('processing','completed','failed')),
 constraint idempotency_records_tenant_event_key unique(tenant_id,event_type,idempotency_key)
);
create index if not exists idempotency_records_status_idx on private.idempotency_records(status,updated_at);

alter table public.knowledge_base enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.tenant_quotas enable row level security;
alter table private.idempotency_records enable row level security;
grant select,insert,update,delete on public.knowledge_base,public.invoices,public.invoice_items to authenticated;
grant select on public.tenant_quotas to authenticated;
grant all on public.knowledge_base,public.invoices,public.invoice_items,public.tenant_quotas to service_role;
revoke all on private.idempotency_records from public,anon,authenticated;
grant all on private.idempotency_records to service_role;

drop policy if exists knowledge_base_member_read on public.knowledge_base;
create policy knowledge_base_member_read on public.knowledge_base for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists knowledge_base_admin_write on public.knowledge_base;
create policy knowledge_base_admin_write on public.knowledge_base for all to authenticated
 using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]))
 with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
drop policy if exists invoices_member_read on public.invoices;
create policy invoices_member_read on public.invoices for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists invoices_accounting_write on public.invoices;
create policy invoices_accounting_write on public.invoices for all to authenticated
 using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]))
 with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
drop policy if exists invoice_items_member_read on public.invoice_items;
create policy invoice_items_member_read on public.invoice_items for select to authenticated using (private.is_tenant_member(tenant_id));
drop policy if exists invoice_items_accounting_write on public.invoice_items;
create policy invoice_items_accounting_write on public.invoice_items for all to authenticated
 using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]))
 with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
drop policy if exists tenant_quotas_admin_read on public.tenant_quotas;
create policy tenant_quotas_admin_read on public.tenant_quotas for select to authenticated
 using (private.has_tenant_role(tenant_id,array['owner','admin','manager']::text[]));

create or replace function public.create_tenant_with_owner(p_name text,p_slug text,p_currency_code char(3) default 'USD')
returns uuid language sql security invoker set search_path=pg_catalog,public
as $$ select public.create_tenant_and_owner(p_name,p_slug,p_currency_code); $$;
revoke all on function public.create_tenant_with_owner(text,text,char) from public,anon;
grant execute on function public.create_tenant_with_owner(text,text,char) to authenticated;

create or replace function public.check_and_consume_quota(
 p_tenant_id uuid,p_event_type text,p_idempotency_key text,p_units integer default 1
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,private as $$
declare
 v_period_start date := date_trunc('month',now())::date;
 v_period_end date := (date_trunc('month',now()) + interval '1 month')::date;
 v_limit integer; v_used integer; v_reserved integer;
 v_existing private.idempotency_records%rowtype; v_inserted uuid;
begin
 if p_tenant_id is null or p_event_type not in ('ai_message','invoice_extract') or
    p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 200 or
    p_units is null or p_units < 1 or p_units > 100 then
  raise exception 'invalid quota reservation parameters' using errcode='22023';
 end if;
 select coalesce(sp.monthly_ai_messages,100) into v_limit
 from public.tenant_subscriptions ts left join public.subscription_plans sp on sp.code=ts.plan_code
 where ts.tenant_id=p_tenant_id order by ts.created_at desc limit 1;
 if v_limit is null then select coalesce(monthly_ai_messages,100) into v_limit from public.subscription_plans where code='free'; end if;
 v_limit := coalesce(v_limit,100);
 insert into public.tenant_quotas(tenant_id,period_start,period_end,ai_messages_limit)
 values(p_tenant_id,v_period_start,v_period_end,v_limit) on conflict(tenant_id,period_start) do nothing;
 select ai_messages_limit,ai_messages_used,ai_messages_reserved into v_limit,v_used,v_reserved
 from public.tenant_quotas where tenant_id=p_tenant_id and period_start=v_period_start for update;
 select * into v_existing from private.idempotency_records
 where tenant_id=p_tenant_id and event_type=p_event_type and idempotency_key=p_idempotency_key for update;
 if found and v_existing.status in ('processing','completed') then
  return jsonb_build_object('allowed',false,'duplicate',true,'status',v_existing.status,'used',v_used,'reserved',v_reserved,'limit',v_limit);
 end if;
 if v_used + v_reserved + p_units > v_limit then
  return jsonb_build_object('allowed',false,'duplicate',false,'reason','quota_exceeded','used',v_used,'reserved',v_reserved,'limit',v_limit);
 end if;
 if found then
  update private.idempotency_records set status='processing',units=p_units,period_start=v_period_start,updated_at=now(),result='{}'::jsonb where id=v_existing.id;
 else
  insert into private.idempotency_records(tenant_id,event_type,idempotency_key,units,period_start,status)
  values(p_tenant_id,p_event_type,p_idempotency_key,p_units,v_period_start,'processing')
  on conflict(tenant_id,event_type,idempotency_key) do nothing returning id into v_inserted;
  if v_inserted is null then
   select * into v_existing from private.idempotency_records where tenant_id=p_tenant_id and event_type=p_event_type and idempotency_key=p_idempotency_key;
   return jsonb_build_object('allowed',false,'duplicate',true,'status',v_existing.status,'used',v_used,'reserved',v_reserved,'limit',v_limit);
  end if;
 end if;
 update public.tenant_quotas set ai_messages_reserved=ai_messages_reserved+p_units,updated_at=now()
 where tenant_id=p_tenant_id and period_start=v_period_start;
 return jsonb_build_object('allowed',true,'duplicate',false,'status','processing','period_start',v_period_start,'used',v_used,'reserved',v_reserved+p_units,'limit',v_limit);
end; $$;

create or replace function public.finalize_quota_usage(
 p_tenant_id uuid,p_event_type text,p_idempotency_key text,p_success boolean,p_result jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,private as $$
declare v_record private.idempotency_records%rowtype;
begin
 select * into v_record from private.idempotency_records
 where tenant_id=p_tenant_id and event_type=p_event_type and idempotency_key=p_idempotency_key for update;
 if not found then return jsonb_build_object('ok',false,'reason','reservation_not_found'); end if;
 if v_record.status <> 'processing' then return jsonb_build_object('ok',true,'duplicate',true,'status',v_record.status); end if;
 update public.tenant_quotas
 set ai_messages_reserved=greatest(0,ai_messages_reserved-v_record.units),
     ai_messages_used=ai_messages_used+case when p_success then v_record.units else 0 end,updated_at=now()
 where tenant_id=p_tenant_id and period_start=v_record.period_start;
 update private.idempotency_records
 set status=case when p_success then 'completed' else 'failed' end,result=coalesce(p_result,'{}'::jsonb),updated_at=now()
 where id=v_record.id;
 return jsonb_build_object('ok',true,'duplicate',false,'status',case when p_success then 'completed' else 'failed' end);
end; $$;
revoke all on function public.check_and_consume_quota(uuid,text,text,integer) from public,anon,authenticated;
revoke all on function public.finalize_quota_usage(uuid,text,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.check_and_consume_quota(uuid,text,text,integer) to service_role;
grant execute on function public.finalize_quota_usage(uuid,text,text,boolean,jsonb) to service_role;

drop trigger if exists set_updated_at on public.knowledge_base;
create trigger set_updated_at before update on public.knowledge_base for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.invoices;
create trigger set_updated_at before update on public.invoices for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.tenant_quotas;
create trigger set_updated_at before update on public.tenant_quotas for each row execute function public.set_updated_at();

-- Private invoice storage. Tenant UUID is the first folder segment:
-- <tenant_id>/<invoice_id>/<filename>
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sello-invoices','sello-invoices',false,20971520,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do nothing;

drop policy if exists sello_invoice_files_member_read on storage.objects;
create policy sello_invoice_files_member_read on storage.objects
for select to authenticated
using (bucket_id='sello-invoices' and private.is_tenant_member(((storage.foldername(name))[1])::uuid));

drop policy if exists sello_invoice_files_accounting_insert on storage.objects;
create policy sello_invoice_files_accounting_insert on storage.objects
for insert to authenticated
with check (bucket_id='sello-invoices' and private.has_tenant_role(((storage.foldername(name))[1])::uuid,array['owner','admin','accountant']::text[]));

drop policy if exists sello_invoice_files_accounting_update on storage.objects;
create policy sello_invoice_files_accounting_update on storage.objects
for update to authenticated
using (bucket_id='sello-invoices' and private.has_tenant_role(((storage.foldername(name))[1])::uuid,array['owner','admin','accountant']::text[]))
with check (bucket_id='sello-invoices' and private.has_tenant_role(((storage.foldername(name))[1])::uuid,array['owner','admin','accountant']::text[]));

drop policy if exists sello_invoice_files_accounting_delete on storage.objects;
create policy sello_invoice_files_accounting_delete on storage.objects
for delete to authenticated
using (bucket_id='sello-invoices' and private.has_tenant_role(((storage.foldername(name))[1])::uuid,array['owner','admin','accountant']::text[]));

-- Provider event and quote idempotency; existing non-null identifiers remain unique per tenant.
create unique index if not exists messages_tenant_provider_message_uidx
 on public.messages(tenant_id,provider_message_id) where provider_message_id is not null;
create unique index if not exists quotes_tenant_idempotency_uidx
 on public.quotes(tenant_id,idempotency_key) where idempotency_key is not null;

-- Service-role-only quote transaction. The server owns all arithmetic and catalog lookups.
create or replace function public.create_quote_for_agent(
 p_tenant_id uuid,p_lead_id uuid,p_items jsonb,p_requested_discount_percent numeric default 0,
 p_notes text default null,p_idempotency_key text default null
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,private as $$
declare
 v_tenant public.tenants%rowtype; v_quote_id uuid; v_quote_number bigint;
 v_subtotal numeric(14,2); v_discount_percent numeric(7,4); v_discount numeric(14,2);
 v_tax numeric(14,2); v_total numeric(14,2); v_tax_percent numeric(7,4); v_existing public.quotes%rowtype;
begin
 if current_user not in ('service_role','postgres') then raise exception 'service role required' using errcode='42501'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'items must be a non-empty array'; end if;
 if p_requested_discount_percent is null or p_requested_discount_percent not between 0 and 100 then raise exception 'discount must be between 0 and 100'; end if;
 if p_idempotency_key is not null then
  select * into v_existing from public.quotes where tenant_id=p_tenant_id and idempotency_key=p_idempotency_key;
  if found then return jsonb_build_object('quote_id',v_existing.id,'quote_number',v_existing.quote_number,
   'subtotal',v_existing.subtotal,'discount_amount',v_existing.discount_amount,'tax_amount',v_existing.tax_amount,
   'total',v_existing.total,'currency_code',v_existing.currency_code,'duplicate',true,
   'escalation_required',v_existing.requested_discount_percent>v_existing.applied_discount_percent); end if;
 end if;
 select * into v_tenant from public.tenants where id=p_tenant_id and is_active for update;
 if not found then raise exception 'tenant not found or inactive'; end if;
 if not exists(select 1 from public.leads where id=p_lead_id and tenant_id=p_tenant_id) then raise exception 'lead not found in tenant'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) where product_id is null or quantity is null or quantity<=0) then raise exception 'each item requires product_id and positive quantity'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) group by product_id having count(*)>1) then raise exception 'duplicate product_id'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric)
  left join public.catalog_items c on c.id=x.product_id and c.tenant_id=p_tenant_id and c.is_available where c.id is null) then raise exception 'unavailable or cross-tenant product'; end if;
 select round(sum(c.unit_price*x.quantity),2) into v_subtotal
 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric)
 join public.catalog_items c on c.id=x.product_id and c.tenant_id=p_tenant_id and c.is_available;
 v_discount_percent:=least(p_requested_discount_percent,v_tenant.max_discount_percent);
 v_discount:=round(v_subtotal*v_discount_percent/100,2);
 v_tax_percent:=coalesce(v_tenant.default_tax_percent,0);
 v_tax:=round((v_subtotal-v_discount)*v_tax_percent/100,2);
 v_total:=v_subtotal-v_discount+v_tax;
 insert into public.quotes(tenant_id,lead_id,currency_code,subtotal,requested_discount_percent,
  applied_discount_percent,discount_amount,tax_percent,tax_amount,total,notes,created_by,idempotency_key)
 values(p_tenant_id,p_lead_id,v_tenant.currency_code,v_subtotal,p_requested_discount_percent,
  v_discount_percent,v_discount,v_tax_percent,v_tax,v_total,p_notes,null,p_idempotency_key)
 returning id,quote_number into v_quote_id,v_quote_number;
 insert into public.quote_items(tenant_id,quote_id,catalog_item_id,item_name,sku,quantity,unit_price,line_total)
 select p_tenant_id,v_quote_id,c.id,c.name,c.sku,x.quantity,c.unit_price,round(c.unit_price*x.quantity,2)
 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric)
 join public.catalog_items c on c.id=x.product_id and c.tenant_id=p_tenant_id and c.is_available;
 if p_requested_discount_percent>v_tenant.max_discount_percent then
  update public.leads set stage='negotiating',updated_at=now() where id=p_lead_id and tenant_id=p_tenant_id;
  update public.conversations set is_human_takeover=true,takeover_at=now(),updated_at=now()
  where tenant_id=p_tenant_id and lead_id=p_lead_id and status='open';
 end if;
 return jsonb_build_object('quote_id',v_quote_id,'quote_number',v_quote_number,'tenant_id',p_tenant_id,
  'lead_id',p_lead_id,'currency_code',v_tenant.currency_code,'subtotal',v_subtotal,
  'requested_discount_percent',p_requested_discount_percent,'applied_discount_percent',v_discount_percent,
  'discount_amount',v_discount,'tax_percent',v_tax_percent,'tax_amount',v_tax,'total',v_total,
  'duplicate',false,'escalation_required',p_requested_discount_percent>v_tenant.max_discount_percent);
end; $$;
revoke all on function public.create_quote_for_agent(uuid,uuid,jsonb,numeric,text,text) from public,anon,authenticated;
grant execute on function public.create_quote_for_agent(uuid,uuid,jsonb,numeric,text,text) to service_role;

-- Keep read access separate from accounting write policies to avoid permissive SELECT overlap.
drop policy if exists invoices_accounting_write on public.invoices;
create policy invoices_accounting_insert on public.invoices for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
create policy invoices_accounting_update on public.invoices for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]))
with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
create policy invoices_accounting_delete on public.invoices for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));

drop policy if exists invoice_items_accounting_write on public.invoice_items;
create policy invoice_items_accounting_insert on public.invoice_items for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
create policy invoice_items_accounting_update on public.invoice_items for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]))
with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
create policy invoice_items_accounting_delete on public.invoice_items for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));

drop policy if exists knowledge_base_admin_write on public.knowledge_base;
create policy knowledge_base_admin_insert on public.knowledge_base for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
create policy knowledge_base_admin_update on public.knowledge_base for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]))
with check (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));
create policy knowledge_base_admin_delete on public.knowledge_base for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin','accountant']::text[]));

-- Credential writes now go through the authenticated tenant-whatsapp-config Edge Function.
revoke execute on function public.set_whatsapp_credentials(uuid,uuid,text) from authenticated;

-- Edge Functions use the private credential and idempotency tables through the service role only.
grant usage on schema private to service_role;

-- Remove overlapping SELECT policies from the pre-existing member and subscription managers.
drop policy if exists members_manage on public.tenant_members;
create policy members_insert_manage on public.tenant_members for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin']::text[]));
create policy members_update_manage on public.tenant_members for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin']::text[]))
with check (private.has_tenant_role(tenant_id,array['owner','admin']::text[]));
create policy members_delete_manage on public.tenant_members for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin']::text[]));

drop policy if exists tenant_subscription_manage on public.tenant_subscriptions;
create policy tenant_subscription_insert_manage on public.tenant_subscriptions for insert to authenticated
with check (private.has_tenant_role(tenant_id,array['owner','admin']::text[]));
create policy tenant_subscription_update_manage on public.tenant_subscriptions for update to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin']::text[]))
with check (private.has_tenant_role(tenant_id,array['owner','admin']::text[]));
create policy tenant_subscription_delete_manage on public.tenant_subscriptions for delete to authenticated
using (private.has_tenant_role(tenant_id,array['owner','admin']::text[]));

-- Include discovery leads in the automatic quoted-stage transition.
create or replace function public.advance_lead_when_quoted()
returns trigger
language plpgsql
set search_path=pg_catalog,public
as $$
begin
  update public.leads
     set stage='quoted',updated_at=now()
   where id=new.lead_id and tenant_id=new.tenant_id
     and stage in ('new','discovery','contacted','qualified');
  return new;
end;
$$;
