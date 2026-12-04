import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getFunctionErrorMessage} from "../lib/functionError";
import {
 ShieldCheck,RefreshCw,Send,CheckCircle2,AlertCircle,Building2,UserPlus,Trash2,
 LockKeyhole,LayoutDashboard,Users,Radio,MessageCircle,ChevronLeft,Copy,ExternalLink,
 Mail
} from "lucide-react";

type Section = "overview"|"companies"|"telegram"|"channels"|"admins";
const permissionOptions=[
 {id:"view_companies",label:"عرض الشركات",description:"عرض مساحات العمل ومؤشرات المنصة"},
 {id:"manage_channels",label:"إدارة القنوات",description:"إدارة إعدادات قنوات الشركات"},
 {id:"manage_integrations",label:"التكاملات المركزية",description:"إعداد بوت Telegram وتكاملات المنصة"}
];

export function PlatformAdminPanel({supabase,permissions=[],isSuperAdmin=false}:{supabase:any;permissions?:string[];isSuperAdmin?:boolean}){
 const [section,setSection]=useState<Section>("overview");
 const [channels,setChannels]=useState<any[]>([]);
 const [companies,setCompanies]=useState<any[]>([]);
 const [delegates,setDelegates]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [centralStatus,setCentralStatus]=useState<any>(null);
 const [centralTelegram,setCentralTelegram]=useState({bot_token:"",webhook_secret:""});
 const [delegateEmail,setDelegateEmail]=useState("");
 const [delegatePermissions,setDelegatePermissions]=useState<string[]>(["view_companies"]);
 const [showDelegateForm,setShowDelegateForm]=useState(false);

 const canCompanies=isSuperAdmin||permissions.includes("view_companies");
 const canChannels=isSuperAdmin||permissions.includes("manage_channels");
 const canIntegrations=isSuperAdmin||permissions.includes("manage_integrations");
 const nav=useMemo(()=>[
  {id:"overview" as Section,label:"الرئيسية",icon:LayoutDashboard,show:true},
  {id:"companies" as Section,label:"الشركات",icon:Building2,show:canCompanies},
  {id:"telegram" as Section,label:"Telegram",icon:Send,show:canIntegrations||canChannels},
  {id:"channels" as Section,label:"القنوات",icon:Radio,show:canChannels},
  {id:"admins" as Section,label:"المديرون",icon:Users,show:isSuperAdmin}
 ].filter(x=>x.show),[canCompanies,canChannels,canIntegrations,isSuperAdmin]);

 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{
   const [channelResult,companyResult,centralResult,delegateResult]=await Promise.all([
    canChannels?supabase.functions.invoke("admin-meta-otp",{body:{action:"list_channels"}}):Promise.resolve({data:{channels:[]},error:null}),
    canCompanies?supabase.rpc("admin_list_tenants"):Promise.resolve({data:[],error:null}),
    canIntegrations?supabase.functions.invoke("admin-meta-otp",{body:{action:"central_telegram_status"}}):Promise.resolve({data:null,error:null}),
    isSuperAdmin?supabase.rpc("admin_list_platform_delegates"):Promise.resolve({data:[],error:null})
   ]);
   if(channelResult.error)throw new Error(await getFunctionErrorMessage(channelResult.error,"تعذر تحميل القنوات."));
   if(channelResult.data?.error)throw new Error(channelResult.data.error);
   if(companyResult.error)throw companyResult.error;
   if(centralResult.error)throw new Error(await getFunctionErrorMessage(centralResult.error,"تعذر قراءة حالة البوت المركزي."));
   if(centralResult.data?.error)throw new Error(centralResult.data.error);
   if(delegateResult.error)throw delegateResult.error;
   setChannels(channelResult.data?.channels||[]);
   setCompanies(companyResult.data||[]);
   setCentralStatus(centralResult.data||null);
   setDelegates(delegateResult.data||[]);
  }catch(e){setError(e instanceof Error?e.message:"تعذر تحميل بيانات لوحة الإدارة.");}
  finally{setBusy(false);}
 },[supabase,canChannels,canCompanies,canIntegrations,isSuperAdmin]);

 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!nav.some(item=>item.id===section))setSection(nav[0]?.id||"overview");
 },[nav,section]);

 const saveCentralTelegram=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const saved=await supabase.functions.invoke("admin-meta-otp",{body:{
    action:"configure_central_telegram",
    bot_token:centralTelegram.bot_token.trim(),
    webhook_secret:centralTelegram.webhook_secret.trim()
   }});
   if(saved.error)throw new Error(await getFunctionErrorMessage(saved.error,"تعذر حفظ إعدادات البوت."));
   if(saved.data?.error)throw new Error(saved.data.error);
   setCentralTelegram({bot_token:"",webhook_secret:""});
   const registered=await supabase.functions.invoke("admin-meta-otp",{body:{action:"register_central_telegram_webhook"}});
   if(registered.error||registered.data?.error){
    const detail=registered.error?await getFunctionErrorMessage(registered.error,"تعذر تسجيل Webhook."):registered.data?.error||"خطأ غير معروف";
    setNotice("حُفظت بيانات البوت، لكن تسجيل Webhook لم يكتمل: "+detail);
   }else{
    setNotice("تم ربط البوت المركزي @" + registered.data.bot_username + " وتفعيله لجميع الشركات.");
   }
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر إعداد بوت Telegram.");}
  finally{setBusy(false);}
 };

 const saveDelegate=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.rpc("admin_upsert_platform_delegate",{p_email:delegateEmail.trim(),p_permissions:delegatePermissions});
   if(error)throw error;
   setDelegateEmail("");setDelegatePermissions(["view_companies"]);setShowDelegateForm(false);
   setNotice("تم حفظ صلاحيات المدير المفوض.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ المدير المفوض.");}
  finally{setBusy(false);}
 };
 const removeDelegate=async(userId:string)=>{
  if(!window.confirm("هل تريد إلغاء صلاحيات هذا المدير؟"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.rpc("admin_remove_platform_delegate",{p_user_id:userId});
   if(error)throw error;
   setNotice("تم إلغاء صلاحيات المدير.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر إلغاء الصلاحيات.");}
  finally{setBusy(false);}
 };

 const telegramChannels=channels.filter(c=>c.platform==="telegram");
 const otherChannels=channels.filter(c=>c.platform!=="telegram");
 const activeCompanies=companies.filter(c=>c.is_active).length;
 const memberTotal=companies.reduce((sum,c)=>sum+Number(c.member_count||0),0);
 const channelTotal=companies.reduce((sum,c)=>sum+Number(c.channel_count||0),0);
 const sectionTitle:Record<Section,string>={overview:"نظرة عامة",companies:"الشركات",telegram:"إدارة Telegram",channels:"قنوات التواصل",admins:"المديرون والصلاحيات"};
 const copyLink=(value:string)=>{void navigator.clipboard.writeText(value);setNotice("تم نسخ رابط الشركة.");};

 const navButton=(item:any,compact=false)=>{
  const Icon=item.icon;
  return <button key={item.id} onClick={()=>setSection(item.id)} className={"flex items-center gap-3 rounded-2xl transition-all "+(compact?"flex-1 flex-col justify-center px-1 py-2 text-[10px]":"w-full px-3 py-3 text-sm text-right")+(section===item.id?" bg-emerald-700 text-white shadow-sm":" text-slate-500 hover:bg-slate-100 hover:text-slate-900")}>
   <Icon size={compact?19:18}/><span className={compact?"leading-none":"font-semibold"}>{item.label}</span>
  </button>;
 };

 return <div className="min-h-[calc(100dvh-5rem)] pb-24 lg:pb-0" dir="rtl">
  <div className="flex items-center justify-between gap-3 mb-4">
   <div className="min-w-0">
    <div className="flex items-center gap-2 text-xs text-slate-400 mb-1"><ShieldCheck size={14}/>مركز تحكم Sello</div>
    <h1 className="text-xl sm:text-2xl font-black text-slate-900 truncate">{sectionTitle[section]}</h1>
    <p className="text-xs sm:text-sm text-slate-500 mt-1">{isSuperAdmin?"إدارة المنصة والصلاحيات المركزية":"مساحة الإدارة حسب الصلاحيات الممنوحة"}</p>
   </div>
   <button onClick={()=>void load()} disabled={busy} className="shrink-0 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
    <RefreshCw size={15} className={busy?"animate-spin":""}/><span className="hidden sm:inline">تحديث</span>
   </button>
  </div>

  <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-4 items-start">
   <aside className="hidden lg:flex flex-col gap-2 rounded-3xl border border-slate-200 bg-white p-3 sticky top-4 min-h-[calc(100dvh-2rem)]">
    <div className="flex items-center gap-3 px-2 py-3 mb-2 border-b border-slate-100">
     <div className="w-10 h-10 rounded-2xl bg-emerald-700 text-white grid place-items-center"><ShieldCheck size={21}/></div>
     <div><div className="font-black text-sm">Sello Admin</div><div className="text-[10px] text-slate-400">{isSuperAdmin?"المدير الأعلى":"مدير مفوض"}</div></div>
    </div>
    <div className="space-y-1">{nav.map(item=>navButton(item))}</div>
    <div className="mt-auto rounded-2xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
     <div className="font-bold text-slate-700 mb-1">حماية المنصة</div>
     الصلاحيات تُفحص في الخادم وقاعدة البيانات، وليست مجرد إخفاء عناصر الواجهة.
    </div>
   </aside>

   <main className="min-w-0 space-y-4">
    {notice&&<div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0"/><span>{notice}</span><button className="mr-auto text-emerald-700" onClick={()=>setNotice("")}>×</button></div>}
    {error&&<div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-start gap-2"><AlertCircle size={17} className="mt-0.5 shrink-0"/><span>{error}</span><button className="mr-auto" onClick={()=>setError("")}>×</button></div>}

    {section==="overview"&&<div className="space-y-4">
     <section className="rounded-3xl bg-slate-950 text-white p-5 sm:p-6 overflow-hidden relative">
      <div className="relative z-10 max-w-xl"><div className="text-xs text-emerald-300 font-bold mb-2">{isSuperAdmin?"صلاحية المدير الأعلى":"وصول إداري مفوض"}</div><h2 className="text-xl sm:text-2xl font-black leading-snug">{isSuperAdmin?"إدارة المنصة من مركز واحد":"مرحباً بك في مركز الإدارة"}</h2><p className="text-sm text-slate-300 mt-2 leading-6">تنقل سريع بين الشركات والتكاملات والقنوات والصلاحيات، بواجهة تتكيف مع شاشة الهاتف والكمبيوتر.</p></div>
      <div className="absolute -left-10 -bottom-24 w-64 h-64 rounded-full border-[30px] border-emerald-500/10"/>
     </section>
     <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {canCompanies&&<div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">الشركات</div><div className="text-2xl font-black mt-2 tabular-nums">{companies.length}</div><div className="text-[11px] text-slate-400 mt-1">{activeCompanies} نشطة</div></div>}
      {canCompanies&&<div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">أعضاء الشركات</div><div className="text-2xl font-black mt-2 tabular-nums">{memberTotal}</div><div className="text-[11px] text-slate-400 mt-1">ضمن مساحات العمل</div></div>}
      {canChannels&&<div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">القنوات</div><div className="text-2xl font-black mt-2 tabular-nums">{channels.length||channelTotal}</div><div className="text-[11px] text-slate-400 mt-1">قنوات مسجلة</div></div>}
      {canIntegrations&&<div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">بوت Telegram</div><div className="text-lg font-black mt-2">{centralStatus?.configured?"مهيأ":"غير مهيأ"}</div><div className="text-[11px] text-slate-400 mt-1">{centralStatus?.bot_username?"@"+centralStatus.bot_username:"يحتاج إعداداً"}</div></div>}
     </div>
     <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="font-black mb-3">الوصول السريع</div><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
       {nav.filter(x=>x.id!=="overview").map(item=>{const Icon=item.icon;return <button key={item.id} onClick={()=>setSection(item.id)} className="rounded-2xl border border-slate-100 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-100 p-3 text-right"><div className="w-9 h-9 rounded-xl bg-white grid place-items-center text-emerald-700 mb-3"><Icon size={18}/></div><div className="font-bold text-sm">{item.label}</div><div className="text-[10px] text-slate-400 mt-1">فتح القسم <ChevronLeft size={12} className="inline"/></div></button>;})}
      </div>
     </section>
    </div>}

    {section==="companies"&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5">
     <div className="flex items-center justify-between gap-2 mb-4"><div><h2 className="font-black">مساحات العمل</h2><p className="text-xs text-slate-500 mt-1">عرض حالة الشركات وأعضائها وقنواتها</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{companies.length} شركة</span></div>
     {companies.length?<div className="grid grid-cols-1 xl:grid-cols-2 gap-3">{companies.map(c=><article key={c.id} className="rounded-2xl border border-slate-100 p-4 flex items-start gap-3">
      <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 grid place-items-center shrink-0"><Building2 size={20}/></div>
      <div className="min-w-0 flex-1"><div className="font-bold truncate">{c.name}</div><div className="text-[11px] text-slate-400 truncate" dir="ltr">{c.slug}</div><div className="flex flex-wrap gap-2 mt-3 text-[11px] text-slate-500"><span className="rounded-lg bg-slate-50 px-2 py-1">{c.member_count||0} أعضاء</span><span className="rounded-lg bg-slate-50 px-2 py-1">{c.channel_count||0} قنوات</span><span className="rounded-lg bg-slate-50 px-2 py-1">{c.currency_code||"—"}</span></div></div>
      <span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-bold "+(c.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{c.is_active?"نشطة":"موقوفة"}</span>
     </article>)}</div>:<div className="py-12 text-center text-sm text-slate-400">لا توجد شركات متاحة لهذا الحساب.</div>}
    </section>}

    {section==="telegram"&&<div className="space-y-4">
     {canIntegrations&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-3"><div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-700 grid place-items-center"><Send size={21}/></div><div className="min-w-0 flex-1"><h2 className="font-black">البوت المركزي</h2><p className="text-xs text-slate-500 mt-1 leading-5">بوت واحد لجميع الشركات. لا تطلب من الشركات إنشاء بوت أو إدخال رمز وصول خاص بها.</p></div><span className={"rounded-full px-2 py-1 text-[10px] font-bold "+(centralStatus?.configured?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}>{centralStatus?.configured?"مهيأ":"غير مهيأ"}</span></div>
      {centralStatus?.bot_username&&<div className="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 flex items-center justify-between gap-3"><span>البوت: <b dir="ltr">@{centralStatus.bot_username}</b></span><a href={"https://t.me/"+centralStatus.bot_username} target="_blank" rel="noreferrer" className="text-xs underline inline-flex items-center gap-1">فتح البوت <ExternalLink size={12}/></a></div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
       <div><label className="text-xs font-bold text-slate-600">Bot Token من BotFather</label><input type="password" autoComplete="new-password" dir="ltr" value={centralTelegram.bot_token} onChange={e=>setCentralTelegram(v=>({...v,bot_token:e.target.value}))} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm outline-none focus:border-emerald-500" placeholder="أدخل الرمز عند الإعداد أو التدوير فقط"/></div>
       <div><label className="text-xs font-bold text-slate-600">Webhook Secret Token</label><input type="password" autoComplete="new-password" dir="ltr" value={centralTelegram.webhook_secret} onChange={e=>setCentralTelegram(v=>({...v,webhook_secret:e.target.value}))} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm outline-none focus:border-emerald-500" placeholder="16 حرفاً على الأقل"/></div>
      </div>
      <button onClick={()=>void saveCentralTelegram()} disabled={busy||!centralTelegram.bot_token.trim()||!centralTelegram.webhook_secret.trim()} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"><Send size={16}/>حفظ وربط البوت المركزي</button>
      <p className="text-[11px] leading-5 text-slate-400">الرمز لا يُعاد عرضه بعد الحفظ. يُحفظ في قاعدة بيانات خاصة ولا يصل إلى متصفح الشركة. عند تدوير الرمز أدخل الرمز الجديد والسر من جديد.</p>
     </section>}
     {canChannels&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
      <div><h2 className="font-black">روابط الشركات</h2><p className="text-xs text-slate-500 mt-1">لكل شركة رابط عميق مستقل يوجّه رسائل عملائها إلى مساحة عملها.</p></div>
      {telegramChannels.length?telegramChannels.map(c=>{
       const botUsername=centralStatus?.bot_username||c.telegram_bot_username;
       const url=botUsername&&c.telegram_start_key?"https://t.me/"+botUsername+"?start="+c.telegram_start_key:"";
       return <article key={c.id} className="rounded-2xl border border-slate-100 p-3 sm:p-4">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="font-bold truncate">{c.tenants?.name||c.display_name||"شركة"}</div><div className="text-[11px] text-slate-400 mt-1">{c.display_name||"اسم قناة غير محدد"}</div></div><span className={"rounded-full px-2 py-1 text-[10px] "+(c.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{c.is_active?"نشطة":"موقوفة"}</span></div>
        {url?<div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2"><code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl bg-slate-950 px-3 py-3 text-[11px] text-emerald-100">{url}</code><button onClick={()=>copyLink(url)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold"><Copy size={14}/>نسخ الرابط</button></div>:<p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{centralStatus?.bot_username?"لا يوجد مفتاح رابط لهذه القناة.":"اربط البوت المركزي أولاً ليظهر رابط الشركة."}</p>}
       </article>;
      }):<div className="py-8 text-center text-sm text-slate-400">لم تُنشأ قنوات Telegram للشركات بعد.</div>}
     </section>}
    </div>}

    {section==="channels"&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
     <div><h2 className="font-black">قنوات الشركات</h2><p className="text-xs text-slate-500 mt-1">حالة الربط والتفعيل دون عرض أسرار الوصول أو طلب إدخالها يدوياً.</p></div>
     {otherChannels.length?otherChannels.map(c=><article key={c.id} className="rounded-2xl border border-slate-100 p-4">
      <div className="flex items-center gap-3"><div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-600 grid place-items-center">{c.platform==="whatsapp"?<MessageCircle size={19}/>:<Mail size={19}/>}</div><div className="min-w-0 flex-1"><div className="font-bold">{c.tenants?.name||"شركة"} · {c.platform==="whatsapp"?"WhatsApp":"البريد الإلكتروني"}</div><div className="text-xs text-slate-500 mt-1 truncate">{c.display_name||c.email_address||c.pending_phone||"لم تُحدد هوية القناة"}</div></div><span className={"rounded-full px-2 py-1 text-[10px] "+(c.is_active?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}>{c.is_active?"متصلة":"بانتظار الربط"}</span></div>
      <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">{c.platform==="whatsapp"?"يجب أن يتم تفويض حساب Meta الخاص بالشركة عبر تدفق OAuth آمن؛ لا تُدخل Access Token يدوياً في لوحة الإدارة.":"تُدار خدمة الإرسال مركزياً، وتُضبط هوية المرسل المعتمدة للشركة دون مشاركة API Key."}</div>
     </article>):<div className="py-8 text-center text-sm text-slate-400">لا توجد قنوات WhatsApp أو بريد مسجلة.</div>}
    </section>}

    {section==="admins"&&isSuperAdmin&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
     <div className="flex items-start justify-between gap-3"><div><h2 className="font-black">المديرون المفوضون</h2><p className="text-xs text-slate-500 mt-1 leading-5">المدير الأعلى وحده يمنح الصلاحيات ويلغيها. المدير المفوض لا يستطيع إضافة مدير أو تعديل صلاحيات غيره.</p></div><button onClick={()=>setShowDelegateForm(v=>!v)} className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white"><UserPlus size={15}/><span className="hidden sm:inline">إضافة مدير</span><span className="sm:hidden">إضافة</span></button></div>
     {showDelegateForm&&<div className="rounded-2xl bg-slate-50 p-4 space-y-3">
      <div><label className="text-xs font-bold text-slate-600">بريد مستخدم Sello المسجل</label><input type="email" dir="ltr" value={delegateEmail} onChange={e=>setDelegateEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-emerald-500" placeholder="manager@example.com"/></div>
      <div className="space-y-2">{permissionOptions.map(p=><label key={p.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3"><input type="checkbox" className="mt-1 accent-emerald-700" checked={delegatePermissions.includes(p.id)} onChange={e=>setDelegatePermissions(v=>e.target.checked?[...v,p.id]:v.filter(x=>x!==p.id))}/><span><span className="block text-sm font-bold">{p.label}</span><span className="block text-[11px] text-slate-500 mt-1">{p.description}</span></span></label>)}</div>
      <div className="flex gap-2"><button onClick={()=>void saveDelegate()} disabled={busy||!delegateEmail.includes("@")||!delegatePermissions.length} className="flex-1 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">حفظ الصلاحيات</button><button onClick={()=>setShowDelegateForm(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">إلغاء</button></div>
     </div>}
     <div className="space-y-2">{delegates.map(d=><article key={d.user_id} className="rounded-2xl border border-slate-100 p-3 sm:p-4 flex items-start gap-3"><div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-700 grid place-items-center shrink-0"><LockKeyhole size={18}/></div><div className="min-w-0 flex-1"><div className="font-bold text-sm break-all" dir="ltr">{d.email}</div><div className="flex flex-wrap gap-1.5 mt-2">{(d.permissions||[]).map((id:string)=><span key={id} className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{permissionOptions.find(p=>p.id===id)?.label||id}</span>)}</div></div><button onClick={()=>void removeDelegate(d.user_id)} disabled={busy} title="إلغاء الصلاحيات" className="rounded-xl border border-red-100 p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 size={16}/></button></article>)}
      {!delegates.length&&<div className="py-8 text-center text-sm text-slate-400">لا يوجد مديرون مفوضون حتى الآن.</div>}</div>
    </section>}

    {busy&&<div className="text-center text-xs text-slate-400 py-2">جارٍ تحديث البيانات…</div>}
   </main>
  </div>

  <nav className="fixed bottom-3 inset-x-3 z-30 flex items-stretch gap-1 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-[0_12px_40px_rgba(15,23,42,.16)] backdrop-blur lg:hidden">
   {nav.slice(0,5).map(item=>navButton(item,true))}
  </nav>
 </div>;
}
