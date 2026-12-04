import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Package,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import {
  createCatalogItem,
  deleteCatalogItem,
  fetchCatalogByTenant,
  updateCatalogItem,
} from '../services/catalogService';
import type { CatalogItem, Tenant } from '../types/database';
import { ConfirmDialog } from './ConfirmDialog';

interface CatalogScreenProps {
  tenant: Tenant | null;
  onGoToSettings: () => void;
}

type AvailabilityFilter = 'all' | 'available' | 'unavailable';

interface ItemFormState {
  name: string;
  description: string;
  unit_price: string;
  min_qty: string;
  is_available: boolean;
}

const EMPTY_ITEM_FORM: ItemFormState = {
  name: '',
  description: '',
  unit_price: '',
  min_qty: '1',
  is_available: true,
};

export function CatalogScreen({ tenant, onGoToSettings }: CatalogScreenProps) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<AvailabilityFilter>('all');

  // Inline quick price editing
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [inlinePriceValue, setInlinePriceValue] = useState<string>('');
  const [savingId, setSavingId] = useState<string | null>(null);

  // Add / Edit modal sheet
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [form, setForm] = useState<ItemFormState>(EMPTY_ITEM_FORM);
  const [submitting, setSubmitting] = useState(false);

  // Delete dialog
  const [itemToDelete, setItemToDelete] = useState<CatalogItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCatalog = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCatalogByTenant(tenant.id);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة المنتجات.');
    } finally {
      setLoading(false);
    }
  }, [tenant]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'available' && !item.is_available) return false;
      if (filter === 'unavailable' && item.is_available) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, filter]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(EMPTY_ITEM_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: CatalogItem) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      description: item.description ?? '',
      unit_price: String(item.unit_price),
      min_qty: String(item.min_qty),
      is_available: item.is_available,
    });
    setModalOpen(true);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !form.name.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      const parsedPrice = Math.max(0, Number(form.unit_price) || 0);
      const parsedMinQty = Math.max(1, Math.floor(Number(form.min_qty) || 1));

      if (editingItem) {
        const updated = await updateCatalogItem(editingItem.id, {
          name: form.name,
          description: form.description,
          unit_price: parsedPrice,
          min_qty: parsedMinQty,
          is_available: form.is_available,
        });
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      } else {
        const created = await createCatalogItem({
          tenant_id: tenant.id,
          name: form.name,
          description: form.description,
          unit_price: parsedPrice,
          min_qty: parsedMinQty,
          is_available: form.is_available,
        });
        setItems((prev) => [created, ...prev]);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ المنتج.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveInlinePrice = async (item: CatalogItem) => {
    const nextPrice = Math.max(0, Number(inlinePriceValue));
    if (Number.isNaN(nextPrice)) return;

    setSavingId(item.id);
    setError(null);
    try {
      const updated = await updateCatalogItem(item.id, { unit_price: nextPrice });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setEditingPriceId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث السعر.');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleAvailable = async (item: CatalogItem) => {
    setSavingId(item.id);
    setError(null);
    try {
      const updated = await updateCatalogItem(item.id, { is_available: !item.is_available });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة التوفر.');
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteCatalogItem(itemToDelete.id);
      setItems((prev) => prev.filter((it) => it.id !== itemToDelete.id));
      setItemToDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف المنتج.');
      setItemToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  if (!tenant) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Package className="w-6 h-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">اختر أو أنشئ شركة أولاً</h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          الكتالوج والأسعار مرتبطة بكل شركة على حدة. قم بإنشاء شركة من شاشة الإعدادات أولاً.
        </p>
        <button
          type="button"
          onClick={onGoToSettings}
          className="mt-5 min-h-[44px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors"
        >
          الانتقال إلى إعداد الشركة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">الكتالوج والأسعار</h1>
          <p className="mt-1 text-sm text-slate-500">
            {tenant.name} · {items.length} صنف مسجل · العملة {tenant.currency}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة منتج أو خدمة</span>
        </button>
      </div>

      {/* Search & Segmented Filter */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث باسم المنتج أو الوصف..."
            className="w-full min-h-[44px] pr-10 pl-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
          {(
            [
              { key: 'all', label: 'الكل' },
              { key: 'available', label: 'متاح' },
              { key: 'unavailable', label: 'غير متاح' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                filter === tab.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
          {error}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-5 bg-slate-200 rounded w-2/3" />
              <div className="h-4 bg-slate-100 rounded w-full" />
              <div className="h-8 bg-slate-100 rounded w-1/2 mt-4" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>
          <h2 className="mt-4 text-base font-bold text-slate-900">
            {items.length === 0 ? 'الكتالوج فارغ حالياً' : 'لا توجد نتائج مطابقة للبحث'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {items.length === 0
              ? 'أضف منتجاتك أو خدماتك ليتمكن وكيل الذكاء الاصطناعي من تسعيرها وإرسال عروض الأسعار للعملاء.'
              : 'جرّب تغيير كلمة البحث أو تصفية حالة التوفر.'}
          </p>
          {items.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 min-h-[44px] px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة أول منتج</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile & Tablet Card Grid (also great on small screens) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-3.5">
            {filteredItems.map((item) => {
              const isEditingPrice = editingPriceId === item.id;
              const isBusy = savingId === item.id;

              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {item.name}
                      </h3>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleAvailable(item)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                          item.is_available
                            ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                            : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                        }`}
                      >
                        {item.is_available ? (
                          <ToggleRight className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <ToggleLeft className="w-4 h-4 text-slate-500" />
                        )}
                        <span>{item.is_available ? 'متاح' : 'غير متاح'}</span>
                      </button>
                    </div>

                    {item.description && (
                      <p className="mt-1.5 text-sm text-slate-600 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    )}

                    <div className="mt-2.5 text-xs text-slate-500 flex items-center gap-2">
                      <span>الحد الأدنى للطلب:</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        {item.min_qty}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    {isEditingPrice ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={inlinePriceValue}
                          onChange={(e) => setInlinePriceValue(e.target.value)}
                          className="w-28 min-h-[44px] px-3 py-1.5 border border-emerald-600 rounded-xl text-sm font-mono tabular-nums focus:outline-none"
                          dir="ltr"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveInlinePrice(item)}
                          className="min-h-[44px] min-w-[44px] bg-emerald-700 text-white rounded-xl flex items-center justify-center"
                          aria-label="حفظ السعر"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPriceId(null)}
                          className="min-h-[44px] min-w-[44px] bg-slate-100 text-slate-600 rounded-xl flex items-center justify-center"
                          aria-label="إلغاء"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPriceId(item.id);
                          setInlinePriceValue(String(item.unit_price));
                        }}
                        className="min-h-[44px] px-2 -mr-2 rounded-xl hover:bg-slate-50 text-right inline-flex items-baseline gap-1.5 group"
                        title="اضغط لتعديل السعر مباشرة"
                      >
                        <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                          {item.unit_price.toLocaleString('en-US', {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <span className="text-xs font-medium text-slate-500">{tenant.currency}</span>
                        <Edit3 className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-700 mr-1" />
                      </button>
                    )}

                    {!isEditingPrice && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl"
                          aria-label={`تعديل ${item.name}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemToDelete(item)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl"
                          aria-label={`حذف ${item.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-5">المنتج / الخدمة</th>
                  <th className="py-3.5 px-4">الوصف</th>
                  <th className="py-3.5 px-4">السعر ({tenant.currency})</th>
                  <th className="py-3.5 px-4">أقل كمية</th>
                  <th className="py-3.5 px-4">التوفر</th>
                  <th className="py-3.5 px-5 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => {
                  const isEditingPrice = editingPriceId === item.id;
                  const isBusy = savingId === item.id;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-slate-900">{item.name}</td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                        {item.description || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        {isEditingPrice ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={inlinePriceValue}
                              onChange={(e) => setInlinePriceValue(e.target.value)}
                              className="w-24 h-9 px-2.5 border border-emerald-600 rounded-lg text-sm font-mono tabular-nums focus:outline-none"
                              dir="ltr"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSaveInlinePrice(item)}
                              className="h-9 w-9 bg-emerald-700 text-white rounded-lg flex items-center justify-center"
                              aria-label="حفظ السعر"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPriceId(null)}
                              className="h-9 w-9 bg-slate-100 text-slate-600 rounded-lg flex items-center justify-center"
                              aria-label="إلغاء"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPriceId(item.id);
                              setInlinePriceValue(String(item.unit_price));
                            }}
                            className="inline-flex items-center gap-2 font-mono tabular-nums font-semibold text-slate-900 hover:text-emerald-700"
                            title="اضغط لتعديل السعر"
                          >
                            <span>
                              {item.unit_price.toLocaleString('en-US', {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <Edit3 className="w-3.5 h-3.5 text-slate-400" />
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {item.min_qty}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleAvailable(item)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            item.is_available
                              ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                              : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                          }`}
                        >
                          {item.is_available ? (
                            <ToggleRight className="w-4 h-4 text-emerald-700" />
                          ) : (
                            <ToggleLeft className="w-4 h-4 text-slate-500" />
                          )}
                          <span>{item.is_available ? 'متاح' : 'غير متاح'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-5 text-left">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                            aria-label={`تعديل ${item.name}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setItemToDelete(item)}
                            className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                            aria-label={`حذف ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add / Edit Item Sheet/Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? 'تعديل المنتج / الخدمة' : 'إضافة منتج أو خدمة جديدة'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="p-6 space-y-4">
              <div>
                <label htmlFor="item-name" className="block text-sm font-medium text-slate-800 mb-1.5">
                  اسم المنتج أو الخدمة *
                </label>
                <input
                  id="item-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="مثال: باقة التصميم المتكاملة"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="item-desc" className="block text-sm font-medium text-slate-800 mb-1.5">
                  الوصف والمواصفات
                </label>
                <textarea
                  id="item-desc"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="تفاصيل تساعد الوكيل الذكي على شرح المزايا للعميل..."
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="item-price" className="block text-sm font-medium text-slate-800 mb-1.5">
                    السعر ({tenant.currency}) *
                  </label>
                  <input
                    id="item-price"
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={form.unit_price}
                    onChange={(e) => setForm((prev) => ({ ...prev, unit_price: e.target.value }))}
                    placeholder="0.00"
                    className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label htmlFor="item-min-qty" className="block text-sm font-medium text-slate-800 mb-1.5">
                    أقل كمية للطلب *
                  </label>
                  <input
                    id="item-min-qty"
                    type="number"
                    required
                    min={1}
                    step="1"
                    value={form.min_qty}
                    onChange={(e) => setForm((prev) => ({ ...prev, min_qty: e.target.value }))}
                    className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    dir="ltr"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer min-h-[44px]">
                <span className="text-sm font-medium text-slate-800">متاح للبيع والعرض للعملاء</span>
                <input
                  type="checkbox"
                  checked={form.is_available}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, is_available: e.target.checked }))
                  }
                  className="w-5 h-5 accent-emerald-700 rounded"
                />
              </label>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-60"
                >
                  {submitting ? 'جاري الحفظ...' : editingItem ? 'حفظ التعديلات' : 'إضافة للكتالوج'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(itemToDelete)}
        title={`حذف "${itemToDelete?.name ?? ''}"؟`}
        description="سيتم حذف هذا الصنف نهائياً من كتالوج الشركة في Supabase."
        confirmLabel="حذف الصنف"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
}
