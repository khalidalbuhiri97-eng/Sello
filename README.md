# Sello SaaS

منصة SaaS عربية لإدارة المبيعات والمحادثات وعروض الأسعار والفواتير، مبنية باستخدام React + TypeScript + Vite وSupabase وGemini وWhatsApp Cloud API.

## بنية المستودع

src/
- App.tsx, main.tsx, index.css
- components/InvoicesScreen.tsx
- components/QuotesScreen.tsx
- components/KnowledgeBaseScreen.tsx
- components/ConversationsScreen.tsx
- components/CatalogScreen.tsx
- components/TenantSettingsScreen.tsx
- lib/supabase.ts
- services/aiAgentHooks.ts
- services/catalogService.ts
- services/conversationService.ts
- services/tenantService.ts
- types/database.ts

supabase/
- config.toml
- functions/ai-sales-agent/index.ts
- functions/extract-invoice/index.ts
- functions/export-excel-template/index.ts
- functions/whatsapp-webhook/index.ts
- functions/tenant-whatsapp-config/
- functions/sello-send-whatsapp/
- functions/sello-ai-reply/
- migrations/ (SQL migrations)

## إعدادات الواجهة

ضع في بيئة Vite/Vercel:
- VITE_SUPABASE_URL
- VITE_SUPABASE_PUBLISHABLE_KEY (أو VITE_SUPABASE_ANON_KEY للتوافق مع المشروع القديم)

لا تضع مفاتيح Service Role أو Gemini أو Meta في متغيرات VITE_ أو داخل المتصفح.

## أسرار Supabase Edge Functions

تأكد من وجود هذه الأسرار في Supabase > Edge Functions > Secrets:
- GEMINI_API_KEY
- WHATSAPP_VERIFY_TOKEN
- META_APP_SECRET
- SUPABASE_SERVICE_ROLE_KEY (أو مفتاح الخدمة الافتراضي الذي يحقنه Supabase)
- WHATSAPP_GRAPH_API_VERSION (اختياري، الافتراضي v22.0)
- GEMINI_SALES_MODEL (اختياري، الافتراضي gemini-2.5-flash)
- GEMINI_INVOICE_FLASH_MODEL (اختياري، الافتراضي gemini-2.5-flash)
- GEMINI_INVOICE_PRO_MODEL (اختياري، الافتراضي gemini-2.5-pro)

## روابط المشروع

Supabase Project Ref: gwqlloozuibjlzgmzabb

WhatsApp Callback URL:

https://gwqlloozuibjlzgmzabb.supabase.co/functions/v1/whatsapp-webhook

## نشر Edge Functions

يتطلب النشر عبر GitHub Actions إعداد أسرار المستودع:
- SUPABASE_ACCESS_TOKEN
- SUPABASE_PROJECT_ID = gwqlloozuibjlzgmzabb

بعد ذلك يعمل Workflow عند تغيير ملفات supabase/functions على فرع main، ويمكن تشغيله يدوياً.

## قاعدة البيانات والترحيلات

قاعدة البيانات الحالية تحتوي على ترحيلات سابقة طُبقت مباشرة على المشروع، وبعض نسخها غير موجودة بعد في مجلد migrations بالمستودع. لذلك لا تشغّل supabase db push قبل استكمال مطابقة سجل الترحيلات مع ملفات GitHub. ترحيل المرحلة الثانية مكتوب بصيغة قابلة لإعادة التنفيذ، وتم تطبيق SQL على المشروع مباشرة والتحقق من صلاحياته.

## وظائف Edge المنشورة

- whatsapp-webhook: استقبال Meta GET/POST والتحقق من التوقيع وتوجيه الرسائل والمرفقات.
- ai-sales-agent: Gemini Function Calling والكتالوج وعروض الأسعار وتحديث العملاء.
- extract-invoice: Gemini Flash/Pro والتدقيق الحسابي والبصمة والحصص.
- export-excel-template: قوالب Excel فارغة وتصدير بيانات الفواتير والعروض.

## اختبارات ما قبل الإنتاج

1. إنشاء مستخدم وتسجيل الدخول.
2. إنشاء مساحة عمل وعضوية مالك.
3. اختبار عزل شركتين عبر RLS.
4. اختبار حجز الحصة وفشل العملية والتكرار.
5. اختبار عرض سعر بخصم ضمن السقف وفوقه.
6. اختبار صورة فاتورة صحيحة وأخرى ذات فرق حسابي.
7. اختبار Meta webhook verification وHMAC signature.
8. اختبار رفع/تنزيل ملفات الفواتير الخاصة.
9. اختبار تصدير Excel وفتح الملف في Excel أو LibreOffice.

## Central Telegram bot (approved Sello architecture)

Sello uses **one central Telegram bot for every company**. Each company receives its own opaque deep link and tenant-isolated conversations; the sender remains the central Sello bot (Telegram cannot change bot identity per chat). Company branding is represented by its display name, welcome message, optional logo sent at `/start`, and tenant-specific AI tone.

- Platform admin setup: `مدير المنصة → بوت Telegram المركزي` (BotFather token + webhook secret, saved server-side only).
- Company setup: `قنوات التواصل → Telegram` (display name, logo URL, welcome message, then share the generated company link).
- Technical details and operational limits: [docs/central-telegram-bot.md](docs/central-telegram-bot.md).
