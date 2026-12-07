create table if not exists public.integration_partner_exchange_items (
 id uuid primary key default gen_random_uuid(), partner_id uuid not null references public.integration_partners(id) on delete cascade,
 system_id uuid references public.integration_provider_systems(id) on delete set null,
 direction text not null check (direction in ('requested_from_partner','provided_by_sello')),
 title text not null, description text,
 status text not null default 'pending' check (status in ('pending','requested','received','provided','verified','blocked','not_applicable')),
 reference_url text, is_sensitive boolean not null default false, due_at timestamptz, completed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.integration_partner_exchange_items enable row level security;
revoke all on public.integration_partner_exchange_items from anon, authenticated;
create or replace function public.admin_list_integration_partners_v2()
returns table(partner_id uuid,legal_name text,brand_name text,website_url text,country text,contact_name text,contact_email text,contact_phone text,partnership_status text,notes text,created_at timestamptz,systems jsonb,exchange_items jsonb)
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 return query select p.id,p.legal_name,p.brand_name,p.website_url,p.country,p.contact_name,p.contact_email,p.contact_phone,p.partnership_status,p.notes,p.created_at,
 coalesce((select jsonb_agg(jsonb_build_object('system_id',s.id,'system_name',s.system_name,'category',s.category,'api_base_url',s.api_base_url,'api_version',s.api_version,'documentation_url',s.documentation_url,'auth_type',s.auth_type,'capabilities',s.capabilities,'api_received',s.api_received,'sandbox_available',s.sandbox_available,'webhook_supported',s.webhook_supported,'integration_status',s.integration_status,'last_tested_at',s.last_tested_at) order by s.created_at desc) from public.integration_provider_systems s where s.partner_id=p.id),'[]'::jsonb),
 coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'system_id',e.system_id,'direction',e.direction,'title',e.title,'description',e.description,'status',e.status,'reference_url',e.reference_url,'is_sensitive',e.is_sensitive,'due_at',e.due_at,'completed_at',e.completed_at) order by e.created_at) from public.integration_partner_exchange_items e where e.partner_id=p.id),'[]'::jsonb)
 from public.integration_partners p order by p.created_at desc;
end; $$;
create or replace function public.admin_seed_partner_exchange_checklist(p_partner_id uuid)
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_count integer;
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if not exists(select 1 from public.integration_partners where id=p_partner_id) then raise exception 'partner_not_found'; end if;
 if exists(select 1 from public.integration_partner_exchange_items where partner_id=p_partner_id) then return 0; end if;
 insert into public.integration_partner_exchange_items(partner_id,direction,title,description,status) values
 (p_partner_id,'requested_from_partner','توثيق API الرسمي','رابط OpenAPI/Swagger أو مستندات REST/GraphQL الرسمية','requested'),
 (p_partner_id,'requested_from_partner','بيئة Sandbox وبيانات اختبار','حساب تجريبي وبيانات وهمية للاختبار دون بيانات عملاء حقيقية','requested'),
 (p_partner_id,'requested_from_partner','طريقة المصادقة والصلاحيات','OAuth2 أو API Key أو غيرها مع نطاقات القراءة المسموحة','requested'),
 (p_partner_id,'requested_from_partner','واجهات الأصناف والأسعار','نقاط الوصول وحقول البيانات وحدود الطلبات','requested'),
 (p_partner_id,'requested_from_partner','واجهات المخزون والتوفر','قراءة أرصدة المخزون والفروع وتاريخ التحديث','requested'),
 (p_partner_id,'requested_from_partner','Webhooks وسلوك التحديث','الأحداث المدعومة والتوقيع وإعادة المحاولة إن وجدت','requested'),
 (p_partner_id,'requested_from_partner','جهة الاتصال التقنية','اسم المطور المسؤول وبريد الدعم وقناة تصعيد الأعطال','requested'),
 (p_partner_id,'provided_by_sello','دليل Sello Integration API','شرح المعمارية والمصادقة ونموذج التكامل متعدد الشركات','pending'),
 (p_partner_id,'provided_by_sello','معرّف الشريك وبيئة المطور','إصدار بيانات تعريف غير سرية وبيئة اختبار مخصصة','pending'),
 (p_partner_id,'provided_by_sello','مواصفات OAuth وConnect to Sello','تدفق موافقة مالك الشركة وربط حسابه بالنظام المحاسبي','pending'),
 (p_partner_id,'provided_by_sello','دليل Webhooks','الأحداث وعناوين الاستقبال والتحقق من التوقيع','pending'),
 (p_partner_id,'provided_by_sello','SDK وأمثلة برمجية','أمثلة للاتصال وتبادل البيانات ومعالجة الأخطاء','pending'),
 (p_partner_id,'provided_by_sello','شعار الشريك ومواد الإطلاق','أصول دليل الشركاء وإعلان التكامل بعد الاعتماد','pending');
 get diagnostics v_count = row_count; return v_count;
end; $$;
create or replace function public.admin_add_partner_exchange_item(p_partner_id uuid,p_direction text,p_title text,p_description text default null,p_system_id uuid default null,p_reference_url text default null,p_is_sensitive boolean default false)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_id uuid;
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if p_direction not in ('requested_from_partner','provided_by_sello') then raise exception 'invalid_direction'; end if;
 if nullif(trim(p_title),'') is null then raise exception 'title_required'; end if;
 if p_is_sensitive then raise exception 'secrets_must_not_be_stored_as_exchange_items'; end if;
 if not exists(select 1 from public.integration_partners where id=p_partner_id) then raise exception 'partner_not_found'; end if;
 insert into public.integration_partner_exchange_items(partner_id,system_id,direction,title,description,reference_url,is_sensitive)
 values(p_partner_id,p_system_id,p_direction,trim(p_title),nullif(trim(p_description),''),nullif(trim(p_reference_url),''),false) returning id into v_id; return v_id;
end; $$;
create or replace function public.admin_update_partner_exchange_item(p_item_id uuid,p_status text,p_reference_url text default null)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.current_user_is_platform_admin(),false) then raise exception 'not_authorized'; end if;
 if p_status not in ('pending','requested','received','provided','verified','blocked','not_applicable') then raise exception 'invalid_status'; end if;
 update public.integration_partner_exchange_items set status=p_status,reference_url=coalesce(nullif(trim(p_reference_url),''),reference_url),completed_at=case when p_status in ('received','provided','verified','not_applicable') then now() else null end,updated_at=now() where id=p_item_id;
 return found;
end; $$;
revoke all on function public.admin_list_integration_partners_v2() from public,anon,authenticated;
revoke all on function public.admin_seed_partner_exchange_checklist(uuid) from public,anon,authenticated;
revoke all on function public.admin_add_partner_exchange_item(uuid,text,text,text,uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.admin_update_partner_exchange_item(uuid,text,text) from public,anon,authenticated;
grant execute on function public.admin_list_integration_partners_v2() to authenticated,service_role;
grant execute on function public.admin_seed_partner_exchange_checklist(uuid) to authenticated,service_role;
grant execute on function public.admin_add_partner_exchange_item(uuid,text,text,text,uuid,text,boolean) to authenticated,service_role;
grant execute on function public.admin_update_partner_exchange_item(uuid,text,text) to authenticated,service_role;
