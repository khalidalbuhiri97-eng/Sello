import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  FileText,
  Hand,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
  User,
  X,
} from 'lucide-react';
import { fetchCatalogByTenant } from '../services/catalogService';
import {
  createLead,
  createMessage,
  createQuote,
  fetchLeadsByTenant,
  fetchMessagesByLead,
  fetchQuotesByLead,
  updateLeadStage,
  updateQuoteStatus,
} from '../services/conversationService';
import { calculateQuoteTotals, isHumanTakeoverStage } from '../services/aiAgentHooks';
import type {
  CatalogItem,
  Lead,
  LeadStage,
  Message,
  Quote,
  QuoteItem,
  QuoteStatus,
  Tenant,
} from '../types/database';

interface ConversationsScreenProps {
  tenant: Tenant | null;
  onGoToSettings: () => void;
}

type LeadFilter = 'all' | 'ai' | 'human';
type DetailTab = 'messages' | 'quotes';

const STAGE_LABELS: Record<string, string> = {
  ai_active: 'الوكيل الذكي نشط',
  human_takeover: 'تدخل بشري (إيقاف الرد التلقائي)',
  qualified: 'عميل مؤهل',
  quoted: 'تم إرسال عرض سعر',
  closed_won: 'صفقة مغلقة بنجاح',
  closed_lost: 'صفقة ملغاة',
};

const QUOTE_STATUS_LABELS: Record<string, string> = {
  draft: 'مسودة',
  sent: 'مرسل للعميل',
  accepted: 'مقبول',
  rejected: 'مرفوض',
};

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getStageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage;
}

export function ConversationsScreen({ tenant, onGoToSettings }: ConversationsScreenProps) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [loadingLeads, setLoadingLeads] = useState(false);

  const [leadSearch, setLeadSearch] = useState('');
  const [leadFilter, setLeadFilter] = useState<LeadFilter>('all');

  const [messages, setMessages] = useState<Message[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('messages');

  const [togglingStage, setTogglingStage] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add lead modal
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [newLeadPhone, setNewLeadPhone] = useState('');
  const [newLeadName, setNewLeadName] = useState('');
  const [creatingLead, setCreatingLead] = useState(false);

  // Create quote modal
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteQuantities, setQuoteQuantities] = useState<Record<string, number>>({});
  const [quoteDiscount, setQuoteDiscount] = useState<string>('0');
  const [creatingQuote, setCreatingQuote] = useState(false);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId],
  );

  const loadLeads = useCallback(async () => {
    if (!tenant) return;
    setLoadingLeads(true);
    setError(null);
    try {
      const [leadsData, catalogData] = await Promise.all([
        fetchLeadsByTenant(tenant.id),
        fetchCatalogByTenant(tenant.id),
      ]);
      setLeads(leadsData);
      setCatalog(catalogData);
      setSelectedLeadId((prev) => {
        if (prev && leadsData.some((l) => l.id === prev)) return prev;
        return null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة العملاء.');
    } finally {
      setLoadingLeads(false);
    }
  }, [tenant]);

  useEffect(() => {
    setSelectedLeadId(null);
    setMessages([]);
    setQuotes([]);
    loadLeads();
  }, [loadLeads]);

  const loadLeadDetail = useCallback(async (leadId: string) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const [msgs, qts] = await Promise.all([
        fetchMessagesByLead(leadId),
        fetchQuotesByLead(leadId),
      ]);
      setMessages(msgs);
      setQuotes(qts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل المحادثة والعروض.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLeadId) {
      loadLeadDetail(selectedLeadId);
    } else {
      setMessages([]);
      setQuotes([]);
    }
  }, [selectedLeadId, loadLeadDetail]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter((lead) => {
      const isHuman = isHumanTakeoverStage(lead.stage);
      if (leadFilter === 'ai' && isHuman) return false;
      if (leadFilter === 'human' && !isHuman) return false;
      if (!q) return true;
      return (
        (lead.customer_name ?? '').toLowerCase().includes(q) ||
        lead.customer_phone.toLowerCase().includes(q)
      );
    });
  }, [leads, leadSearch, leadFilter]);

  const handleToggleAiMode = async () => {
    if (!selectedLead) return;
    const currentlyHuman = isHumanTakeoverStage(selectedLead.stage);
    const nextStage: LeadStage = currentlyHuman ? 'ai_active' : 'human_takeover';

    setTogglingStage(true);
    setError(null);
    try {
      const updated = await updateLeadStage(selectedLead.id, nextStage);
      setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الرد التلقائي.');
    } finally {
      setTogglingStage(false);
    }
  };

  const handleChangeStage = async (stage: LeadStage) => {
    if (!selectedLead) return;
    setTogglingStage(true);
    setError(null);
    try {
      const updated = await updateLeadStage(selectedLead.id, stage);
      setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث مرحلة العميل.');
    } finally {
      setTogglingStage(false);
    }
  };

  const handleSendManualReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !selectedLead || !replyText.trim()) return;

    setSendingReply(true);
    setError(null);
    try {
      const msg = await createMessage({
        tenant_id: tenant.id,
        lead_id: selectedLead.id,
        role: 'agent',
        content: replyText.trim(),
      });
      setMessages((prev) => [...prev, msg]);
      setReplyText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الرد.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !newLeadPhone.trim()) return;
    setCreatingLead(true);
    setError(null);
    try {
      const created = await createLead({
        tenant_id: tenant.id,
        customer_phone: newLeadPhone.trim(),
        customer_name: newLeadName.trim() || null,
        stage: 'ai_active',
      });
      setLeads((prev) => [created, ...prev]);
      setSelectedLeadId(created.id);
      setAddLeadOpen(false);
      setNewLeadPhone('');
      setNewLeadName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة العميل.');
    } finally {
      setCreatingLead(false);
    }
  };

  const openQuoteModal = () => {
    const initial: Record<string, number> = {};
    catalog
      .filter((c) => c.is_available)
      .slice(0, 1)
      .forEach((c) => {
        initial[c.id] = c.min_qty;
      });
    setQuoteQuantities(initial);
    setQuoteDiscount('0');
    setQuoteModalOpen(true);
  };

  const quotePreview = useMemo(() => {
    const selectedItems: QuoteItem[] = catalog
      .filter((item) => (quoteQuantities[item.id] ?? 0) > 0)
      .map((item) => {
        const qty = quoteQuantities[item.id] ?? 0;
        return {
          catalog_item_id: item.id,
          name: item.name,
          quantity: qty,
          unit_price: item.unit_price,
          line_total: Number((qty * item.unit_price).toFixed(2)),
        };
      });

    const totals = calculateQuoteTotals(
      selectedItems,
      Number(quoteDiscount) || 0,
      tenant?.max_discount_percent ?? 0,
    );

    return { selectedItems, ...totals };
  }, [catalog, quoteQuantities, quoteDiscount, tenant]);

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !selectedLead || quotePreview.selectedItems.length === 0) return;
    if (quotePreview.exceedsMaxDiscount) return;

    setCreatingQuote(true);
    setError(null);
    try {
      const created = await createQuote({
        tenant_id: tenant.id,
        lead_id: selectedLead.id,
        items: quotePreview.selectedItems,
        subtotal: quotePreview.subtotal,
        discount_percent: quotePreview.appliedDiscountPercent,
        total_price: quotePreview.totalPrice,
        status: 'draft',
      });
      setQuotes((prev) => [created, ...prev]);
      setQuoteModalOpen(false);
      setDetailTab('quotes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء عرض السعر.');
    } finally {
      setCreatingQuote(false);
    }
  };

  const handleQuoteStatusChange = async (quoteId: string, status: QuoteStatus) => {
    setError(null);
    try {
      const updated = await updateQuoteStatus(quoteId, status);
      setQuotes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة العرض.');
    }
  };

  if (!tenant) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <MessageSquare className="w-6 h-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">اختر أو أنشئ شركة أولاً</h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          لمتابعة محادثات واتساب وعروض الأسعار، يرجى اختيار أو إنشاء شركة من شاشة الإعدادات.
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

  const isHumanMode = selectedLead ? isHumanTakeoverStage(selectedLead.stage) : false;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">المحادثات وعروض الأسعار</h1>
          <p className="mt-1 text-sm text-slate-500">
            {tenant.name} · {leads.length} عميل محتمل · الحد الأقصى للخصم{' '}
            <span className="font-mono tabular-nums">{tenant.max_discount_percent}%</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddLeadOpen(true)}
          className="min-h-[44px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة عميل</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
          {error}
        </div>
      )}

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Leads List Column (hidden on mobile when a lead is open) */}
        <section
          className={`lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden ${
            selectedLead ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="p-3.5 border-b border-slate-200 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={leadSearch}
                onChange={(e) => setLeadSearch(e.target.value)}
                placeholder="بحث بالاسم أو رقم الجوال..."
                className="w-full min-h-[44px] pr-10 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { key: 'all', label: 'الكل' },
                  { key: 'ai', label: 'الوكيل نشط' },
                  { key: 'human', label: 'تدخل بشري' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setLeadFilter(tab.key)}
                  className={`min-h-[38px] px-2 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    leadFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loadingLeads ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-slate-800">لا يوجد عملاء في هذه القائمة</p>
              <p className="mt-1 text-xs text-slate-500">
                سيظهر العملاء تلقائياً عند وصول رسائل واتساب أو يمكنك إضافة عميل يدوياً.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
              {filteredLeads.map((lead) => {
                const isSelected = lead.id === selectedLeadId;
                const human = isHumanTakeoverStage(lead.stage);

                return (
                  <li key={lead.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(lead.id)}
                      className={`w-full text-right p-4 transition-colors flex items-start justify-between gap-3 min-h-[68px] ${
                        isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {lead.customer_name || 'عميل واتساب'}
                        </div>
                        <div
                          className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 flex items-center gap-1.5"
                          dir="ltr"
                        >
                          <Phone className="w-3 h-3 shrink-0" />
                          <span className="truncate">{lead.customer_phone}</span>
                        </div>
                      </div>

                      <div
                        className={`text-xs font-medium flex items-center gap-1 shrink-0 mt-0.5 ${
                          human ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {human ? (
                          <Hand className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Bot className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="whitespace-nowrap">
                          {human ? 'تدخل بشري' : getStageLabel(lead.stage)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Detail Workspace Column */}
        <section
          className={`lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden ${
            selectedLead ? 'block' : 'hidden lg:block'
          }`}
        >
          {!selectedLead ? (
            <div className="p-12 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <MessageSquare className="w-6 h-6" />
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900">اختر عميلاً لعرض المحادثة</h2>
              <p className="mt-1.5 text-sm text-slate-500">
                ستظهر هنا رسائل الواتساب المتبادلة وعروض الأسعار المرتبطة بالعميل، مع التحكم في
                إيقاف أو تشغيل الرد التلقائي.
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Top Customer & AI/Human Takeover Control Bar */}
              <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(null)}
                      className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-xl shrink-0"
                      aria-label="العودة لقائمة العملاء"
                    >
                      <ArrowRight className="w-5 h-5" />
                    </button>

                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                        {selectedLead.customer_name || 'عميل واتساب'}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums" dir="ltr">
                          {selectedLead.customer_phone}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={isHumanMode ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                          {isHumanMode
                            ? 'تدخل بشري — الرد التلقائي متوقف'
                            : 'الوكيل الذكي نشط'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Stage Selector */}
                  <select
                    aria-label="مرحلة العميل"
                    value={selectedLead.stage}
                    disabled={togglingStage}
                    onChange={(e) => handleChangeStage(e.target.value as LeadStage)}
                    className="hidden sm:block min-h-[40px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="ai_active">الوكيل الذكي نشط</option>
                    <option value="human_takeover">تدخل بشري (إيقاف الرد التلقائي)</option>
                    <option value="qualified">عميل مؤهل</option>
                    <option value="quoted">تم إرسال عرض سعر</option>
                    <option value="closed_won">صفقة مغلقة بنجاح</option>
                    <option value="closed_lost">صفقة ملغاة</option>
                  </select>
                </div>

                {/* Clear Dedicated Toggle Button between AI Active and Human Takeover */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={togglingStage}
                    onClick={handleToggleAiMode}
                    className={`min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 ${
                      isHumanMode
                        ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white'
                        : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                    }`}
                  >
                    {isHumanMode ? (
                      <>
                        <Bot className="w-4 h-4 shrink-0" />
                        <span>تفعيل الوكيل الذكي نشط</span>
                      </>
                    ) : (
                      <>
                        <Hand className="w-4 h-4 shrink-0" />
                        <span>تحويل إلى تدخل بشري (إيقاف الرد التلقائي)</span>
                      </>
                    )}
                  </button>

                  {/* Sub-view tabs for Mobile & Tablet (< xl) */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl xl:hidden">
                    <button
                      type="button"
                      onClick={() => setDetailTab('messages')}
                      className={`flex-1 min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        detailTab === 'messages'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      المحادثة ({messages.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('quotes')}
                      className={`flex-1 min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        detailTab === 'quotes'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      عروض الأسعار ({quotes.length})
                    </button>
                  </div>
                </div>
              </div>

              {/* Content Split: Chat Thread + Quotes Panel */}
              <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x xl:divide-x-reverse divide-slate-200">
                {/* Messages Panel */}
                <div
                  className={`xl:col-span-7 flex flex-col ${
                    detailTab === 'messages' ? 'flex' : 'hidden xl:flex'
                  }`}
                >
                  <div className="p-4 sm:p-5 space-y-3 min-h-[320px] max-h-[52vh] overflow-y-auto bg-slate-50/50">
                    {loadingDetail ? (
                      <div className="space-y-3">
                        <div className="h-14 bg-slate-200/70 rounded-2xl w-3/4 animate-pulse" />
                        <div className="h-14 bg-emerald-100/70 rounded-2xl w-2/3 mr-auto animate-pulse" />
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-12 text-center text-sm text-slate-500">
                        لا توجد رسائل مسجلة لهذا العميل حتى الآن.
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isCustomer = msg.role === 'customer' || msg.role === 'user';
                        const isHumanAgent = msg.role === 'agent';

                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              isCustomer ? 'items-start' : 'items-end'
                            }`}
                          >
                            <div
                              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                                isCustomer
                                  ? 'bg-white border border-slate-200 text-slate-900'
                                  : isHumanAgent
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-emerald-700 text-white'
                              }`}
                            >
                              <div
                                className={`text-[11px] font-medium mb-1 flex items-center gap-1.5 ${
                                  isCustomer ? 'text-slate-500' : 'text-white/80'
                                }`}
                              >
                                {isCustomer ? (
                                  <>
                                    <User className="w-3 h-3" />
                                    <span>العميل</span>
                                  </>
                                ) : isHumanAgent ? (
                                  <>
                                    <Hand className="w-3 h-3" />
                                    <span>رد الموظف</span>
                                  </>
                                ) : (
                                  <>
                                    <Bot className="w-3 h-3" />
                                    <span>وكيل Sello</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{formatTime(msg.created_at)}</span>
                              </div>
                              <p className="whitespace-pre-wrap">{msg.content}</p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Manual Employee Reply Composer */}
                  <form
                    onSubmit={handleSendManualReply}
                    className="p-3 sm:p-4 border-t border-slate-200 bg-white flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        isHumanMode
                          ? 'اكتب رد الموظف لحفظه في المحادثة...'
                          : 'أضف رسالة متابعة يدوية...'
                      }
                      className="flex-1 min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="min-h-[44px] min-w-[44px] px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      <span className="hidden sm:inline">إرسال</span>
                    </button>
                  </form>
                </div>

                {/* Quotes Panel */}
                <div
                  className={`xl:col-span-5 flex flex-col ${
                    detailTab === 'quotes' ? 'flex' : 'hidden xl:flex'
                  }`}
                >
                  <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-slate-600" />
                      <h3 className="text-sm font-bold text-slate-900">
                        عروض الأسعار ({quotes.length})
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={openQuoteModal}
                      disabled={catalog.filter((c) => c.is_available).length === 0}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>عرض سعر جديد</span>
                    </button>
                  </div>

                  <div className="p-4 space-y-3 max-h-[58vh] overflow-y-auto">
                    {loadingDetail ? (
                      <div className="h-28 bg-slate-100 rounded-xl animate-pulse" />
                    ) : quotes.length === 0 ? (
                      <div className="py-10 text-center">
                        <p className="text-sm font-medium text-slate-700">
                          لا توجد عروض أسعار لهذا العميل بعد
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          تُحفظ هنا عروض الأسعار المحسوبة تلقائياً بواسطة الوكيل أو المنشأة يدوياً.
                        </p>
                      </div>
                    ) : (
                      quotes.map((quote) => (
                        <div
                          key={quote.id}
                          className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-slate-500 tabular-nums">
                              {formatTime(quote.created_at)}
                            </span>

                            <select
                              aria-label="حالة عرض السعر"
                              value={quote.status}
                              onChange={(e) =>
                                handleQuoteStatusChange(quote.id, e.target.value as QuoteStatus)
                              }
                              className="min-h-[34px] px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                            >
                              {Object.entries(QUOTE_STATUS_LABELS).map(([val, label]) => (
                                <option key={val} value={val}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Items Breakdown */}
                          {quote.items.length > 0 && (
                            <ul className="divide-y divide-slate-100 text-xs">
                              {quote.items.map((item, idx) => (
                                <li
                                  key={`${quote.id}-item-${idx}`}
                                  className="py-1.5 flex items-center justify-between gap-2"
                                >
                                  <span className="text-slate-700 truncate">
                                    {item.name} ×{' '}
                                    <span className="font-mono tabular-nums">{item.quantity}</span>
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-900 font-medium shrink-0">
                                    {item.line_total.toLocaleString('en-US', {
                                      minimumFractionDigits: 0,
                                      maximumFractionDigits: 2,
                                    })}{' '}
                                    {tenant.currency}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}

                          {/* Math Summary */}
                          <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
                            <div className="flex items-center justify-between text-slate-500">
                              <span>المجموع الفرعي</span>
                              <span className="font-mono tabular-nums">
                                {quote.subtotal.toLocaleString('en-US', {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })}{' '}
                                {tenant.currency}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-slate-500">
                              <span>الخصم</span>
                              <span className="font-mono tabular-nums">
                                {quote.discount_percent}%
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-sm font-bold text-slate-900 pt-1">
                              <span>الإجمالي النهائي</span>
                              <span className="font-mono tabular-nums text-emerald-800">
                                {quote.total_price.toLocaleString('en-US', {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })}{' '}
                                {tenant.currency}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Add Lead Modal */}
      {addLeadOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl">
            <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">إضافة عميل محتمل</h3>
              <button
                type="button"
                onClick={() => setAddLeadOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLead} className="p-6 space-y-4">
              <div>
                <label htmlFor="lead-phone" className="block text-sm font-medium text-slate-800 mb-1.5">
                  رقم واتساب العميل *
                </label>
                <input
                  id="lead-phone"
                  type="tel"
                  required
                  value={newLeadPhone}
                  onChange={(e) => setNewLeadPhone(e.target.value)}
                  placeholder="+966501234567"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  dir="ltr"
                />
              </div>

              <div>
                <label htmlFor="lead-name" className="block text-sm font-medium text-slate-800 mb-1.5">
                  اسم العميل (اختياري)
                </label>
                <input
                  id="lead-name"
                  type="text"
                  value={newLeadName}
                  onChange={(e) => setNewLeadName(e.target.value)}
                  placeholder="مثال: أحمد المنصور"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAddLeadOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={creatingLead}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-60"
                >
                  {creatingLead ? 'جاري الإضافة...' : 'حفظ العميل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Quote Modal */}
      {quoteModalOpen && selectedLead && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                إنشاء عرض سعر — {selectedLead.customer_name || selectedLead.customer_phone}
              </h3>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateQuote} className="p-6 space-y-4">
              <div className="space-y-2.5">
                <div className="text-sm font-medium text-slate-800">اختر الكميات من الكتالوج</div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-56 overflow-y-auto">
                  {catalog
                    .filter((item) => item.is_available)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="p-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{item.name}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {item.unit_price} {tenant.currency} · الحد الأدنى {item.min_qty}
                          </div>
                        </div>
                        <input
                          type="number"
                          min={0}
                          value={quoteQuantities[item.id] ?? 0}
                          onChange={(e) =>
                            setQuoteQuantities((prev) => ({
                              ...prev,
                              [item.id]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-20 min-h-[40px] px-2.5 border border-slate-200 rounded-lg text-sm font-mono tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          dir="ltr"
                        />
                      </div>
                    ))}
                </div>
              </div>

              <div>
                <label htmlFor="quote-discount" className="block text-sm font-medium text-slate-800 mb-1.5">
                  نسبة الخصم (%) — الحد الأقصى للشركة {tenant.max_discount_percent}%
                </label>
                <input
                  id="quote-discount"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={quoteDiscount}
                  onChange={(e) => setQuoteDiscount(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  dir="ltr"
                />
                {quotePreview.exceedsMaxDiscount && (
                  <p className="mt-1.5 text-xs text-red-700 font-medium">
                    الخصم يتجاوز الحد الأقصى المسموح للشركة ({tenant.max_discount_percent}%).
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>المجموع الفرعي</span>
                  <span className="font-mono tabular-nums">
                    {quotePreview.subtotal} {tenant.currency}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900">
                  <span>الإجمالي بعد الخصم</span>
                  <span className="font-mono tabular-nums text-emerald-800">
                    {quotePreview.totalPrice} {tenant.currency}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setQuoteModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={
                    creatingQuote ||
                    quotePreview.selectedItems.length === 0 ||
                    quotePreview.exceedsMaxDiscount
                  }
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-50"
                >
                  {creatingQuote ? 'جاري الحفظ...' : 'حفظ عرض السعر'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
