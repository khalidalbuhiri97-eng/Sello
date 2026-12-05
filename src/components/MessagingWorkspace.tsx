import React,{useCallback,useEffect,useState} from "react";
import {getFunctionErrorMessage} from "../lib/functionError";
import {MessageCircle,Send,RefreshCw,Bot,UserRound,Clock3,AlertCircle,CheckCircle2} from "lucide-react";
type Props={supabase:any;tenantId:string;platform:"whatsapp"|"telegram"};
export function MessagingWorkspace({supabase,tenantId,platform}:Props){
 const [items,setItems]=useState<any[]>([]),[active,setActive]=useState<any>(null),[messages,setMessages]=useState<any[]>([]),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const load=useCallback(async()=>{
  const {data,error}=await supabase.from("conversations").select("id,tenant_id,lead_id,channel_type,tenant_channel_id,customer_external_id,is_human_takeover,auto_reply_enabled,last_inbound_at,last_message_at,leads(full_name,phone_e164,username)").eq("tenant_id",tenantId).eq("channel_type",platform).eq("status","open").order("last_message_at",{ascending:false}).limit(100);
  if(error){setError(error.message);return;}setItems(data||[]);
  if(active){const next=(data||[]).find((x:any)=>x.id===active.id);if(next)setActive(next);}
 },[supabase,tenantId,platform,active?.id]);
 const loadMessages=useCallback(async(id:string)=>{
  const {data,error}=await supabase.from("messages").select("id,body,direction,sender_type,status,created_at,message_category,sender_mode,billed_cost,meta_base_cost,markup_amount,media_url").eq("tenant_id",tenantId).eq("conversation_id",id).order("created_at",{ascending:true}).limit(250);
  if(error)setError(error.message);else setMessages(data||[]);
 },[supabase,tenantId]);
 useEffect(()=>{void load();},[platform,tenantId]);
 useEffect(()=>{if(active?.id)void loadMessages(active.id);else setMessages([]);},[active?.id,loadMessages]);
 const toggle=async()=>{if(!active)return;setBusy(true);setError("");
  const entering=!active.is_human_takeover;
  const user=await supabase.auth.getUser();
  if(user.error){setError(user.error.message);setBusy(false);return;}
  const {error}=await supabase.from("conversations").update({
   is_human_takeover:entering,
   takeover_by:entering?user.data.user?.id||null:null,
   takeover_at:entering?new Date().toISOString():null
  }).eq("id",active.id).eq("tenant_id",tenantId);
  if(error)setError(error.message);else{setActive({...active,is_human_takeover:entering});void load();}
  setBusy(false);
 };
 const send=async(e:React.FormEvent)=>{e.preventDefault();if(!active||!draft.trim())return;setBusy(true);setError("");
  const {data,error}=await supabase.functions.invoke("send-manual-reply",{body:{tenant_id:tenantId,conversation_id:active.id,message:draft.trim()}});
  if(error)setError(await getFunctionErrorMessage(error,"تعذر إرسال الرسالة."));
  else if(data?.error)setError(data.error);else{setDraft("");await loadMessages(active.id);}
  setBusy(false);
 };
 const person=(c:any)=>c.leads?.full_name||(platform==="telegram"&&c.leads?.username?"@"+c.leads.username:c.leads?.phone_e164)||c.customer_external_id||"عميل";
 return <div className="grid lg:grid-cols-[minmax(280px,360px)_1fr] gap-4 min-h-[620px]" dir="rtl">
  <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
   <div className="p-4 border-b border-slate-100 flex items-center justify-between"><div><h2 className="font-black">{platform==="whatsapp"?"محادثات واتساب":"محادثات تيليجرام"}</h2><p className="text-xs text-slate-400 mt-1">{items.length} محادثة نشطة</p></div><button onClick={()=>void load()} className="icon-btn"><RefreshCw size={16}/></button></div>
   <div className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">{items.map(c=><button key={c.id} onClick={()=>setActive(c)} className={"w-full p-4 text-right hover:bg-slate-50 "+(active?.id===c.id?"bg-emerald-50":"")}><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 grid place-items-center"><MessageCircle size={18}/></div><div className="min-w-0 flex-1"><div className="font-bold text-sm truncate">{person(c)}</div><div className="text-xs text-slate-400 truncate" dir="ltr">{platform==="telegram"&&c.leads?.username?"@"+c.leads.username:c.leads?.phone_e164||c.customer_external_id}</div></div><span className={"text-[10px] rounded-full px-2 py-1 "+(c.auto_reply_enabled!==false?"bg-emerald-100 text-emerald-800":"bg-amber-100 text-amber-800")}>{c.auto_reply_enabled===false?"Gemini متوقف":c.is_human_takeover?"Gemini + الموظف":"Gemini يعمل"}</span></div></button>)}{!items.length&&<div className="p-8 text-center text-sm text-slate-400">لا توجد محادثات على هذه القناة بعد.</div>}</div>
  </section>
  <section className="bg-white rounded-2xl border border-slate-200 flex flex-col min-h-[620px] overflow-hidden">
   {active?<><div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3"><div><h3 className="font-bold">{person(active)}</h3><p className="text-xs text-slate-400 mt-1">{platform==="whatsapp"?"نافذة خدمة واتساب 24 ساعة":"محادثة Telegram"}</p></div><button onClick={()=>void toggle()} disabled={busy} className="btn-secondary text-xs">{active.is_human_takeover?"إنهاء مشاركة الموظف":"مشاركة الموظف مع Gemini"}</button></div>
    {platform==="whatsapp"&&<div className="px-4 py-2 bg-slate-50 text-xs text-slate-500 flex items-center gap-2"><Clock3 size={14}/>{active.last_inbound_at&&Date.now()-new Date(active.last_inbound_at).getTime()<86400000?"نافذة الخدمة مفتوحة — ردود الخدمة متاحة":"تحقق من نافذة 24 ساعة قبل إرسال رد حر"}</div>}
    <div className="flex-1 p-4 space-y-3 overflow-y-auto bg-[#f6f8f7]">{messages.map(m=><div key={m.id} className={"flex "+(m.direction==="outbound"?"justify-start":"justify-end")}><div className={"max-w-[85%] rounded-2xl p-3 shadow-sm "+(m.direction==="outbound"?"bg-emerald-700 text-white":"bg-white text-slate-800 border border-slate-100")}><div className="text-sm whitespace-pre-wrap break-words">{m.body||"مرفق"}</div><div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] opacity-70"><span>{m.direction==="inbound"?"العميل":m.sender_mode==="manual"||m.sender_type==="human"?"الموظف":"Gemini"}</span>{m.direction==="outbound"&&<span>{m.message_category||"service"}</span>}{Number(m.billed_cost)>0&&<span className="tabular-nums">التكلفة {Number(m.billed_cost).toFixed(4)}</span>}<span>{new Date(m.created_at).toLocaleTimeString()}</span></div></div></div>)}{!messages.length&&<div className="text-center text-slate-400 text-sm py-10">ابدأ بعرض المحادثة والرسائل الواردة.</div>}</div>
    <form onSubmit={send} className="p-3 border-t border-slate-100 flex gap-2"><input value={draft} onChange={e=>setDraft(e.target.value)} className="field" placeholder="اكتب رداً يدوياً للعميل..." maxLength={4000}/><button disabled={busy||!draft.trim()} className="btn-primary"><Send size={17}/></button></form>
   </>:<div className="flex-1 grid place-items-center text-center p-8 text-slate-400"><div><MessageCircle size={36} className="mx-auto mb-3 opacity-40"/><p>اختر محادثة من القائمة لعرض الرسائل والرد عليها.</p></div></div>}
   {error&&<div className="p-3 text-xs text-red-700 bg-red-50 flex gap-2"><AlertCircle size={15}/>{error}</div>}
  </section>
 </div>;
}
