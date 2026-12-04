import { useCallback, useEffect, useState } from "react";
import { FileText, RefreshCw } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Props = { supabase: SupabaseClient; tenantId: string };
type Quote = {
  id: string; quote_number: number; lead_id: string; status: string; currency_code: string;
  subtotal: number; requested_discount_percent: number; applied_discount_percent: number;
  discount_amount: number; tax_percent: number; tax_amount: number; total: number;
  notes: string | null; valid_until: string | null; created_at: string;
};
type Item = { id: string; quote_id: string; item_name: string; sku: string | null; quantity: number; unit_price: number; line_total: number };
const money = (value: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(Number(value || 0));

export function QuotesScreen({ supabase, tenantId }: Props) {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("quotes").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200);
    if (error) setNotice(error.message);
    else setQuotes((data || []) as Quote[]);
    setLoading(false);
  }, [supabase, tenantId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const toggle = async (quote: Quote) => {
    if (expanded === quote.id) { setExpanded(null); return; }
    setExpanded(quote.id);
    if (items[quote.id]) return;
    const { data, error } = await supabase.from("quote_items").select("*").eq("tenant_id", tenantId).eq("quote_id", quote.id).order("created_at");
    if (error) setNotice(error.message);
    else setItems((current) => ({ ...current, [quote.id]: (data || []) as Item[] }));
  };
  const updateStatus = async (quote: Quote, status: string) => {
    const { error } = await supabase.from("quotes").update({ status }).eq("tenant_id", tenantId).eq("id", quote.id);
    if (error) setNotice(error.message); else { setNotice("تم تحديث حالة العرض."); await refresh(); }
  };
  const statusLabel: Record<string, string> = { draft: "مسودة", sent: "مرسل", accepted: "مقبول", rejected: "مرفوض", expired: "منتهي", cancelled: "ملغي" };
  return <div className="space-y-5">
    <div className="flex items-end justify-between gap-3"><div><h2 className="text-xl font-black">عروض الأسعار</h2><p className="text-sm text-slate-500 mt-1">العروض التي أنشأها وكيل المبيعات أو فريقك من كتالوج الشركة.</p></div><button onClick={() => void refresh()} className="icon-btn"><RefreshCw size={16}/></button></div>
    {notice && <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">{notice}</div>}
    <div className="panel overflow-hidden">
      {loading ? <div className="p-5 space-y-3">{[1,2,3].map((x) => <div key={x} className="h-16 rounded-xl bg-slate-100 animate-pulse"/>)}</div> :
        quotes.map((quote) => <div key={quote.id} className="border-b border-slate-100 last:border-0">
          <button onClick={() => void toggle(quote)} className="w-full p-4 sm:p-5 text-right hover:bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 grid place-items-center"><FileText size={18}/></span><div><div className="font-bold">عرض #{quote.quote_number}</div><div className="text-xs text-slate-400 mt-1">{new Date(quote.created_at).toLocaleDateString("ar")} · العميل {quote.lead_id.slice(0, 8)}</div></div></div><div className="text-left"><div className="font-black tabular-nums">{money(Number(quote.total), quote.currency_code)}</div><span className="pill mt-1">{statusLabel[quote.status] || quote.status}</span></div></div>
          </button>
          {expanded === quote.id && <div className="px-4 pb-4 sm:px-5"><div className="rounded-xl bg-slate-50 p-3 space-y-2 text-sm">
            {(items[quote.id] || []).map((item) => <div key={item.id} className="flex justify-between gap-3"><span>{item.item_name} × {item.quantity}</span><b className="tabular-nums">{money(Number(item.line_total), quote.currency_code)}</b></div>)}
            <div className="border-t border-slate-200 pt-2 grid grid-cols-2 gap-2 text-xs text-slate-500"><span>المجموع: {money(Number(quote.subtotal), quote.currency_code)}</span><span>الخصم: {quote.applied_discount_percent}%</span><span>الضريبة: {money(Number(quote.tax_amount), quote.currency_code)}</span><span className="font-bold text-slate-800">الإجمالي: {money(Number(quote.total), quote.currency_code)}</span></div>
            {quote.notes && <p className="text-xs text-slate-500">{quote.notes}</p>}
          </div><div className="flex flex-wrap gap-2 mt-3">{quote.status === "draft" && <button onClick={() => void updateStatus(quote, "sent")} className="btn-secondary">تحديد كمرسل</button>}{quote.status === "sent" && <><button onClick={() => void updateStatus(quote, "accepted")} className="btn-primary">قبول العرض</button><button onClick={() => void updateStatus(quote, "rejected")} className="btn-secondary">رفض العرض</button></>}</div></div>}
        </div>)}
      {!loading && !quotes.length && <div className="empty"><FileText className="mx-auto mb-3" size={28}/><div className="font-semibold text-slate-600">لا توجد عروض أسعار بعد</div><p className="mt-1">سيظهر هنا كل عرض ينشئه وكيل المبيعات من كتالوجك.</p></div>}
    </div>
  </div>;
}
