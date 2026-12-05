-- Sello tenant persona + Telegram alias layer (non-destructive)
alter table public.tenants add column if not exists bot_display_name text;
alter table public.tenants add column if not exists bot_agent_name text;
alter table public.tenants add column if not exists bot_role text;
alter table public.tenants add column if not exists brand_voice text;
alter table public.tenants add column if not exists bot_bg_url text;
alter table public.tenants add column if not exists theme_color text not null default '#087F5B';
alter table public.tenants add column if not exists raw_instructions text;
alter table public.tenants add column if not exists refined_prompt text;
alter table public.tenants add column if not exists telegram_store_code text;
alter table public.tenants add column if not exists logo_url text;
alter table public.tenants add column if not exists owner_phone text;

alter table public.conversations add column if not exists external_chat_id text;
alter table public.conversations add column if not exists channel text;
alter table public.conversations add column if not exists updated_at timestamptz not null default now();

create unique index if not exists tenants_telegram_store_code_uidx
  on public.tenants (lower(telegram_store_code))
  where telegram_store_code is not null;
create index if not exists conversations_tenant_external_chat_channel_idx
  on public.conversations (tenant_id, external_chat_id, channel_type, updated_at desc);
create index if not exists messages_tenant_conversation_created_idx
  on public.messages (tenant_id, conversation_id, created_at desc);

-- Seed persona on the already-existing "شركة نمو" tenant; keep store_code and old Telegram deep link intact.
update public.tenants
set bot_display_name = 'بوت شركة نمو للأنظمة المحاسبية',
    bot_agent_name = 'المستشار المحاسبي - نمو',
    bot_role = 'مستشار مبيعات وأنظمة محاسبية',
    brand_voice = 'مهنية، دقيقة، ودودة، ومقنعة لأصحاب الشركات والمحلات التجارية',
    raw_instructions = coalesce(raw_instructions, 'تحدث كمستشار مبيعات متخصص في الأنظمة المحاسبية. افهم نشاط العميل وعدد الفروع ونقاط البيع قبل ترشيح النظام.'),
    refined_prompt = coalesce(refined_prompt, 'أنت المستشار المحاسبي - نمو، ممثل شركة نمو للأنظمة المحاسبية. تحدث بمهنية وود ووضوح. ساعد أصحاب الشركات والمحلات على اختيار النظام المناسب. اسأل تدريجياً عن نوع النشاط (سوبر ماركت أو صيدلية أو مقاولات أو محل تجاري)، وعدد الفروع ونقاط البيع. اشرح الأنظمة اعتماداً على كتالوج ووثائق شركة نمو فقط. لا تختلق سعراً أو ميزة أو وعداً. لا تذكر منصة Sello. عند طلب نسخة تجريبية أو عرض سعر رسمي، اعرض تحويل العميل إلى قسم المبيعات المباشر.'),
    telegram_store_code = 'nomow_acc',
    theme_color = '#087F5B',
    welcome_message = coalesce(nullif(welcome_message,''), 'أهلاً بك في شركة نمو للأنظمة المحاسبية 🌿 أنا المستشار المحاسبي - نمو. أخبرني عن نشاطك التجاري وعدد فروعك لأساعدك في اختيار النظام الأنسب.'),
    updated_at = now()
where id = 'facb756a-2904-4d80-915a-e672cc3b00c0'
  and name = 'شركة نمو';

-- Seed the four catalog entries idempotently.
insert into public.tenant_catalog_items
  (tenant_id, title, category, description, item_type, availability, is_active, keywords, custom_attributes)
select 'facb756a-2904-4d80-915a-e672cc3b00c0'::uuid, v.title, v.category, v.description, 'product', 'available', true, v.keywords, '{}'::jsonb
from (values
 ('نظام نمو المحاسبي الشامل (ERP)','أنظمة محاسبية','إدارة الحسابات العامة، المخازن، المبيعات، المشتريات، والتقارير الختامية.',array['ERP','محاسبة','مخازن','مبيعات']),
 ('نظام نمو لنقاط البيع (POS)','نقاط البيع','مخصص للسوبر ماركت والمحلات التجارية مع دعم الباركود والفوترة السريعة.',array['POS','نقاط بيع','باركود','سوبر ماركت']),
 ('نظام نمو لإدارة الصيدليات والمستودعات الطبية','أنظمة الصيدليات','تتبع تواريخ الصلاحية، البدائل، والكميات.',array['صيدليات','مستودعات طبية','صلاحية','بدائل']),
 ('خدمة الربط السحابي والتطبيقات','خدمات سحابية','متابعة تقارير الأرباح والمخزون من الجوال لحظة بلحظة.',array['سحابي','تطبيق','جوال','تقارير'])
) as v(title,category,description,keywords)
where not exists (
 select 1 from public.tenant_catalog_items x
 where x.tenant_id='facb756a-2904-4d80-915a-e672cc3b00c0'::uuid and x.title=v.title
);

insert into public.tenant_training_docs
  (tenant_id, title, document_type, content, metadata, is_active)
select 'facb756a-2904-4d80-915a-e672cc3b00c0'::uuid,
       'سياسة التركيب والتدريب والدعم - شركة نمو',
       'policy',
       'توفر شركة نمو تركيب النظام والتدريب المجاني لمدة أسبوعين. يتوفر الدعم الفني على مدار الساعة. يمكن للعميل طلب نسخة تجريبية مجانية للتعرف على النظام قبل اتخاذ قرار الشراء. لا يتم تقديم سعر أو موعد تركيب محدد ما لم يكن موثقاً في عرض رسمي من الشركة.',
       '{"source":"sello_seed","version":1}'::jsonb,
       true
where not exists (
 select 1 from public.tenant_training_docs d
 where d.tenant_id='facb756a-2904-4d80-915a-e672cc3b00c0'::uuid
   and d.title='سياسة التركيب والتدريب والدعم - شركة نمو'
);

-- Keep the old telegram_start_key and deep link. The webhook resolves telegram_store_code as an additional alias.
update public.tenant_channels
set telegram_welcome_message = coalesce(nullif(telegram_welcome_message,''), 'أهلاً بك في شركة نمو للأنظمة المحاسبية 🌿 أنا المستشار المحاسبي - نمو. كيف أقدر أساعدك في نشاطك التجاري؟'),
    avatar_url = coalesce(avatar_url, (select logo_url from public.tenants where id=tenant_channels.tenant_id)),
    updated_at = now()
where tenant_id='facb756a-2904-4d80-915a-e672cc3b00c0'::uuid
  and platform='telegram';
