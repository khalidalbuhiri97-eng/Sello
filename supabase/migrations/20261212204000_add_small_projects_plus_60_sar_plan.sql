ALTER TABLE public.subscription_plans
  DROP CONSTRAINT IF EXISTS subscription_plans_code_check;

ALTER TABLE public.subscription_plans
  ADD CONSTRAINT subscription_plans_code_check
  CHECK (code = ANY (ARRAY['free'::text, 'small_business'::text, 'small_business_60'::text, 'starter'::text, 'growth'::text, 'business'::text]));

INSERT INTO public.subscription_plans
  (code, name_en, name_ar, monthly_price, currency_code, max_members, max_channels, monthly_ai_messages, features, is_public)
SELECT
  'small_business_60',
  'Small Projects Plus',
  'المشاريع الصغيرة بلس',
  60,
  'SAR',
  max_members,
  max_channels,
  600,
  features,
  true
FROM public.subscription_plans
WHERE code = 'small_business'
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  monthly_price = EXCLUDED.monthly_price,
  currency_code = EXCLUDED.currency_code,
  monthly_ai_messages = EXCLUDED.monthly_ai_messages,
  features = EXCLUDED.features,
  is_public = EXCLUDED.is_public;
