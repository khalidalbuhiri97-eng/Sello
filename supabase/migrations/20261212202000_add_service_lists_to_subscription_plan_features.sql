UPDATE public.subscription_plans
SET features = jsonb_set(
  coalesce(features, '{}'::jsonb),
  '{services}',
  CASE code
    WHEN 'free' THEN '["إدارة العملاء والمحادثات","كتالوج أساسي للمنتجات والخدمات"]'::jsonb
    WHEN 'small_business' THEN '["إدارة العملاء والمحادثات","عرض المنتجات والخدمات والأسعار","فواتير وعروض أسعار أساسية","تقارير مبسطة"]'::jsonb
    WHEN 'starter' THEN '["إدارة العملاء والمحادثات","إدارة المنتجات والخدمات","الفواتير وعروض الأسعار","تقارير أساسية"]'::jsonb
    WHEN 'growth' THEN '["كل مزايا الأساسية","أتمتة المهام","تقارير متقدمة","تخصيص هوية المساعد","مركز التكاملات"]'::jsonb
    WHEN 'business' THEN '["كل مزايا النمو","صلاحيات متقدمة للفريق","تحليلات موسعة","دعم أولوية","تكاملات متقدمة"]'::jsonb
    ELSE coalesce(features->'services', '[]'::jsonb)
  END,
  true
)
WHERE code IN ('free','small_business','starter','growth','business');
