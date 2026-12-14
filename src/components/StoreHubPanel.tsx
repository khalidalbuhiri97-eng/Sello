import React, { useEffect, useState } from "react";
import { Store, Link2, RefreshCw, Package, ShoppingBag, Users, ShieldCheck, AlertCircle, Unplug, Copy, CheckCircle2, KeyRound } from "lucide-react";

type Connection = {
  id: string; provider: string; store_name: string | null; store_url: string | null;
  connection_status: string; last_sync_at: string | null; last_error: string | null;
};
export function StoreHubPanel({ supabase, tenantId }: { supabase: any; tenantId: string }) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selected, setSelected] = useState("");
  const [counts, setCounts] = useState({ products: 0, orders: 0, customers: 0 });
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [linkCode, setLinkCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const { data, error } = await supabase.from("store_connections").select("id,provider,store_name,store_url,connection_status,last_sync_at,last_error").eq("tenant_id", tenantId).order("created_at", { ascending: false });
    if (error) throw error;
    const rows = (data || []) as Connection[];
    setConnections(rows);
    const current = rows.find(x => x.id === selected) || rows.find(x => x.connection_status === "connected") || rows[0];
    if (current) setSelected(current.id);
    if (current?.connection_status === "connected") await loadCounts(current.id);
  };
  const loadCounts = async (connectionId: string) => {
    const [p, o, c] = await Promise.all([
      supabase.from("store_products").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("connection_id", connectionId),
      supabase.from("store_orders").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("connection_id", connectionId),
      supabase.from("store_customers").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("connection_id", connectionId),
    ]);
    if (p.error || o.error || c.error) throw p.error || o.error || c.error;
    setCounts({ products: p.count || 0, orders: o.count || 0, customers: c.count || 0 });
  };
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("store_connected") === "salla") setMessage("اكتمل تفويض المتجر. حدّث القائمة لعرض الاتصال.");
    if (params.get("store_connect_error")) setError(params.get("store_connect_error") || "تعذر ربط المتجر.");
    load().catch(e => setError(e.message));
  }, [tenantId]);

  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("salla-store-hub", { body: { tenant_id: tenantId, ...body } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
  };
  const connect = async () => {
    setBusy(true); setError(""); setMessage(""); setLinkCode("");
    try {
      const result = await call({ action: "prepare_easy_mode" });
      if (!result.link_code) throw new Error("لم يتم إنشاء رمز الربط.");
      setLinkCode(result.link_code); setExpiresAt(result.expires_at || "");
      setMessage("تم إنشاء رمز ربط لمرة واحدة. أكمل الخطوة التالية في إعدادات تطبيق سلة.");
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر إنشاء رمز الربط."); }
    finally { setBusy(false); }
  };
  const sync = async (start = 1) => {
    if (!selected) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await call({ action: "sync", connection_id: selected, page: start });
      setPage(result.next_page || 1);
      setMessage(`تمت مزامنة ${result.products_seen} منتج، و${result.orders_seen} طلب، و${result.customers_seen} عميل.` + (result.next_page ? " توجد صفحات أخرى؛ اضغط متابعة المزامنة." : " اكتملت المزامنة الحالية."));
      await loadCounts(selected); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذرت المزامنة."); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!selected || !window.confirm("سيتم فصل المتجر وحذف رموز التفويض المخزنة. هل تريد المتابعة؟")) return;
    setBusy(true); setError(""); setMessage("");
    try { await call({ action: "disconnect", connection_id: selected }); setMessage("تم فصل المتجر."); setPage(1); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "تعذر فصل المتجر."); }
    finally { setBusy(false); }
  };
  const active = connections.find(x => x.id === selected);
  const connected = active?.connection_status === "connected";
  const Stat = ({ label, value, icon: Icon }: { label: string; value: number; icon: any }) => <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center justify-between text-sm text-slate-500"><span>{label}</span><Icon size={18} className="text-emerald-700"/></div><div className="mt-2 text-2xl font-black tabular-nums">{value.toLocaleString("ar-SA")}</div></div>;
  return <div className="space-y-5" dir="rtl">
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex gap-3">
      <ShieldCheck className="shrink-0 text-emerald-700" size={22}/>
      <div><b className="text-emerald-950">مركز المتاجر والبيانات</b><p className="mt-1 text-sm leading-6 text-emerald-900">اربط متجرك لتجميع المنتجات والطلبات والعملاء في Sello. صلاحيات هذا الربط للقراءة فقط؛ لا ينفذ تغييرات على متجرك.</p></div>
    </section>
    <section className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><Store/></span><div><h2 className="font-black">سلة</h2><p className="text-xs text-slate-500">ربط آمن عبر تفويض تطبيق سلة</p></div></div><button disabled={busy} onClick={connect} className="btn-primary"><Link2 size={16}/>إنشاء رمز ربط سلة</button></div>
      {linkCode && <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-3">
        <div className="flex items-center gap-2 font-bold text-emerald-950"><KeyRound size={17}/>رمز ربط المتجر</div>
        <div className="flex items-center gap-2"><code dir="ltr" className="flex-1 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-center text-2xl font-black tracking-[0.2em] text-slate-900">{linkCode}</code><button type="button" className="btn-secondary" onClick={()=>{navigator.clipboard?.writeText(linkCode);setCopied(true);}}><Copy size={16}/>{copied?"تم النسخ":"نسخ"}</button></div>
        {expiresAt&&<p className="text-xs text-emerald-900">ينتهي الرمز: {new Date(expiresAt).toLocaleString("ar-SA")} — صالح للاستخدام مرة واحدة.</p>}
        <ol className="list-decimal space-y-2 pr-5 text-sm leading-6 text-emerald-950">
          <li>افتح تطبيق Sello في بوابة مطوري سلة، ثم إعدادات التطبيق.</li>
          <li>أضف حقل إعداد نصي باسم برمجي <code dir="ltr" className="rounded bg-white px-1.5 py-0.5">sello_connection_code</code> وسمّه «رمز ربط Sello».</li>
          <li>احفظ التطبيق، ثم افتح إعداداته من لوحة المتجر الذي تريد ربطه والصق الرمز واحفظ.</li>
          <li>سيصل إشعار الإعداد إلى Sello، وبعد اعتماد التطبيق سيظهر المتجر هنا.</li>
        </ol>
        <p className="text-xs text-emerald-800">لا ترسل الرمز إلى أي شخص؛ فهو يربط متجر سلة بمساحة العمل الحالية.</p>
      </div>}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-6 text-slate-700"><b>إعداد بوابة المطورين:</b> اجعل Webhook URL هو <code dir="ltr" className="break-all">https://gwqlloozuibjlzgmzabb.supabase.co/functions/v1/salla-webhook</code>. فعّل أحداث التطبيق <code>app.store.authorize</code> و<code>app.settings.updated</code> و<code>app.uninstalled</code>، وأضف أحداث المنتجات والطلبات والعملاء التي تريد مزامنتها. فعّل صلاحيات القراءة <code>products.read</code> و<code>orders.read</code> و<code>customers.read</code> و<code>offline_access</code>.</div>
    </section>
    {connections.length > 0 && <section className="panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-black">المتاجر المرتبطة</h3><button onClick={() => load().catch(e => setError(e.message))} className="btn-secondary"><RefreshCw size={15}/>تحديث</button></div>
      <div className="grid gap-2">{connections.map(row => <button key={row.id} onClick={() => { setSelected(row.id); setPage(1); if (row.connection_status === "connected") loadCounts(row.id).catch(e => setError(e.message)); }} className={"rounded-xl border p-3 text-right " + (selected === row.id ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white")}><div className="flex items-center justify-between gap-2"><b>{row.store_name || "متجر سلة"}</b><span className={"rounded-full px-2 py-1 text-[11px] font-bold " + (row.connection_status === "connected" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600")}>{row.connection_status === "connected" ? "متصل" : row.connection_status === "pending" ? "بانتظار التفويض" : row.connection_status}</span></div>{row.store_url && <p dir="ltr" className="mt-1 text-left text-xs text-slate-500">{row.store_url}</p>}{row.last_sync_at && <p className="mt-1 text-xs text-slate-400">آخر مزامنة: {new Date(row.last_sync_at).toLocaleString("ar-SA")}</p>}{row.last_error && <p className="mt-1 text-xs text-red-600">{row.last_error}</p>}</button>)}</div>
      {connected && <><div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Stat label="المنتجات" value={counts.products} icon={Package}/><Stat label="الطلبات" value={counts.orders} icon={ShoppingBag}/><Stat label="العملاء" value={counts.customers} icon={Users}/></div><div className="flex flex-wrap gap-2"><button disabled={busy} onClick={() => sync(1)} className="btn-primary"><RefreshCw size={16}/>مزامنة بيانات المتجر</button>{page > 1 && <button disabled={busy} onClick={() => sync(page)} className="btn-secondary">متابعة المزامنة من الصفحة {page}</button>}<button disabled={busy} onClick={disconnect} className="btn-secondary text-red-600"><Unplug size={16}/>فصل المتجر</button></div></>}
    </section>}
    {message && <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
    {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={17} className="mt-0.5 shrink-0"/>{error}</p>}
  </div>;
}
