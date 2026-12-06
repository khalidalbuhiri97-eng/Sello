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
  const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[ch] || ch);
  const printQuotePdf = async (quote: Quote) => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) { setNotice("اسمح بفتح النوافذ المنبثقة لحفظ عرض السعر PDF."); return; }
    printWindow.document.write("<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><title>عرض السعر #"+quote.quote_number+"</title></head><body style='font-family:Tahoma,Arial,sans-serif;padding:28px;color:#172033'>جارٍ تجهيز عرض السعر...</body></html>");
    const [{ data: lead }, { data: tenant }] = await Promise.all([
      supabase.from("leads").select("full_name,phone_e164,email,custom_attributes").eq("tenant_id", tenantId).eq("id", quote.lead_id).maybeSingle(),
      supabase.from("tenants").select("name,logo_url,brand_logo_url,currency_code,payment_terms,delivery_terms").eq("id", tenantId).maybeSingle(),
    ]);
    let quoteItems = items[quote.id];
    if (!quoteItems) {
      const result = await supabase.from("quote_items").select("*").eq("tenant_id", tenantId).eq("quote_id", quote.id).order("created_at");
      if (result.error) { printWindow.close(); setNotice(result.error.message); return; }
      quoteItems = (result.data || []) as Item[];
      setItems((current) => ({ ...current, [quote.id]: quoteItems! }));
    }
    const company = escapeHtml(tenant?.name || "الشركة");
    const customer = escapeHtml(lead?.full_name || "العميل");
    const rows = quoteItems.map((item) => "<tr><td>"+escapeHtml(item.item_name)+"</td><td>"+escapeHtml(item.sku||"—")+"</td><td>"+Number(item.quantity).toLocaleString("ar")+"</td><td>"+money(Number(item.unit_price),quote.currency_code)+"</td><td>"+money(Number(item.line_total),quote.currency_code)+"</td></tr>").join("");
    const customFields = Object.entries(lead?.custom_attributes || {}).map(([key,value])=>"<div><b>"+escapeHtml(key)+":</b> "+escapeHtml(Array.isArray(value)?value.join("، "):value)+"</div>").join("");
    const html = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>عرض السعر #"+quote.quote_number+"</title><style>body{font-family:Tahoma,Arial,sans-serif;color:#172033;margin:0;padding:32px;line-height:1.7}header{display:flex;justify-content:space-between;border-bottom:3px solid #087f5b;padding-bottom:18px;margin-bottom:24px}.brand{font-size:24px;font-weight:800;color:#087f5b}.muted{color:#64748b;font-size:13px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#f8fafc;padding:16px;border-radius:12px;margin:18px 0}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border:1px solid #e2e8f0;padding:10px;text-align:right}th{background:#f1f5f9}tfoot td{font-weight:bold}.totals{width:min(360px,100%);margin-right:auto}.total{font-size:20px;color:#087f5b;font-weight:800}.notes{background:#f8fafc;padding:14px;border-radius:10px;margin-top:18px}.footer{margin-top:36px;padding-top:14px;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px}@media print{body{padding:12mm}.no-print{display:none}}</style></head><body><header><div><div class='brand'>"+company+"</div><div class='muted'>عرض سعر رسمي</div></div><div><b>عرض رقم #"+quote.quote_number+"</b><div class='muted'>التاريخ: "+new Date(quote.created_at).toLocaleDateString("ar")+" </div><div class='muted'>الحالة: "+escapeHtml(statusLabel[quote.status]||quote.status)+"</div></div></header><section class='meta'><div><b>العميل:</b> "+customer+"</div><div><b>الهاتف:</b> "+escapeHtml(lead?.phone_e164||"—")+"</div><div><b>البريد:</b> "+escapeHtml(lead?.email||"—")+"</div><div><b>صالح حتى:</b> "+(quote.valid_until?new Date(quote.valid_until).toLocaleDateString("ar"):"حسب الاتفاق")+"</div>"+customFields+"</section><table><thead><tr><th>الخدمة / المنتج</th><th>الرمز</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody>"+rows+"</tbody></table><table class='totals'><tbody><tr><td>المجموع</td><td>"+money(Number(quote.subtotal),quote.currency_code)+"</td></tr><tr><td>الخصم ("+quote.applied_discount_percent+"%)</td><td>"+money(Number(quote.discount_amount),quote.currency_code)+"</td></tr><tr><td>الضريبة ("+quote.tax_percent+"%)</td><td>"+money(Number(quote.tax_amount),quote.currency_code)+"</td></tr><tr><td class='total'>الإجمالي النهائي</td><td class='total'>"+money(Number(quote.total),quote.currency_code)+"</td></tr></tbody></table>"+(quote.notes?"<div class='notes'><b>ملاحظات وشروط العرض</b><p>"+escapeHtml(quote.notes)+"</p></div>":"")+(tenant?.payment_terms?"<p><b>شروط الدفع:</b> "+escapeHtml(tenant.payment_terms)+"</p>":"")+(tenant?.delivery_terms?"<p><b>شروط التنفيذ / التسليم:</b> "+escapeHtml(tenant.delivery_terms)+"</p>":"")+"<div class='footer'>تم إعداد هذا العرض بناءً على الأسعار والبيانات المعتمدة في ملف الشركة. لا يعد العرض مقبولاً إلا وفق حالة الاعتماد المسجلة.</div><button class='no-print' onclick='window.print()' style='margin-top:24px;padding:12px 20px;background:#087f5b;color:white;border:0;border-radius:8px;font-weight:bold'>طباعة / حفظ PDF</button><script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>";
    printWindow.document.open(); printWindow.document.write(html); printWindow.document.close();
  };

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
          </div><div className="flex flex-wrap gap-2 mt-3"><button onClick={() => void printQuotePdf(quote)} className="btn-secondary"><FileText size={15}/>طباعة / حفظ PDF</button>{quote.status === "draft" && <button onClick={() => void updateStatus(quote, "sent")} className="btn-secondary">تحديد كمرسل</button>}{quote.status === "sent" && <><button onClick={() => void updateStatus(quote, "accepted")} className="btn-primary">قبول العرض</button><button onClick={() => void updateStatus(quote, "rejected")} className="btn-secondary">رفض العرض</button></>}</div></div>}
        </div>)}
      {!loading && !quotes.length && <div className="empty"><FileText className="mx-auto mb-3" size={28}/><div className="font-semibold text-slate-600">لا توجد عروض أسعار بعد</div><p className="mt-1">سيظهر هنا كل عرض ينشئه وكيل المبيعات من كتالوجك.</p></div>}
    </div>
  </div>;
}
