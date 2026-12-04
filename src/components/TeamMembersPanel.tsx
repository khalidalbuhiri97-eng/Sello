import React,{useCallback,useEffect,useState} from "react";
import {Mail,RefreshCw,ShieldCheck,UserPlus,UserX,Users} from "lucide-react";

type Member={user_id:string;role:string;created_at:string};
const roleLabels:Record<string,string>={owner:"مالك الشركة",admin:"مدير الشركة",manager:"مدير مفوض",accountant:"محاسب",sales:"مبيعات",agent:"موظف دعم",viewer:"مشاهد"};

export function TeamMembersPanel({supabase,tenantId,actorRole,currentUserId}:{supabase:any;tenantId:string;actorRole:string;currentUserId:string}){
 const [members,setMembers]=useState<Member[]>([]);
 const [email,setEmail]=useState("");
 const [role,setRole]=useState("agent");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const canManage=["owner","admin","manager"].includes(actorRole);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const {data,error}=await supabase.from("tenant_members").select("user_id,role,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:true});
  if(error)setError(error.message);else setMembers(data||[]);
  setLoading(false);
 },[supabase,tenantId]);
 useEffect(()=>{void load();},[load]);
 const invoke=async(body:any)=>{
  const {data,error}=await supabase.functions.invoke("tenant-member-admin",{body:{tenant_id:tenantId,...body}});
  if(error)throw error;
  if(data?.error)throw new Error(data.error);
  return data;
 };
 const invite=async(e:React.FormEvent)=>{
  e.preventDefault();if(!canManage||!email.trim())return;
  setBusy(true);setError("");setNotice("");
  try{
   await invoke({action:"invite",email:email.trim().toLowerCase(),role});
   setEmail("");setNotice("تم إرسال دعوة الموظف وربط عضويته بمساحة شركتك.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر إرسال الدعوة.");}
  finally{setBusy(false);}
 };
 const remove=async(member:Member)=>{
  if(!window.confirm("هل تريد إلغاء وصول هذا الموظف إلى مساحة الشركة؟"))return;
  setBusy(true);setError("");setNotice("");
  try{await invoke({action:"remove",user_id:member.user_id});setNotice("تم إلغاء تفويض الموظف.");await load();}
  catch(e){setError(e instanceof Error?e.message:"تعذر إلغاء التفويض.");}
  finally{setBusy(false);}
 };
 if(!canManage)return <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">ليس لديك صلاحية إدارة أعضاء هذه الشركة.</div>;
 return <div className="space-y-5" dir="rtl">
  <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-emerald-700">إدارة الفريق</p><h2 className="mt-1 text-xl font-black">الموظفون والصلاحيات</h2><p className="mt-2 text-sm leading-6 text-slate-500">فوّض موظفيك للوصول إلى مساحة شركتك فقط. لا يمكن للموظف الوصول إلى بيانات الشركات الأخرى أو أدوات إدارة Sello.</p></div><Users className="text-emerald-700"/></div>
  </header>
  <section className="rounded-2xl border border-slate-200 bg-white p-5">
   <div className="mb-4 flex items-center gap-2"><UserPlus className="text-emerald-700"/><h3 className="font-bold">دعوة موظف</h3></div>
   <form onSubmit={invite} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
    <label className="text-sm font-semibold">البريد الإلكتروني<input required type="email" className="field mt-1" dir="ltr" value={email} onChange={e=>setEmail(e.target.value)} placeholder="employee@company.com"/></label>
    <label className="text-sm font-semibold">الدور<select className="field mt-1" value={role} onChange={e=>setRole(e.target.value)}><option value="agent">موظف دعم</option><option value="sales">موظف مبيعات</option><option value="accountant">محاسب</option><option value="viewer">مشاهد</option><option value="manager">مدير مفوض</option></select></label>
    <button disabled={busy||!email.trim()} className="btn-primary self-end"><Mail size={16}/>{busy?"جارٍ الإرسال…":"إرسال الدعوة"}</button>
   </form>
   <p className="mt-3 text-xs text-slate-500">لا يمكن تفويض مالك أو مدير عام من هذه الصفحة. عدد المقاعد يُحتسب تلقائياً حسب خطة الاشتراك، بما في ذلك الدعوات قيد الإرسال.</p>
  </section>
  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
   <div className="flex items-center justify-between border-b border-slate-100 p-4"><div><h3 className="font-bold">أعضاء مساحة الشركة</h3><p className="mt-1 text-xs text-slate-400">{members.length} عضو</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-xl border border-slate-200 p-2 text-slate-600"><RefreshCw size={16} className={loading?"animate-spin":""}/></button></div>
   {loading?<div className="p-8 text-center text-sm text-slate-500">جارٍ تحميل الفريق…</div>:<div className="divide-y divide-slate-100">{members.map(m=><div key={m.user_id} className="flex flex-wrap items-center gap-3 p-4"><span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600"><ShieldCheck size={18}/></span><div className="min-w-0 flex-1"><div className="text-sm font-bold">{roleLabels[m.role]||m.role}</div><div className="mt-1 truncate text-xs text-slate-400" dir="ltr">{m.user_id}</div></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{new Date(m.created_at).toLocaleDateString()}</span>{m.role!=="owner"&&m.user_id!==currentUserId&&<button type="button" disabled={busy||(m.role==="admin"||m.role==="manager")&&actorRole==="manager"} onClick={()=>void remove(m)} className="rounded-xl border border-rose-100 p-2 text-rose-600 disabled:opacity-40" title="إلغاء التفويض"><UserX size={16}/></button>}</div>)}</div>}
  </section>
  {notice&&<div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
  {error&&<div className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
 </div>;
}
