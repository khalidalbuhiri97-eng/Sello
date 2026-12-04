-- Sello multi-tenant WhatsApp sales schema (Supabase / PostgreSQL 17)
-- Applied to project gwqlloozuibjlzgmzabb on 2026-12-04.
create schema if not exists private;

create table if not exists public.tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(btrim(name)) between 2 and 160),
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 currency_code char(3) not null default 'USD',
 max_discount_percent numeric(5,2) not null default 0 check(max_discount_percent between 0 and 100),
 reply_style text not null default 'professional' check(reply_style in ('professional','friendly','concise','formal','custom')),
 custom_reply_instructions text, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.tenant_members (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'agent' check(role in ('owner','admin','manager','agent','viewer')),
 created_at timestamptz not null default now(), primary key(tenant_id,user_id)
);
create index if not exists tenant_members_user_idx on public.tenant_members(user_id);
create table if not exists public.whatsapp_channels (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 whatsapp_phone_id text not null, display_phone_number text, verified_name text, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,whatsapp_phone_id), unique(id,tenant_id)
);
create table if not exists private.whatsapp_credentials (
 channel_id uuid primary key references public.whatsapp_channels(id) on delete cascade,
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 whatsapp_access_token text not null check(length(whatsapp_access_token)>0),
 updated_at timestamptz not null default now(),
 foreign key(channel_id,tenant_id) references public.whatsapp_channels(id,tenant_id) on delete cascade
);
alter table private.whatsapp_credentials enable row level security;
revoke all on schema private from public,anon,authenticated;
revoke all on private.whatsapp_credentials from public,anon,authenticated;

create table if not exists public.catalog_items (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 sku text, name text not null check(length(btrim(name))>0), description text,
 item_type text not null default 'product' check(item_type in ('product','service')),
 unit text not null default 'unit', unit_price numeric(14,2) not null check(unit_price>=0),
 currency_code char(3) not null default 'USD', is_available boolean not null default true,
 metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(tenant_id,sku), unique(id,tenant_id)
);
create index if not exists catalog_items_tenant_available_idx on public.catalog_items(tenant_id,is_available);
create table if not exists public.leads (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 full_name text, phone_e164 text not null, email text, source text not null default 'whatsapp',
 stage text not null default 'new' check(stage in ('new','contacted','qualified','quoted','won','lost')),
 notes text, assigned_to uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(tenant_id,phone_e164), unique(id,tenant_id)
);
create index if not exists leads_tenant_stage_idx on public.leads(tenant_id,stage,created_at desc);
create table if not exists public.conversations (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 lead_id uuid not null, channel_id uuid, status text not null default 'open' check(status in ('open','closed','archived')),
 is_human_takeover boolean not null default false, takeover_by uuid references auth.users(id) on delete set null,
 takeover_at timestamptz, last_message_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(lead_id,tenant_id) references public.leads(id,tenant_id) on delete cascade,
 foreign key(channel_id,tenant_id) references public.whatsapp_channels(id,tenant_id) on delete restrict,
 unique(id,tenant_id)
);
create index if not exists conversations_tenant_lead_idx on public.conversations(tenant_id,lead_id,last_message_at desc);
create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 conversation_id uuid not null, lead_id uuid not null,
 direction text not null check(direction in ('inbound','outbound')),
 sender_type text not null check(sender_type in ('customer','agent','human','system')),
 body text, provider_message_id text, status text not null default 'received'
 check(status in ('received','queued','sent','delivered','read','failed')),
 payload jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 foreign key(conversation_id,tenant_id) references public.conversations(id,tenant_id) on delete cascade,
 foreign key(lead_id,tenant_id) references public.leads(id,tenant_id) on delete cascade,
 unique(tenant_id,provider_message_id)
);
create index if not exists messages_conversation_created_idx on public.messages(tenant_id,conversation_id,created_at desc);
create table if not exists public.quotes (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 lead_id uuid not null, quote_number bigint generated always as identity,
 status text not null default 'draft' check(status in ('draft','sent','accepted','rejected','expired','cancelled')),
 currency_code char(3) not null, subtotal numeric(14,2) not null check(subtotal>=0),
 requested_discount_percent numeric(5,2) not null check(requested_discount_percent between 0 and 100),
 applied_discount_percent numeric(5,2) not null check(applied_discount_percent between 0 and 100),
 discount_amount numeric(14,2) not null check(discount_amount>=0), total numeric(14,2) not null check(total>=0),
 notes text, valid_until timestamptz, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(lead_id,tenant_id) references public.leads(id,tenant_id) on delete cascade,
 unique(tenant_id,quote_number), unique(id,tenant_id)
);
create index if not exists quotes_tenant_lead_created_idx on public.quotes(tenant_id,lead_id,created_at desc);
create table if not exists public.quote_items (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 quote_id uuid not null, catalog_item_id uuid, item_name text not null, sku text,
 quantity numeric(12,3) not null check(quantity>0), unit_price numeric(14,2) not null check(unit_price>=0),
 line_total numeric(14,2) not null check(line_total>=0), created_at timestamptz not null default now(),
 foreign key(quote_id,tenant_id) references public.quotes(id,tenant_id) on delete cascade,
 foreign key(catalog_item_id,tenant_id) references public.catalog_items(id,tenant_id) on delete restrict
);
create index if not exists quote_items_quote_idx on public.quote_items(tenant_id,quote_id);

create or replace function public.set_updated_at() returns trigger language plpgsql set search_path=pg_catalog as $$
begin new.updated_at:=now(); return new; end; $$;
do $$ declare t text; begin
 foreach t in array array['tenants','whatsapp_channels','catalog_items','leads','conversations','quotes'] loop
 execute format('drop trigger if exists set_updated_at on public.%I',t);
 execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',t);
 end loop;
end $$;
create or replace function public.touch_conversation_from_message() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin update public.conversations set last_message_at=new.created_at,updated_at=now()
 where id=new.conversation_id and tenant_id=new.tenant_id; return new; end; $$;
drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages for each row execute function public.touch_conversation_from_message();
create or replace function public.advance_lead_when_quoted() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin update public.leads set stage='quoted',updated_at=now() where id=new.lead_id and tenant_id=new.tenant_id and stage in ('new','contacted','qualified'); return new; end; $$;
drop trigger if exists quotes_advance_lead on public.quotes;
create trigger quotes_advance_lead after insert on public.quotes for each row execute function public.advance_lead_when_quoted();

create or replace function private.is_tenant_member(p_tenant_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.tenant_members tm where tm.tenant_id=p_tenant_id and tm.user_id=(select auth.uid())); $$;
create or replace function private.has_tenant_role(p_tenant_id uuid,p_roles text[]) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.tenant_members tm where tm.tenant_id=p_tenant_id and tm.user_id=(select auth.uid()) and tm.role=any(p_roles)); $$;
revoke all on function private.is_tenant_member(uuid) from public,anon;
revoke all on function private.has_tenant_role(uuid,text[]) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.is_tenant_member(uuid),private.has_tenant_role(uuid,text[]) to authenticated;

alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.whatsapp_channels enable row level security;
alter table public.catalog_items enable row level security;
alter table public.leads enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
create policy tenant_select on public.tenants for select to authenticated using(private.is_tenant_member(id));
create policy tenant_update on public.tenants for update to authenticated using(private.has_tenant_role(id,array['owner','admin'])) with check(private.has_tenant_role(id,array['owner','admin']));
create policy members_select on public.tenant_members for select to authenticated using(user_id=(select auth.uid()) or private.is_tenant_member(tenant_id));
create policy members_manage on public.tenant_members for all to authenticated using(private.has_tenant_role(tenant_id,array['owner','admin'])) with check(private.has_tenant_role(tenant_id,array['owner','admin']));
create policy tenant_member_all on public.whatsapp_channels for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
create policy tenant_member_all on public.catalog_items for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
create policy tenant_member_all on public.leads for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
create policy tenant_member_all on public.conversations for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
create policy tenant_member_all on public.messages for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
create policy tenant_member_all on public.quotes for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
create policy tenant_member_all on public.quote_items for all to authenticated using(private.is_tenant_member(tenant_id)) with check(private.is_tenant_member(tenant_id));
revoke all on public.tenants,public.tenant_members,public.whatsapp_channels,public.catalog_items,public.leads,public.conversations,public.messages,public.quotes,public.quote_items from anon;
grant select,insert,update,delete on public.tenants,public.tenant_members,public.whatsapp_channels,public.catalog_items,public.leads,public.conversations,public.messages,public.quotes,public.quote_items to authenticated,service_role;
grant usage,select on all sequences in schema public to authenticated,service_role;

create or replace function public.calculate_tenant_quote(p_tenant_id uuid,p_lead_id uuid,p_items jsonb,p_requested_discount_percent numeric default 0,p_notes text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,private as $$
declare cap numeric(5,2); cur char(3); applied numeric(5,2); sub numeric(14,2); disc numeric(14,2); tot numeric(14,2); qid uuid;
begin
 if auth.uid() is null or not private.is_tenant_member(p_tenant_id) then raise exception 'not authorized' using errcode='42501'; end if;
 if p_requested_discount_percent is null or p_requested_discount_percent not between 0 and 100 then raise exception 'invalid discount'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'items must be a non-empty array'; end if;
 if not exists(select 1 from public.leads where id=p_lead_id and tenant_id=p_tenant_id) then raise exception 'lead not found'; end if;
 select max_discount_percent,currency_code into cap,cur from public.tenants where id=p_tenant_id and is_active;
 if not found then raise exception 'tenant inactive or missing'; end if;
 applied:=least(p_requested_discount_percent,cap);
 if exists(select 1 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) where product_id is null or quantity is null or quantity<=0) then raise exception 'invalid item quantity'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) group by product_id having count(*)>1) then raise exception 'duplicate product'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) left join public.catalog_items c on c.id=x.product_id and c.tenant_id=p_tenant_id and c.is_available where c.id is null) then raise exception 'product unavailable or belongs to another tenant'; end if;
 select round(sum(c.unit_price*x.quantity),2) into sub from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) join public.catalog_items c on c.id=x.product_id and c.tenant_id=p_tenant_id and c.is_available;
 disc:=round(sub*applied/100,2); tot:=sub-disc;
 insert into public.quotes(tenant_id,lead_id,currency_code,subtotal,requested_discount_percent,applied_discount_percent,discount_amount,total,notes,created_by)
 values(p_tenant_id,p_lead_id,cur,sub,p_requested_discount_percent,applied,disc,tot,p_notes,auth.uid()) returning id into qid;
 insert into public.quote_items(tenant_id,quote_id,catalog_item_id,item_name,sku,quantity,unit_price,line_total)
 select p_tenant_id,qid,c.id,c.name,c.sku,x.quantity,c.unit_price,round(c.unit_price*x.quantity,2)
 from jsonb_to_recordset(p_items) x(product_id uuid,quantity numeric) join public.catalog_items c on c.id=x.product_id and c.tenant_id=p_tenant_id;
 return jsonb_build_object('quote_id',qid,'tenant_id',p_tenant_id,'lead_id',p_lead_id,'currency_code',cur,'subtotal',sub,'requested_discount_percent',p_requested_discount_percent,'applied_discount_percent',applied,'discount_amount',disc,'total',tot);
end; $$;

create or replace function public.toggle_human_handover(p_tenant_id uuid,p_conversation_id uuid,p_enable boolean)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,private as $$
declare v public.conversations%rowtype;
begin
 if auth.uid() is null or not private.is_tenant_member(p_tenant_id) then raise exception 'not authorized' using errcode='42501'; end if;
 update public.conversations set is_human_takeover=p_enable,takeover_by=case when p_enable then auth.uid() else null end,takeover_at=case when p_enable then now() else null end,updated_at=now()
 where id=p_conversation_id and tenant_id=p_tenant_id returning * into v;
 if not found then raise exception 'conversation not found'; end if;
 return jsonb_build_object('conversation_id',v.id,'is_human_takeover',v.is_human_takeover,'auto_reply_enabled',not v.is_human_takeover,'takeover_by',v.takeover_by,'takeover_at',v.takeover_at);
end; $$;

create or replace function public.get_tenant_agent_context(p_tenant_id uuid,p_lead_id uuid,p_message_limit integer default 30)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,private as $$
declare result jsonb;
begin
 if auth.uid() is null or not private.is_tenant_member(p_tenant_id) then raise exception 'not authorized' using errcode='42501'; end if;
 if p_message_limit not between 1 and 100 then raise exception 'message_limit must be 1..100'; end if;
 if not exists(select 1 from public.leads where id=p_lead_id and tenant_id=p_tenant_id) then raise exception 'lead not found'; end if;
 select jsonb_build_object('tenant',(select to_jsonb(t)-'created_at'-'updated_at' from public.tenants t where id=p_tenant_id),
 'lead',(select to_jsonb(l) from public.leads l where id=p_lead_id and tenant_id=p_tenant_id),
 'catalog',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'sku',c.sku,'name',c.name,'description',c.description,'item_type',c.item_type,'unit',c.unit,'unit_price',c.unit_price,'currency_code',c.currency_code) order by c.name) from public.catalog_items c where c.tenant_id=p_tenant_id and c.is_available),'[]'::jsonb),
 'conversations',coalesce((select jsonb_agg(jsonb_build_object('id',cv.id,'status',cv.status,'is_human_takeover',cv.is_human_takeover,'auto_reply_enabled',not cv.is_human_takeover,
 'messages',coalesce((select jsonb_agg(z.msg order by z.created_at) from (select jsonb_build_object('direction',m.direction,'sender_type',m.sender_type,'body',m.body,'status',m.status,'created_at',m.created_at) msg,m.created_at from public.messages m where m.tenant_id=p_tenant_id and m.conversation_id=cv.id order by m.created_at desc limit p_message_limit) z),'[]'::jsonb))
 order by cv.last_message_at desc nulls last) from public.conversations cv where cv.tenant_id=p_tenant_id and cv.lead_id=p_lead_id),'[]'::jsonb)) into result;
 return result;
end; $$;
revoke all on function public.calculate_tenant_quote(uuid,uuid,jsonb,numeric,text),public.toggle_human_handover(uuid,uuid,boolean),public.get_tenant_agent_context(uuid,uuid,integer) from public,anon;
grant execute on function public.calculate_tenant_quote(uuid,uuid,jsonb,numeric,text),public.toggle_human_handover(uuid,uuid,boolean),public.get_tenant_agent_context(uuid,uuid,integer) to authenticated,service_role;
