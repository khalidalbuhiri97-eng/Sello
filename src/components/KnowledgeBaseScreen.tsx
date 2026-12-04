import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { BookOpen, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Props = { supabase: SupabaseClient; tenantId: string; userId: string };
type Entry = { id: string; title: string; content: string; source_type: string; is_active: boolean; created_at: string };

export function KnowledgeBaseScreen({ supabase, tenantId, userId }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [sourceType, setSourceType] = useState("manual");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("knowledge_base").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false });
    if (error) setNotice(error.message); else setEntries((data || []) as Entry[]);
    setLoading(false);
  }, [supabase, tenantId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const add = async (event: FormEvent) => {
    event.preventDefault(); if (!title.trim() || !content.trim()) return;
    setSaving(true); setNotice("");
    const { error } = await supabase.from("knowledge_base").insert({
      tenant_id: tenantId, title: title.trim(), content: content.trim(), source_type: sourceType, created_by: userId,
    });
    if (error) setNotice(error.message);
    else { setTitle(""); setContent(""); setNotice("تمت إضافة المعرفة إلى وكيل المبيعات."); await refresh(); }
    setSaving(false);
  };
  const remove = async (entry: Entry) => {
    const { error } = await supabase.from("knowledge_base").delete().eq("tenant_id", tenantId).eq("id", entry.id);
    if (error) setNotice(error.message); else { setNotice("تم حذف الإدخال."); await refresh(); }
  };
  return <div className="grid xl:grid-cols-5 gap-5">
    <section className="panel xl:col-span-2">
      <div className="panel-head"><div><h2 className="font-bold">قاعدة معرفة الشركة</h2><p className="text-xs text-slate-400 mt-1">معلومات يعتمد عليها الوكيل في الردود.</p></div><BookOpen className="text-emerald-700"/></div>
      <form onSubmit={add} className="p-5 space-y-3">
        <label className="label">عنوان المعرفة<input required className="field mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="سياسة الاستبدال أو شروط التسليم"/></label>
        <label className="label">نوع المحتوى<select className="field mt-1" value={sourceType} onChange={(e) => setSourceType(e.target.value)}><option value="manual">معلومة يدوية</option><option value="faq">سؤال شائع</option><option value="policy">سياسة الشركة</option><option value="url">محتوى رابط</option><option value="file">مستند</option></select></label>
        <label className="label">المحتوى<textarea required minLength={5} className="field mt-1 min-h-40" value={content} onChange={(e) => setContent(e.target.value)} placeholder="اكتب التفاصيل التي يجب أن يعرفها وكيل المبيعات..."/></label>
        <button disabled={saving} className="btn-primary w-full">{saving ? "جارٍ الحفظ..." : <><Plus size={16}/>إضافة إلى قاعدة المعرفة</>}</button>
        {notice && <p className="text-xs text-slate-500">{notice}</p>}
      </form>
    </section>
    <section className="panel xl:col-span-3">
      <div className="panel-head"><div><h3 className="font-bold">المحتوى المحفوظ</h3><p className="text-xs text-slate-400 mt-1">{entries.length} إدخالات</p></div><button onClick={() => void refresh()} className="icon-btn"><RefreshCw size={16}/></button></div>
      {loading ? <div className="p-5 space-y-3">{[1,2,3].map((x) => <div key={x} className="h-16 rounded-xl bg-slate-100 animate-pulse"/>)}</div> :
        <div className="divide-y divide-slate-100">{entries.map((entry) => <div key={entry.id} className="p-4 flex items-start gap-3"><div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 grid place-items-center shrink-0"><BookOpen size={17}/></div><div className="min-w-0 flex-1"><div className="font-bold text-sm">{entry.title}</div><p className="text-xs text-slate-500 mt-1 whitespace-pre-wrap line-clamp-3">{entry.content}</p><span className="pill mt-2">{entry.source_type}</span></div><button onClick={() => void remove(entry)} className="icon-btn text-red-600"><Trash2 size={15}/></button></div>)}
        {!entries.length && <div className="empty">لم تضف محتوى بعد.</div>}</div>}
    </section>
  </div>;
}
