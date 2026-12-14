import React,{useState} from "react";
import {Bot,Sparkles,Send,Loader2,Package,ShoppingBag,Users,CalendarDays,RefreshCw} from "lucide-react";
export function StoreAssistantPanel({supabase,tenantId}:{supabase:any;tenantId:string}){
 const [question,setQuestion]=useState("");
 const [answer,setAnswer]=useState("");
 const [summary,setSummary]=useState<any>(null);
 const [from,setFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-30);return d.toISOString().slice(0,10);});
 const [to,setTo]=useState(()=>new Date().toISOString().slice(0,10));
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const ask=async(e?:React.FormEvent)=>{
  e?.preventDefault();if(!question.trim()||busy)return;setBusy(true);setError("");setAnswer("");
  try{const {data,error}=await supabase.functions.invoke("store-ai-assistant",{body:{tenant_id:tenantId,message:question.trim(),from,to}});
   if(error)throw error;if(data?.error)throw new Error(data.error);
   setAnswer(data.reply||"");setSummary(data.summary||null);
  }catch(err){setError(err instanceof Error?err.message:"تعذر تشغيل المساعد.");}finally{setBusy(false);}
 };
 const Stat=({label,value,icon:Icon}:{label:string;value:string|number;icon:any})=><div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center justify-between text-xs text-slate-500"><span>{label}</span><Icon size={17} className="text-emerald-700"/></div><div className="mt-2 text-xl font-black tabular-nums">{value}</div></div>;
 return <div className="space-y-5" dir="rtl">
  <section className="rounded-2xl bg-gradient-to-l from-slate-950 to-slate-800 p-5 text-white"><div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10"><Bot size={25}/></span><div><h2 className="text-xl font-black">مساعد التاجر الذكي</h2><p className="mt-1 text-sm text-slate-300">اسأل عن المبيعات والطلبات والمخزون وأداء المنتجات. الإجابات تعتمد على بيانات المتجر المتزامنة.</p></div></div></section>
  <section className="panel p-5 space-y-4">
   <div className="flex items-center gap-2 font-bold"><CalendarDays size={17} className="text-emerald-700"/>الفترة التي سيحللها المساعد</div>
   <div className="grid grid-cols-2 gap-3"><label className="text-xs font-semibold text-slate-600">من<input type="date" className="field mt-1" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-xs font-semibold text-slate-600">إلى<input type="date" className="field mt-1" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   <form onSubmit={ask} className="space-y-3"><textarea className="field min-h-28" value={question} onChange={e=>setQuestion(e.target.value)} placeholder="مثال: حلل مبيعاتي خلال هذه الفترة، وما المنتجات التي تحتاج إلى إعادة تخزين؟"/><button disabled={busy||!question.trim()} className="btn-primary w-full">{busy?<Loader2 size={17} className="animate-spin"/>:<Sparkles size={17}/>}تحليل بيانات المتجر</button></form>
   <div className="flex flex-wrap gap-2">{["كم إجمالي المبيعات والطلبات؟","ما المنتجات منخفضة المخزون؟","ما أكثر المنتجات مبيعاً؟","ما الذي يجب أن أركز عليه هذا الأسبوع؟"].map(q=><button key={q} onClick={()=>setQuestion(q)} className="rounded-full border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:border-emerald-300 hover:bg-emerald-50">{q}</button>)}</div>
  </section>
  {summary&&<div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><Stat label="المنتجات" value={summary.products.count} icon={Package}/><Stat label="الطلبات" value={summary.orders.count} icon={ShoppingBag}/><Stat label="قيمة الطلبات" value={Number(summary.orders.revenue||0).toLocaleString("ar-SA")+" "+summary.currency} icon={ShoppingBag}/><Stat label="العملاء" value={summary.customers.count} icon={Users}/></div>}
  {error&&<div className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
  {answer&&<section className="panel p-5"><div className="mb-3 flex items-center gap-2 font-black"><span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Bot size={19}/></span>تحليل المساعد</div><div className="whitespace-pre-wrap text-sm leading-8 text-slate-700">{answer}</div>{summary?.data_limits?.orders_capped||summary?.data_limits?.products_capped?<p className="mt-4 text-xs text-amber-700">تنبيه: بعض البيانات تجاوزت حد القراءة في هذه العملية، لذلك قد لا يشمل التحليل كامل السجلات.</p>:null}</section>}
 </div>;
}
