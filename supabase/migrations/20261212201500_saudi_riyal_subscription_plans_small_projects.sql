-- Expand the allowed plan identifiers without changing existing subscriptions or tenants.
ALTER TABLE public.subscription_plans
  DROP CONSTRAINT subscription_plans_code_check;
ALTER TABLE public.subscription_plans
  ADD CONSTRAINT subscription_plans_code_check
  CHECK (code = ANY (ARRAY['free'::text, 'small_business'::text, 'starter'::text, 'growth'::text, 'business'::text]));

UPDATE public.subscription_plans
SET currency_code = 'SAR',
    monthly_price = CASE code
      WHEN 'free' THEN 0
      WHEN 'starter' THEN 99
      WHEN 'growth' THEN 249
      WHEN 'business' THEN 499
      ELSE monthly_price
    END,
    monthly_ai_messages = CASE code
      WHEN 'free' THEN 50
      WHEN 'starter' THEN 2000
      WHEN 'growth' THEN 10000
      WHEN 'business' THEN 50000
      ELSE monthly_ai_messages
    END,
    name_ar = CASE code
      WHEN 'free' THEN 'مجانية'
      WHEN 'starter' THEN 'أساسية'
      WHEN 'growth' THEN 'نمو'
      WHEN 'business' THEN 'احترافية'
      ELSE name_ar
    END,
    name_en = CASE code
      WHEN 'free' THEN 'Free'
      WHEN 'starter' THEN 'Basic'
      WHEN 'growth' THEN 'Growth'
      WHEN 'business' THEN 'Professional'
      ELSE name_en
    END
WHERE code IN ('free', 'starter', 'growth', 'business');

INSERT INTO public.subscription_plans
  (code, name_en, name_ar, monthly_price, currency_code, max_members, max_channels, monthly_ai_messages, features, is_public)
VALUES
  ('small_business', 'Small Projects', 'المشاريع الصغيرة', 30, 'SAR', 2, 2, 600,
   '{"ai_models":["gemini"],"analytics":true,"team_inbox":true,"invoices":true,"quotes":true,"services":["إدارة العملاء","إدارة المحادثات","عرض المنتجات والخدمات والأسعار","فواتير وعروض أسعار أساسية","تقارير مبسطة"]}'::jsonb,
   true)
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  monthly_price = EXCLUDED.monthly_price,
  currency_code = EXCLUDED.currency_code,
  max_members = EXCLUDED.max_members,
  monthly_ai_messages = EXCLUDED.monthly_ai_messages,
  features = EXCLUDED.features,
  is_public = EXCLUDED.is_public;
