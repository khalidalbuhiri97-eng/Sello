import { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  Plus,
  Power,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { createTenant, deleteTenant, updateTenant } from '../services/tenantService';
import type { Tenant, TenantInsert } from '../types/database';
import { ConfirmDialog } from './ConfirmDialog';

interface TenantSettingsScreenProps {
  tenants: Tenant[];
  selectedTenant: Tenant | null;
  onSelectTenant: (tenantId: string) => void;
  onTenantsUpdated: (tenants: Tenant[], nextSelectedId?: string | null) => void;
}

const CURRENCY_OPTIONS = [
  { value: 'SAR', label: 'ريال سعودي (SAR)' },
  { value: 'AED', label: 'درهم إماراتي (AED)' },
  { value: 'KWD', label: 'دينار كويتي (KWD)' },
  { value: 'QAR', label: 'ريال قطري (QAR)' },
  { value: 'BHD', label: 'دينار بحريني (BHD)' },
  { value: 'OMR', label: 'ريال عماني (OMR)' },
  { value: 'EGP', label: 'جنيه مصري (EGP)' },
  { value: 'JOD', label: 'دينار أردني (JOD)' },
  { value: 'USD', label: 'دولار أمريكي (USD)' },
];

const EMPTY_FORM: TenantInsert = {
  name: '',
  industry: '',
  sales_persona: '',
  max_discount_percent: 10,
  currency: 'SAR',
  whatsapp_phone_id: '',
  whatsapp_access_token: '',
  is_active: true,
};

export function TenantSettingsScreen({
  tenants,
  selectedTenant,
  onSelectTenant,
  onTenantsUpdated,
}: TenantSettingsScreenProps) {
  const [form, setForm] = useState<TenantInsert>(EMPTY_FORM);
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Create new tenant modal/sheet state
  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState<TenantInsert>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);

  // Delete confirmation state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (selectedTenant) {
      setForm({
        name: selectedTenant.name,
        industry: selectedTenant.industry ?? '',
        sales_persona: selectedTenant.sales_persona ?? '',
        max_discount_percent: selectedTenant.max_discount_percent,
        currency: selectedTenant.currency || 'SAR',
        whatsapp_phone_id: selectedTenant.whatsapp_phone_id ?? '',
        whatsapp_access_token: selectedTenant.whatsapp_access_token ?? '',
        is_active: selectedTenant.is_active,
      });
      setFeedback(null);
      setShowToken(false);
    } else {
      setForm(EMPTY_FORM);
    }
  }, [selectedTenant]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenant) return;
    if (!form.name.trim()) {
      setFeedback({ type: 'error', text: 'اسم الشركة مطلوب.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateTenant(selectedTenant.id, form);
      const nextList = tenants.map((t) => (t.id === updated.id ? updated : t));
      onTenantsUpdated(nextList, updated.id);
      setFeedback({ type: 'success', text: 'تم حفظ إعدادات الشركة وربط واتساب في Supabase بنجاح.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ التغييرات.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.name.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      const created = await createTenant(newForm);
      const nextList = [...tenants, created];
      onTenantsUpdated(nextList, created.id);
      setCreateOpen(false);
      setNewForm(EMPTY_FORM);
      setFeedback({ type: 'success', text: `تم إنشاء شركة "${created.name}" بنجاح.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إنشاء الشركة الجديدة.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteTenant = async () => {
    if (!selectedTenant) return;
    setDeleting(true);
    try {
      await deleteTenant(selectedTenant.id);
      const remaining = tenants.filter((t) => t.id !== selectedTenant.id);
      onTenantsUpdated(remaining, remaining[0]?.id ?? null);
      setDeleteConfirmOpen(false);
      setFeedback({ type: 'success', text: 'تم حذف الشركة وبياناتها المرتبطة.' });
    } catch (err) {
      setDeleteConfirmOpen(false);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حذف الشركة.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tenant Picker */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            إعداد الشركة وربط واتساب
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            إدارة ملفات الشركات المتعددة، شخصية وكيل المبيعات، وحدود الخصم وربط WhatsApp Cloud API.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="min-h-[44px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>شركة جديدة</span>
        </button>
      </div>

      {/* Tenant Switcher Strip */}
      {tenants.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label htmlFor="tenant-select" className="text-sm font-semibold text-slate-800">
              الشركة المحددة حالياً ({tenants.length})
            </label>
            <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[320px]">
              <select
                id="tenant-select"
                value={selectedTenant?.id ?? ''}
                onChange={(e) => onSelectTenant(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.industry ? `— ${t.industry}` : ''} ({t.is_active ? 'نشط' : 'متوقف'})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' && <Check className="w-4 h-4 text-emerald-700 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline underline-offset-2 shrink-0"
          >
            إخفاء
          </button>
        </div>
      )}

      {/* Empty state when no tenants exist yet */}
      {!selectedTenant ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">لا توجد شركات مسجلة بعد</h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            أضف أول شركة لبدء إعداد شخصية وكيل المبيعات وكتالوج المنتجات وربط رقم واتساب.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-5 min-h-[44px] px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء أول شركة</span>
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200"
        >
          {/* Section 1: Agent Active Toggle & Identity */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">بيانات الشركة وهوية الوكيل</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  المعلومات الأساسية التي يعتمدها وكيل الذكاء الاصطناعي في الرد على العملاء.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={form.is_active}
                onClick={() => setForm((prev) => ({ ...prev, is_active: !prev.is_active }))}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 ${
                  form.is_active
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              >
                <Power className="w-4 h-4" />
                <span>{form.is_active ? 'الوكيل مفعّل' : 'الوكيل متوقف'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="tenant-name" className="block text-sm font-medium text-slate-800 mb-1.5">
                  اسم الشركة *
                </label>
                <input
                  id="tenant-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="مثال: متجر النخبة للأثاث"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="tenant-industry" className="block text-sm font-medium text-slate-800 mb-1.5">
                  المجال / النشاط التجاري
                </label>
                <input
                  id="tenant-industry"
                  type="text"
                  value={form.industry ?? ''}
                  onChange={(e) => setForm((prev) => ({ ...prev, industry: e.target.value }))}
                  placeholder="مثال: تجارة الجملة، عيادات تجميل، حلول برمجية"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="tenant-currency" className="block text-sm font-medium text-slate-800 mb-1.5">
                  العملة الافتراضية
                </label>
                <select
                  id="tenant-currency"
                  value={form.currency}
                  onChange={(e) => setForm((prev) => ({ ...prev, currency: e.target.value }))}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="tenant-discount" className="block text-sm font-medium text-slate-800 mb-1.5">
                  حد الخصم الأقصى المسموح (%)
                </label>
                <input
                  id="tenant-discount"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.max_discount_percent}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      max_discount_percent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  dir="ltr"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tenant-persona" className="block text-sm font-medium text-slate-800 mb-1.5">
                شخصية البائع وأسلوب الاستدراج (Sales Persona)
              </label>
              <textarea
                id="tenant-persona"
                rows={4}
                value={form.sales_persona ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, sales_persona: e.target.value }))}
                placeholder="صف نبرة الصوت (ودودة/رسمية)، أسئلة التأهيل المطلوبة من العميل (الكمية، المدينة، الميزانية)، وقواعد التفاوض..."
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          {/* Section 2: WhatsApp Cloud API Credentials */}
          <div className="p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">ربط WhatsApp Cloud API</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                معرّف رقم الهاتف ورمز الوصول المستخدم لاحقاً في استقبال وإرسال رسائل الـ Webhook.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wa-phone-id" className="block text-sm font-medium text-slate-800 mb-1.5">
                  معرف رقم واتساب (whatsapp_phone_id)
                </label>
                <input
                  id="wa-phone-id"
                  type="text"
                  value={form.whatsapp_phone_id ?? ''}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, whatsapp_phone_id: e.target.value }))
                  }
                  placeholder="104928374615209"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  dir="ltr"
                />
              </div>

              <div>
                <label htmlFor="wa-token" className="block text-sm font-medium text-slate-800 mb-1.5">
                  رمز وصول واتساب (whatsapp_access_token)
                </label>
                <div className="relative flex items-center">
                  <input
                    id="wa-token"
                    type={showToken ? 'text' : 'password'}
                    value={form.whatsapp_access_token ?? ''}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, whatsapp_access_token: e.target.value }))
                    }
                    placeholder="EAAG..."
                    className="w-full min-h-[44px] pl-12 pr-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    className="absolute left-1 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg"
                    aria-label={showToken ? 'إخفاء الرمز' : 'إظهار الرمز'}
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Actions */}
          <div className="p-5 sm:p-6 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 rounded-b-2xl">
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف الشركة</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات الشركة'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Create Tenant Sheet/Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">إضافة شركة جديدة</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="p-6 space-y-4">
              <div>
                <label htmlFor="new-tenant-name" className="block text-sm font-medium text-slate-800 mb-1.5">
                  اسم الشركة *
                </label>
                <input
                  id="new-tenant-name"
                  type="text"
                  required
                  value={newForm.name}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="مثال: شركة آفاق للتجارة"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="new-tenant-industry" className="block text-sm font-medium text-slate-800 mb-1.5">
                    المجال
                  </label>
                  <input
                    id="new-tenant-industry"
                    type="text"
                    value={newForm.industry ?? ''}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, industry: e.target.value }))}
                    placeholder="التجارة الإلكترونية"
                    className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-tenant-currency" className="block text-sm font-medium text-slate-800 mb-1.5">
                    العملة
                  </label>
                  <select
                    id="new-tenant-currency"
                    value={newForm.currency}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, currency: e.target.value }))}
                    className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="new-tenant-discount" className="block text-sm font-medium text-slate-800 mb-1.5">
                  حد الخصم الأقصى (%)
                </label>
                <input
                  id="new-tenant-discount"
                  type="number"
                  min={0}
                  max={100}
                  value={newForm.max_discount_percent}
                  onChange={(e) =>
                    setNewForm((prev) => ({
                      ...prev,
                      max_discount_percent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  dir="ltr"
                />
              </div>

              <div>
                <label htmlFor="new-tenant-persona" className="block text-sm font-medium text-slate-800 mb-1.5">
                  شخصية البائع وأسلوب الاستدراج
                </label>
                <textarea
                  id="new-tenant-persona"
                  rows={3}
                  value={newForm.sales_persona ?? ''}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, sales_persona: e.target.value }))
                  }
                  placeholder="مستشار مبيعات محترف ولبق، يرحب بالعميل ويستفسر عن احتياجاته..."
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-60"
                >
                  {creating ? 'جاري الإنشاء...' : 'إنشاء الشركة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteConfirmOpen}
        title={`حذف شركة "${selectedTenant?.name ?? ''}"؟`}
        description="سيؤدي حذف الشركة إلى حذف جميع المنتجات والعملاء والمحادثات وعروض الأسعار المرتبطة بها نهائياً."
        confirmLabel="نعم، احذف الشركة"
        destructive
        busy={deleting}
        onConfirm={handleDeleteTenant}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
