import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileUp, Loader2, RefreshCw, Save, ShieldCheck, UploadCloud } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {getFunctionErrorMessage} from "../lib/functionError";

type Invoice = {
  id: string; invoice_number: string | null; supplier_name: string | null; issue_date: string | null;
  currency_code: string; subtotal: number; tax_amount: number; discount_amount: number; total: number;
  status: string; confidence: number | null; overall_confidence: number | null; needs_human_review: boolean;
  unclear_fields: string[]; math_audit: any; source_file_path: string | null; review_notes: string | null;
  created_at: string;
};
type InvoiceItem = {
  id: string; description: string; sku: string | null; quantity: number; unit_price: number;
  line_total: number; confidence: number | null; unclear_fields: string[];
};
type Props = { supabase: SupabaseClient; tenantId: string; userId: string; currencyCode: string };

const money = (value: number, currency: string) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: currency || "USD", maximumFractionDigits: 2,
}).format(Number(value || 0));
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function InvoicesScreen({ supabase, tenantId, userId, currencyCode }: Props) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [taxAmount, setTaxAmount] = useState("0");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [reviewNotes, setReviewNotes] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("invoices").select("*")
      .eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200);
    if (error) setNotice(error.message);
    else {
      setInvoices((data || []) as Invoice[]);
      if (selected) {
        const fresh = (data || []).find((x: any) => x.id === selected.id) as Invoice | undefined;
        if (fresh) setSelected(fresh);
      }
    }
    setLoading(false);
  }, [supabase, tenantId, selected?.id]);

  useEffect(() => { void refresh(); }, [tenantId]);

  const openInvoice = async (invoice: Invoice) => {
    setSelected(invoice);
    setTaxAmount(String(invoice.tax_amount ?? 0));
    setDiscountAmount(String(invoice.discount_amount ?? 0));
    setReviewNotes(invoice.review_notes || "");
    const { data, error } = await supabase.from("invoice_items").select("*")
      .eq("tenant_id", tenantId).eq("invoice_id", invoice.id).order("created_at");
    if (error) setNotice(error.message);
    else setItems((data || []) as InvoiceItem[]);
  };

  const updateItem = (id: string, patch: Partial<InvoiceItem>) => {
    setItems((current) => current.map((item) => {
      if (item.id !== id) return item;
      const next = { ...item, ...patch };
      if (patch.quantity !== undefined || patch.unit_price !== undefined) {
        next.line_total = round2(Number(next.quantity) * Number(next.unit_price));
      }
      return next;
    }));
  };

  const calculated = useMemo(() => {
    const subtotal = round2(items.reduce((sum, item) => sum + round2(Number(item.quantity) * Number(item.unit_price)), 0));
    const tax = Math.max(0, round2(Number(taxAmount) || 0));
    const discount = Math.max(0, round2(Number(discountAmount) || 0));
    return { subtotal, tax, discount, total: round2(subtotal + tax - discount) };
  }, [items, taxAmount, discountAmount]);

  const upload = async (file?: File) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(file.type)) { setNotice("الملفات المدعومة: JPG وPNG وWebP وPDF."); return; }
    if (file.size > 20 * 1024 * 1024) { setNotice("الحد الأقصى لحجم الملف 20 ميجابايت."); return; }
    setUploading(true); setNotice("");
    try {
      const uploadId = crypto.randomUUID();
      const extension = file.type === "application/pdf" ? "pdf" : file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
      const storagePath = tenantId + "/" + uploadId + "/source." + extension;
      const { error: uploadError } = await supabase.storage.from("sello-invoices").upload(storagePath, file, {
        contentType: file.type, upsert: false,
      });
      if (uploadError) throw uploadError;
      const { data, error } = await supabase.functions.invoke("extract-invoice", {
        body: {
          tenant_id: tenantId, storage_path: storagePath, mime_type: file.type,
          file_name: file.name, source: "upload", idempotency_key: "invoice-upload:" + uploadId,
        },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error,"تعذر تحليل الفاتورة."));
      if (data?.error) throw new Error(data.error);
      setNotice(data?.duplicate ? "هذه الفاتورة موجودة مسبقاً؛ لم يتم خصم الحصة." : data?.invoice?.needs_human_review
        ? "تم استخراج الفاتورة وتحتاج إلى مراجعة بشرية." : "تم استخراج الفاتورة وفحص حساباتها بنجاح.");
      await refresh();
      if (data?.invoice?.id) {
        const { data: saved } = await supabase.from("invoices").select("*").eq("tenant_id", tenantId).eq("id", data.invoice.id).single();
        if (saved) await openInvoice(saved as Invoice);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر استخراج الفاتورة.");
    } finally { setUploading(false); }
  };

  const saveReview = async (approve: boolean) => {
    if (!selected) return;
    setSaving(true); setNotice("");
    try {
      for (const item of items) {
        const quantity = Number(item.quantity);
        const unitPrice = Number(item.unit_price);
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error("تحقق من الكمية والسعر لكل بند.");
        }
      }
      const updates = await Promise.all(items.map((item) => supabase.from("invoice_items").update({
        description: item.description, sku: item.sku, quantity: Number(item.quantity),
        unit_price: Number(item.unit_price), line_total: round2(Number(item.quantity) * Number(item.unit_price)),
      }).eq("tenant_id", tenantId).eq("invoice_id", selected.id).eq("id", item.id)));
      const failed = updates.find((result) => result.error);
      if (failed?.error) throw failed.error;

      const { error } = await supabase.from("invoices").update({
        subtotal: calculated.subtotal, tax_amount: calculated.tax, discount_amount: calculated.discount,
        total: calculated.total, review_notes: reviewNotes || null,
        status: approve ? "approved" : "review_required",
        needs_human_review: !approve, reviewed_by: userId, reviewed_at: new Date().toISOString(),
        math_audit: {
          passed: true, reviewed_manually: true, calculated_subtotal: calculated.subtotal,
          calculated_total: calculated.total, tolerance: 0.01,
        },
      }).eq("tenant_id", tenantId).eq("id", selected.id);
      if (error) throw error;
      setNotice(approve ? "تم حفظ التعديلات واعتماد الفاتورة." : "تم حفظ التعديلات وإبقاء الفاتورة للمراجعة.");
      await refresh();
      const { data: fresh } = await supabase.from("invoices").select("*").eq("tenant_id", tenantId).eq("id", selected.id).single();
      if (fresh) setSelected(fresh as Invoice);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر حفظ المراجعة.");
    } finally { setSaving(false); }
  };

  const exportExcel = async (mode: "template" | "data") => {
    setNotice("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "";
      const response = await fetch(import.meta.env.VITE_SUPABASE_URL + "/functions/v1/export-excel-template", {
        method: "POST",
        headers: {
          "Content-Type": "application/json", apikey: key,
          Authorization: "Bearer " + sessionData.session?.access_token,
        },
        body: JSON.stringify({ tenant_id: tenantId, mode }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "تعذر إنشاء ملف Excel.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = mode === "template" ? "sello-accounting-template.xlsx" : "sello-accounting-export.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) { setNotice(error instanceof Error ? error.message : "تعذر التصدير."); }
  };

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-black">الفواتير والتدقيق المحاسبي</h2><p className="text-sm text-slate-500 mt-1">استخراج ذكي، تدقيق حسابي حتمي، ومراجعة بشرية عند الحاجة.</p></div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void exportExcel("template")} className="btn-secondary"><FileSpreadsheet size={16}/>قالب Excel فارغ</button>
        <button onClick={() => void exportExcel("data")} className="btn-secondary"><Download size={16}/>تصدير البيانات</button>
        <label className="btn-primary cursor-pointer"><UploadCloud size={17}/>{uploading ? "جارٍ الاستخراج..." : "رفع فاتورة"}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" disabled={uploading} onChange={(e) => { void upload(e.target.files?.[0]); e.currentTarget.value = ""; }}/></label>
      </div>
    </div>

    {notice && <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm flex items-start gap-2"><AlertTriangle size={17} className="text-amber-600 shrink-0 mt-0.5"/><span>{notice}</span></div>}

    <div className="grid sm:grid-cols-3 gap-3">
      <div className="panel p-4"><div className="text-xs text-slate-500">إجمالي الفواتير</div><div className="text-2xl font-black mt-2 tabular-nums">{invoices.length}</div></div>
      <div className="panel p-4"><div className="text-xs text-slate-500">تحتاج مراجعة</div><div className="text-2xl font-black mt-2 tabular-nums text-amber-600">{invoices.filter((x) => x.needs_human_review).length}</div></div>
      <div className="panel p-4"><div className="text-xs text-slate-500">معتمدة</div><div className="text-2xl font-black mt-2 tabular-nums text-emerald-700">{invoices.filter((x) => x.status === "approved").length}</div></div>
    </div>

    <div className="grid xl:grid-cols-5 gap-4">
      <section className="panel xl:col-span-2 overflow-hidden">
        <div className="panel-head"><div><h3 className="font-bold">سجل الفواتير</h3><p className="text-xs text-slate-400 mt-1">اختر فاتورة لمراجعة تفاصيلها</p></div><button onClick={() => void refresh()} className="icon-btn"><RefreshCw size={16}/></button></div>
        <div className="divide-y divide-slate-100 max-h-[650px] overflow-y-auto">
          {loading ? <div className="p-5 space-y-3">{[1,2,3].map((x) => <div key={x} className="h-16 rounded-xl bg-slate-100 animate-pulse"/>)}</div> :
            invoices.map((invoice) => <button key={invoice.id} onClick={() => void openInvoice(invoice)} className={"w-full text-right p-4 hover:bg-slate-50 " + (selected?.id === invoice.id ? "bg-emerald-50" : "")}>
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="font-bold text-sm truncate">{invoice.supplier_name || "مورد غير محدد"}</div><div className="text-xs text-slate-400 mt-1">{invoice.invoice_number || invoice.id.slice(0, 8)} · {invoice.issue_date || "تاريخ غير واضح"}</div></div><span className={invoice.needs_human_review ? "pill text-amber-700 bg-amber-50" : invoice.status === "approved" ? "pill-green" : "pill"}>{invoice.needs_human_review ? "مراجعة مطلوبة" : invoice.status === "approved" ? "معتمدة" : "مستخرجة"}</span></div>
              <div className="flex justify-between mt-3 text-sm"><span className="font-bold tabular-nums">{money(Number(invoice.total), invoice.currency_code)}</span><span className="text-xs text-slate-400">ثقة {Math.round(Number(invoice.overall_confidence || 0) * 100)}%</span></div>
            </button>)}
          {!loading && !invoices.length && <div className="empty"><FileUp className="mx-auto mb-3" size={26}/><div className="font-semibold text-slate-600">لا توجد فواتير بعد</div><p className="mt-1">ارفع صورة أو PDF لبدء الاستخراج والتدقيق.</p></div>}
        </div>
      </section>

      <section className="panel xl:col-span-3 min-w-0">
        {!selected ? <div className="empty h-full min-h-64"><ShieldCheck className="mx-auto mb-3" size={30}/><div className="font-semibold text-slate-600">اختر فاتورة للمراجعة</div><p className="mt-1">ستظهر البنود والفروقات الحسابية هنا.</p></div> :
          <div>
            <div className="panel-head"><div className="min-w-0"><h3 className="font-bold truncate">{selected.supplier_name || "فاتورة غير معنونة"}</h3><p className="text-xs text-slate-400 mt-1">{selected.invoice_number || selected.id} · {selected.issue_date || "تاريخ غير واضح"}</p></div><span className={selected.needs_human_review ? "pill text-amber-700 bg-amber-50" : "pill-green"}>{selected.needs_human_review ? "تحتاج مراجعة" : "اجتازت الفحص"}</span></div>
            <div className="p-4 sm:p-5 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-slate-50 p-3"><div className="text-[11px] text-slate-500">الثقة العامة</div><div className="font-black text-lg tabular-nums">{Math.round(Number(selected.overall_confidence || 0) * 100)}%</div></div>
                <div className="rounded-xl bg-slate-50 p-3"><div className="text-[11px] text-slate-500">عدد البنود</div><div className="font-black text-lg tabular-nums">{items.length}</div></div>
                <div className="rounded-xl bg-slate-50 p-3"><div className="text-[11px] text-slate-500">التدقيق الرياضي</div><div className={"font-bold text-sm mt-1 " + (selected.math_audit?.passed ? "text-emerald-700" : "text-amber-700")}>{selected.math_audit?.passed ? "متطابق" : "يوجد فرق"}</div></div>
                <div className="rounded-xl bg-slate-50 p-3"><div className="text-[11px] text-slate-500">التصعيد إلى Pro</div><div className="font-bold text-sm mt-1">{selected.math_audit?.escalated_to_pro ? "نعم" : "لا"}</div></div>
              </div>

              {selected.unclear_fields?.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><strong>حقول غير واضحة:</strong> {selected.unclear_fields.join("، ")}</div>}
              {selected.math_audit && <div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-600"><div className="font-bold mb-2">ملخص التدقيق الحسابي</div><div className="grid sm:grid-cols-2 gap-2"><span>فرق المجموع الفرعي: <b className="tabular-nums">{selected.math_audit.subtotal_difference ?? "—"}</b></span><span>فرق الإجمالي: <b className="tabular-nums">{selected.math_audit.total_difference ?? "—"}</b></span></div></div>}

              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead className="text-xs text-slate-500 bg-slate-50"><tr><th className="p-3 text-right">الوصف</th><th className="p-3">الكمية</th><th className="p-3">سعر الوحدة</th><th className="p-3">الإجمالي</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => <tr key={item.id} className={item.unclear_fields?.length ? "bg-amber-50/60" : ""}>
                      <td className="p-2"><input className="field min-w-36" value={item.description} onChange={(e) => updateItem(item.id, { description: e.target.value })}/>{item.unclear_fields?.length > 0 && <div className="text-[10px] text-amber-700 mt-1">{item.unclear_fields.join("، ")}</div>}</td>
                      <td className="p-2"><input type="number" min="0.0001" step="0.0001" className="field w-24 text-center tabular-nums" value={item.quantity} onChange={(e) => updateItem(item.id, { quantity: Number(e.target.value) })}/></td>
                      <td className="p-2"><input type="number" min="0" step="0.01" className="field w-28 text-center tabular-nums" value={item.unit_price} onChange={(e) => updateItem(item.id, { unit_price: Number(e.target.value) })}/></td>
                      <td className="p-3 text-center font-bold tabular-nums">{money(round2(Number(item.quantity) * Number(item.unit_price)), selected.currency_code)}</td>
                    </tr>)}
                  </tbody>
                </table>
                {!items.length && <div className="empty">لم يتم استخراج بنود الفاتورة.</div>}
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <label className="text-xs text-slate-500">الضريبة<input type="number" min="0" step="0.01" className="field mt-1 tabular-nums" value={taxAmount} onChange={(e) => setTaxAmount(e.target.value)}/></label>
                <label className="text-xs text-slate-500">الخصم<input type="number" min="0" step="0.01" className="field mt-1 tabular-nums" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)}/></label>
                <div className="rounded-xl bg-emerald-50 p-3"><div className="text-xs text-emerald-700">الإجمالي بعد التعديل</div><div className="text-xl font-black text-emerald-900 tabular-nums mt-1">{money(calculated.total, selected.currency_code)}</div></div>
              </div>
              <label className="text-xs text-slate-500">ملاحظات المراجع<textarea className="field mt-1 min-h-20" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="اكتب سبب التعديل أو ملاحظات الاعتماد..."/></label>
              <div className="flex flex-wrap justify-end gap-2">
                <button disabled={saving} onClick={() => void saveReview(false)} className="btn-secondary"><Save size={16}/>حفظ للمراجعة</button>
                <button disabled={saving} onClick={() => void saveReview(true)} className="btn-primary">{saving ? <Loader2 className="animate-spin" size={16}/> : <CheckCircle2 size={16}/>}حفظ واعتماد الفاتورة</button>
              </div>
            </div>
          </div>}
      </section>
    </div>
  </div>;
}
