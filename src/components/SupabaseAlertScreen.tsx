import { useState } from 'react';
import { AlertTriangle, Check, Copy, Database, KeyRound, RefreshCw } from 'lucide-react';
import { supabaseEnvStatus } from '../lib/supabase';
import { SUPABASE_SCHEMA_SQL } from '../sql/schema';

interface SupabaseAlertScreenProps {
  mode: 'missing_env' | 'missing_tables' | 'connection_error';
  errorMessage?: string;
  onRetry?: () => void;
}

export function SupabaseAlertScreen({ mode, errorMessage, onRetry }: SupabaseAlertScreenProps) {
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSql, setShowSql] = useState(mode === 'missing_tables');

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2200);
    } catch {
      // Fallback if clipboard API is unavailable
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-8 flex items-center justify-center">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 text-amber-700">
            {mode === 'missing_env' ? (
              <KeyRound className="w-6 h-6" />
            ) : mode === 'missing_tables' ? (
              <Database className="w-6 h-6" />
            ) : (
              <AlertTriangle className="w-6 h-6" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {mode === 'missing_env'
                ? 'إعداد مفاتيح Supabase مطلوب للبدء'
                : mode === 'missing_tables'
                  ? 'الجداول غير موجودة بعد في قاعدة بيانات Supabase'
                  : 'تعذر الاتصال بقاعدة بيانات Supabase'}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
              {mode === 'missing_env'
                ? 'لربط منصة Sello بقاعدة البيانات الخاصة بك، يرجى إضافة متغيرات البيئة المطلوبة في إعدادات المشروع أو ملف .env ثم إعادة تحميل الصفحة.'
                : mode === 'missing_tables'
                  ? 'تم الاتصال بمشروع Supabase بنجاح، ولكن لم يتم العثور على الجداول الخمسة المطلوبة (tenants, catalog_items, leads, messages, quotes). نفّذ كود SQL التالي في Supabase SQL Editor.'
                  : 'حدث خطأ أثناء الاتصال بقاعدة البيانات. تحقق من صحة رابط المشروع ومفتاح API وصلاحيات RLS.'}
            </p>
          </div>
        </div>

        {mode === 'missing_env' && (
          <div className="mt-6 border-t border-slate-200 pt-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">حالة متغيرات البيئة الحالية</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-800" dir="ltr">
                    VITE_SUPABASE_URL
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {supabaseEnvStatus.hasUrl ? 'تم الضبط' : 'غير مضبوط أو قيمة افتراضية'}
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                    supabaseEnvStatus.hasUrl ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {supabaseEnvStatus.hasUrl ? 'مكتمل' : 'مفقود'}
                </span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-800" dir="ltr">
                    VITE_SUPABASE_ANON_KEY
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {supabaseEnvStatus.hasAnonKey ? 'تم الضبط' : 'غير مضبوط أو قيمة افتراضية'}
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                    supabaseEnvStatus.hasAnonKey ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {supabaseEnvStatus.hasAnonKey ? 'مكتمل' : 'مفقود'}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed overflow-x-auto" dir="ltr">
              <div>VITE_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"</div>
              <div>VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"</div>
            </div>
          </div>
        )}

        {errorMessage && mode !== 'missing_env' && (
          <div className="mt-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 font-mono" dir="ltr">
            {errorMessage}
          </div>
        )}

        <div className="mt-6 border-t border-slate-200 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowSql((prev) => !prev)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap"
            >
              {showSql ? 'إخفاء كود SQL للجداول' : 'عرض كود SQL لإنشاء الجداول الخمسة'}
            </button>

            <div className="flex items-center gap-3">
              {showSql && (
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700" />
                      <span>تم نسخ SQL</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>نسخ كود SQL</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => (onRetry ? onRetry() : window.location.reload())}
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <RefreshCw className="w-4 h-4" />
                <span>إعادة فحص الاتصال</span>
              </button>
            </div>
          </div>

          {showSql && (
            <pre
              className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-80"
              dir="ltr"
            >
              {SUPABASE_SCHEMA_SQL}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
