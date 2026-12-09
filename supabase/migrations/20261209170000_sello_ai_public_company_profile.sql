-- Expand company profile fields available to customer-facing AI.
alter table public.tenants
 add column if not exists legal_name text,
 add column if not exists commercial_registration_number text,
 add column if not exists tax_registration_number text,
 add column if not exists country text,
 add column if not exists city text,
 add column if not exists business_address text,
 add column if not exists public_phone text,
 add column if not exists public_email text,
 add column if not exists website_url text,
 add column if not exists business_description text,
 add column if not exists business_hours text;

-- Allow the super-admin editor to maintain the additional public company profile fields.
create or replace function public.admin_update_tenant(p_tenant_id uuid,p_patch jsonb)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private as $$
begin
 if auth.uid() is null or not private.is_platform_admin(auth.uid()) then raise exception 'super administrator required' using errcode='42501'; end if;
 if p_patch is null or jsonb_typeof(p_patch)<>'object' or p_patch='{}'::jsonb then raise exception 'valid company changes are required' using errcode='22023'; end if;
 if (p_patch-array['name','slug','currency_code','is_active','industry','max_discount_percent','reply_style','custom_reply_instructions','owner_phone','welcome_message','assistant_name','brand_primary_color','brand_background_color','logo_url','brand_logo_url','bot_display_name','bot_agent_name','bot_role','brand_voice','legal_name','commercial_registration_number','tax_registration_number','country','city','business_address','public_phone','public_email','website_url','business_description','business_hours'])<>'{}'::jsonb then raise exception 'unsupported company field' using errcode='22023'; end if;
 update public.tenants set
  name=case when p_patch?'name' then p_patch->>'name' else name end,
  slug=case when p_patch?'slug' then lower(p_patch->>'slug') else slug end,
  currency_code=case when p_patch?'currency_code' then upper(p_patch->>'currency_code') else currency_code end,
  is_active=case when p_patch?'is_active' then (p_patch->>'is_active')::boolean else is_active end,
  industry=case when p_patch?'industry' then p_patch->>'industry' else industry end,
  max_discount_percent=case when p_patch?'max_discount_percent' then (p_patch->>'max_discount_percent')::numeric else max_discount_percent end,
  reply_style=case when p_patch?'reply_style' then p_patch->>'reply_style' else reply_style end,
  custom_reply_instructions=case when p_patch?'custom_reply_instructions' then nullif(p_patch->>'custom_reply_instructions','') else custom_reply_instructions end,
  owner_phone=case when p_patch?'owner_phone' then nullif(p_patch->>'owner_phone','') else owner_phone end,
  welcome_message=case when p_patch?'welcome_message' then nullif(p_patch->>'welcome_message','') else welcome_message end,
  assistant_name=case when p_patch?'assistant_name' then nullif(p_patch->>'assistant_name','') else assistant_name end,
  brand_primary_color=case when p_patch?'brand_primary_color' then p_patch->>'brand_primary_color' else brand_primary_color end,
  brand_background_color=case when p_patch?'brand_background_color' then p_patch->>'brand_background_color' else brand_background_color end,
  logo_url=case when p_patch?'logo_url' then nullif(p_patch->>'logo_url','') else logo_url end,
  brand_logo_url=case when p_patch?'brand_logo_url' then nullif(p_patch->>'brand_logo_url','') else brand_logo_url end,
  bot_display_name=case when p_patch?'bot_display_name' then nullif(p_patch->>'bot_display_name','') else bot_display_name end,
  bot_agent_name=case when p_patch?'bot_agent_name' then nullif(p_patch->>'bot_agent_name','') else bot_agent_name end,
  bot_role=case when p_patch?'bot_role' then nullif(p_patch->>'bot_role','') else bot_role end,
  brand_voice=case when p_patch?'brand_voice' then nullif(p_patch->>'brand_voice','') else brand_voice end,
  legal_name=case when p_patch?'legal_name' then nullif(p_patch->>'legal_name','') else legal_name end,
  commercial_registration_number=case when p_patch?'commercial_registration_number' then nullif(p_patch->>'commercial_registration_number','') else commercial_registration_number end,
  tax_registration_number=case when p_patch?'tax_registration_number' then nullif(p_patch->>'tax_registration_number','') else tax_registration_number end,
  country=case when p_patch?'country' then nullif(p_patch->>'country','') else country end,
  city=case when p_patch?'city' then nullif(p_patch->>'city','') else city end,
  business_address=case when p_patch?'business_address' then nullif(p_patch->>'business_address','') else business_address end,
  public_phone=case when p_patch?'public_phone' then nullif(p_patch->>'public_phone','') else public_phone end,
  public_email=case when p_patch?'public_email' then nullif(p_patch->>'public_email','') else public_email end,
  website_url=case when p_patch?'website_url' then nullif(p_patch->>'website_url','') else website_url end,
  business_description=case when p_patch?'business_description' then nullif(p_patch->>'business_description','') else business_description end,
  business_hours=case when p_patch?'business_hours' then nullif(p_patch->>'business_hours','') else business_hours end,
  updated_at=now()
 where id=p_tenant_id;
 if not found then raise exception 'company not found' using errcode='P0002'; end if;
end; $$;
