import React,{useEffect,useMemo,useState} from "react";
import {MessageCircle,Send,Mail,Copy,CheckCircle2,AlertCircle,RefreshCw,ShieldCheck} from "lucide-react";

type Platform="whatsapp"|"telegram"|"email";
const channelMeta:Record<Platform,{label:string;description:string}> = {
 whatsapp:{label:"WhatsApp",description:"استقبال رسائل العملاء عبر WhatsApp Business."},
 telegram:{label:"Telegram",description:"رابط مستقل لشركتك يعمل عبر بوت Sello المركزي."},
 email:{label:"البريد الإلكتروني",description:"استقبال رسائل العملاء والرد عليها من صندوق الوارد."}
};

export function TenantChannelsHub({supabase,tenantId}:{supabase:any;tenantId:string}){
 const [channels,setChannels]=useState<any[]>([]);
 const [platform,setPlatform]=useState<Platform>("telegram");
 const [displayName,setDisplayName]=useState("");
 const [welcome,setWelcome]=useState("");
 const [avatarUrl,setAvatarUrl]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");

 const load=async()=>{
  setLoading(true);
  const {data,error}=await supabase.from("tenant_channels")
   .select("id,tenant_id,platform,display_name,avatar_url,telegram_start_key,telegram_deep_link,telegram_bot_username,telegram_welcome_message,connection_status,is_active,email_address,display_phone,created_at")
   .eq("tenant_id",tenantId).order("created_at",{ascending:true});
  if(error)setError(error.message);else setChannels(data||[]);
  setLoading(false);
 };
 useEffect(()=>{void load();},[tenantId]);
 const current=useMemo(()=>channels.find(c=>c.platform===platform)||null,[channels,platform]);
 useEffect(()=>{
  setDisplayName(current?.display_name||"");
  setWelcome(current?.telegram_welcome_message||"");
  setAvatarUrl(current?.avatar_url||"");
 },[current?.id,current?.display_name,current?.telegram_welcome_message,platform]);
 const telegramUrl=String(current?.telegram_deep_link||
  (current?.telegram_bot_username&&current?.telegram_start_key
   ?"https://t.me/"+String(current.telegram_bot_username).replace(/^@/,"")+"?start="+current.telegram_start_key:""));
 const saveTelegram=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.rpc("upsert_tenant_telegram_channel",{
    p_tenant_id:tenantId,p_display_name:displayName.trim()||"Telegram",
    p_welcome_message:welcome.trim()||null,p_avatar_url:avatarUrl.trim()||null
   });
   if(error)throw error;
   await load();
   setNotice("تم حفظ هوية القناة ورسالة الترحيب. أصبح رابط الشركة جاهزاً للمشاركة.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ إعدادات Telegram.");}
  finally{setBusy(false);}
 };
 const copyLink=async()=>{
  if(!telegramUrl)return;
  try{await navigator.clipboard.writeText(telegramUrl);setNotice("تم نسخ رابط الشركة.");}
  catch{setError("تعذر النسخ تلقائياً. حدد الرابط وانسخه يدوياً.");}
 };
 const tabs:[Platform,any][]=[
  ["telegram",Send],["whatsapp",MessageCircle],["email",Mail]
 ];
 const status=(c:any)=>{
  if(!c)return {label:"لم يتم الإعداد",className:"bg-slate-100 text-slate-600"};
  if(c.is_active&&c.connection_status==="connected")return {label:"متصلة",className:"bg-emerald-50 text-emerald-700"};
  if(c.connection_status==="error")return {label:"تحتاج مراجعة",className:"bg-rose-50 text-rose-700"};
  return {label:"بانتظار التفعيل",className:"bg-amber-50 text-amber-700"};
 };
 return <div className="space-y-5" dir="rtl">
  <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3">
    <div><p className="text-xs font-bold text-emerald-700">إعدادات التواصل</p><h2 className="mt-1 text-xl font-black text-slate-900">قنوات شركتك</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">خصص طريقة استقبال العملاء. لا تحتاج إلى إدخال كلمات مرور أو رموز سرية هنا؛ يتولى مدير المنصة إعداد مفاتيح الربط وحمايتها.</p></div>
    <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600"><RefreshCw size={15} className={loading?"animate-spin":""}/>تحديث</button>
   </div>
   <div className="mt-5 grid grid-cols-3 gap-2">
    {tabs.map(([id,Icon])=>{const st=status(channels.find(c=>c.platform===id));return <button type="button" key={id} onClick={()=>setPlatform(id)} className={"min-w-0 rounded-xl border px-2.5 py-3 text-right transition "+(platform===id?"border-emerald-300 bg-emerald-50/70":"border-slate-200 bg-white hover:bg-slate-50")}><div className="flex items-center gap-2"><Icon size={17} className={platform===id?"text-emerald-700":"text-slate-400"}/><span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">{channelMeta[id].label}</span><span className={"h-2 w-2 shrink-0 rounded-full "+(st.label==="متصلة"?"bg-emerald-500":st.label==="تحتاج مراجعة"?"bg-rose-500":"bg-slate-300")}/></div><div className="mt-1.5 pr-6 text-[10px] text-slate-500">{st.label}</div></button>})}
   </div>
  </header>

  {platform==="telegram"&&<section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
   <div className="border-b border-slate-100 p-5"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-700"><Send size={17}/></span><div><h3 className="font-black">Telegram عبر بوت Sello</h3><p className="mt-1 text-xs text-slate-500">{channelMeta.telegram.description}</p></div></div></div>
   <form onSubmit={saveTelegram} className="space-y-4 p-5">
    <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">الاسم الذي يظهر في رسالة الترحيب</label><input className="field" maxLength={100} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="مثال: خدمة عملاء شركة النور"/><p className="mt-1 text-xs text-slate-400">لا يغير اسم حساب البوت في Telegram؛ هوية البوت المركزية تبقى Sello.</p></div>
    <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">رابط أيقونة الشركة أو شعارها</label><input className="field" type="url" dir="ltr" value={avatarUrl} onChange={e=>setAvatarUrl(e.target.value)} placeholder="https://example.com/logo.png"/><p className="mt-1 text-xs text-slate-400">تظهر الأيقونة عند بدء المحادثة مع العميل عبر البوت المركزي.</p>{avatarUrl.trim()&&<div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"><img src={avatarUrl} alt="معاينة شعار الشركة" className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-contain" /><span className="text-xs text-slate-500">معاينة أيقونة الشركة</span></div>}</div>
    <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">رسالة الترحيب</label><textarea className="field min-h-28" maxLength={1200} value={welcome} onChange={e=>setWelcome(e.target.value)} placeholder="مرحباً بك، يسعدنا خدمتك. كيف يمكننا مساعدتك؟"/></div>
    <button disabled={busy} className="btn-primary w-full sm:w-auto">{busy?"جارٍ الحفظ…":"حفظ إعدادات Telegram"}</button>
   </form>
   {telegramUrl&&<div className="border-t border-slate-100 bg-slate-50/70 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-bold text-slate-800">رابط شركتك</h4><p className="mt-1 text-xs text-slate-500">هذا الرابط مخصص لشركتك؛ احتفظ به واستخدمه في موقعك وموادك التسويقية.</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+status(current).className}>{status(current).label}</span></div>
    <div className="mt-3 flex flex-col gap-2 sm:flex-row"><code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">{telegramUrl}</code><button type="button" onClick={()=>void copyLink()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700"><Copy size={15}/>نسخ الرابط</button></div>
   </div>}
   {!telegramUrl&&<div className="border-t border-slate-100 p-5 text-sm text-amber-700">سيظهر رابط شركتك هنا بعد حفظ الإعدادات وربط البوت المركزي من مدير المنصة.</div>}
  </section>}

  {platform!=="telegram"&&<section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <div className="flex items-center gap-3"><span className={"grid h-9 w-9 place-items-center rounded-xl "+(platform==="whatsapp"?"bg-emerald-50 text-emerald-700":"bg-violet-50 text-violet-700")}>{platform==="whatsapp"?<MessageCircle size={17}/>:<Mail size={17}/>}</span><div><h3 className="font-black">{channelMeta[platform].label}</h3><p className="mt-1 text-xs text-slate-500">{channelMeta[platform].description}</p></div></div>
   <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-700">حالة القناة</span><span className={"rounded-full px-3 py-1 text-xs font-bold "+status(current).className}>{status(current).label}</span></div><p className="mt-3 text-sm leading-6 text-slate-500">{current?(platform==="whatsapp"?(current.display_phone||"تم إنشاء سجل القناة. يحتاج إعداد اتصال Meta واعتماده من مدير المنصة."):(current.email_address||"تم إنشاء سجل البريد. يحتاج اعتماد عنوان المرسل وإعداد مزود البريد من مدير المنصة.")):"لم يتم إنشاء قناة لهذه الشركة بعد. يتولى مدير المنصة إعداد بيانات الربط والتحقق من المزود."}</p></div>
   <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-900"><ShieldCheck size={18} className="mt-0.5 shrink-0"/><p>لحماية حساب شركتك، لا نطلب منك إدخال Access Token أو رموز تحقق أو مفاتيح API في إعدادات مساحة العمل. تتم إدارة بيانات الربط السرية من لوحة مدير المنصة.</p></div>
  </section>}

  {notice&&<div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={17}/>{notice}</div>}
  {error&&<div className="flex items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={17}/>{error}</div>}
 </div>;
}
export default TenantChannelsHub;
