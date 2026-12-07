import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getFunctionErrorMessage} from "../lib/functionError";
import {
 ShieldCheck,RefreshCw,Send,CheckCircle2,AlertCircle,Building2,UserPlus,Trash2,
 LockKeyhole,LayoutDashboard,Users,Radio,MessageCircle,ChevronLeft,Copy,ExternalLink,
 Mail,BarChart3,Search,Activity,Globe2,Settings,Smartphone,PlugZap,Menu,X,Handshake,PlusCircle,FileText
} from "lucide-react";

type Section = "overview"|"companies"|"analytics"|"channels"|"whatsapp"|"email"|"telegram"|"integrations"|"admins";
type Channel = {id:string;tenant_id:string;platform:string;display_name?:string;pending_phone?:string;display_phone?:string;phone_number_id?:string;waba_id?:string;email_address?:string;telegram_bot_username?:string;telegram_start_key?:string;is_active?:boolean;connection_status?:string;onboarding_status?:string;tenants?:{name?:string;slug?:string}};
const permissionOptions=[
 {id:"view_companies",label:"عرض الشركات",description:"عرض مساحات العمل ومؤشرات المنصة"},
 {id:"manage_channels",label:"إدارة القنوات",description:"إدارة قنوات WhatsApp والبريد للشركات"},
 {id:"manage_integrations",label:"التكاملات المركزية",description:"إعداد بوت Telegram والتكاملات المركزية"}
];
const statusLabel=(c:Channel)=>c.is_active?"متصلة":c.connection_status==="error"?"تحتاج معالجة":c.connection_status==="pending"?"بانتظار التحقق":"غير مفعلة";
const StatusPill=({active,label}:{active:boolean;label:string})=><span className={"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold "+(active?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}><span className={"h-1.5 w-1.5 rounded-full "+(active?"bg-emerald-500":"bg-amber-500")}/>{label}</span>;

export function PlatformAdminPanel({supabase,permissions=[],isSuperAdmin=false}:{supabase:any;permissions?:string[];isSuperAdmin?:boolean}){
 const [section,setSection]=useState<Section>("overview");
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [channels,setChannels]=useState<Channel[]>([]);
 const [integrations,setIntegrations]=useState<any[]>([]);
 const [partnerForm,setPartnerForm]=useState({legal_name:"",brand_name:"",website_url:"",country:"",contact_name:"",contact_email:"",contact_phone:"",notes:""});
 const [systemForm,setSystemForm]=useState({partner_id:"",system_name:"",category:"accounting",api_base_url:"",api_version:"",documentation_url:"",auth_type:"not_provided",capabilities:"products,inventory,prices",sandbox_available:false,webhook_supported:false});
 const [showPartnerForm,setShowPartnerForm]=useState(false);
 const [showSystemForm,setShowSystemForm]=useState(false);
 const [analyticsData,setAnalyticsData]=useState<any>(null);
 const [analyticsDays,setAnalyticsDays]=useState(30);
 const [companies,setCompanies]=useState<any[]>([]);
 const [delegates,setDelegates]=useState<any[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [centralStatus,setCentralStatus]=useState<any>(null);
 const [centralTelegram,setCentralTelegram]=useState({bot_token:"",webhook_secret:""});
 const [delegateEmail,setDelegateEmail]=useState("");
 const [delegatePermissions,setDelegatePermissions]=useState<string[]>(["view_companies"]);
 const [showDelegateForm,setShowDelegateForm]=useState(false);
 const [companyQuery,setCompanyQuery]=useState("");
 const [waCredentials,setWaCredentials]=useState<Record<string,{phone_number_id:string;waba_id:string;access_token:string;verify_token:string;code_method?:"SMS"|"VOICE"}>>({});
 const [emailCredentials,setEmailCredentials]=useState<Record<string,{email_address:string;api_key:string;webhook_secret:string}>>({});

 const canCompanies=isSuperAdmin||permissions.includes("view_companies");
 const canChannels=isSuperAdmin||permissions.includes("manage_channels");
 const canIntegrations=isSuperAdmin||permissions.includes("manage_integrations");
 const nav=useMemo(()=>[
  {id:"overview" as Section,label:"الرئيسية",icon:LayoutDashboard,show:true,group:"الرئيسية"},
  {id:"companies" as Section,label:"الشركات",icon:Building2,show:canCompanies,group:"إدارة المنصة"},
  {id:"analytics" as Section,label:"التحليلات",icon:BarChart3,show:canCompanies,group:"إدارة المنصة"},
  {id:"channels" as Section,label:"مركز القنوات",icon:Radio,show:canChannels||canIntegrations,group:"القنوات والتكاملات"},
  {id:"whatsapp" as Section,label:"WhatsApp",icon:MessageCircle,show:canChannels,group:"القنوات والتكاملات"},
  {id:"email" as Section,label:"البريد الإلكتروني",icon:Mail,show:canChannels,group:"القنوات والتكاملات"},
  {id:"telegram" as Section,label:"Telegram",icon:Send,show:canIntegrations||canChannels,group:"القنوات والتكاملات"},
  {id:"integrations" as Section,label:"الشراكات والتكاملات",icon:Handshake,show:isSuperAdmin,group:"إدارة المنصة"},
  {id:"admins" as Section,label:"المديرون والصلاحيات",icon:Users,show:isSuperAdmin,group:"الأمان"}
 ].filter(x=>x.show),[canCompanies,canChannels,canIntegrations,isSuperAdmin]);

 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{
   const [channelResult,companyResult,centralResult,delegateResult,analyticsResult,integrationResult]=await Promise.all([
    canChannels?supabase.functions.invoke("admin-meta-otp",{body:{action:"list_channels"}}):Promise.resolve({data:{channels:[]},error:null}),
    canCompanies?supabase.rpc("admin_list_tenants"):Promise.resolve({data:[],error:null}),
    canIntegrations?supabase.functions.invoke("admin-meta-otp",{body:{action:"central_telegram_status"}}):Promise.resolve({data:null,error:null}),
    isSuperAdmin?supabase.rpc("admin_list_platform_delegates"):Promise.resolve({data:[],error:null}),
    canCompanies?supabase.rpc("admin_platform_analytics",{p_days:analyticsDays}):Promise.resolve({data:null,error:null}),
    isSuperAdmin?supabase.rpc("admin_list_integration_partners"):Promise.resolve({data:[],error:null})
   ]);
   if(channelResult.error)throw new Error(await getFunctionErrorMessage(channelResult.error,"تعذر تحميل القنوات."));
   if(channelResult.data?.error)throw new Error(channelResult.data.error);
   if(companyResult.error)throw companyResult.error;
   if(centralResult.error)throw new Error(await getFunctionErrorMessage(centralResult.error,"تعذر قراءة حالة البوت المركزي."));
   if(centralResult.data?.error)throw new Error(centralResult.data.error);
   if(delegateResult.error)throw delegateResult.error;
   if(analyticsResult.error)throw analyticsResult.error;
   if(integrationResult.error)throw integrationResult.error;
   setAnalyticsData(analyticsResult.data||null);
   setChannels(channelResult.data?.channels||[]);
   setIntegrations(integrationResult.data||[]);
   setCompanies(companyResult.data||[]);
   setCentralStatus(centralResult.data||null);
   setDelegates(delegateResult.data||[]);
  }catch(e){setError(e instanceof Error?e.message:"تعذر تحميل بيانات لوحة الإدارة.");}
  finally{setBusy(false);}
 },[supabase,canChannels,canCompanies,canIntegrations,isSuperAdmin,analyticsDays]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(!nav.some(x=>x.id===section))setSection(nav[0]?.id||"overview");},[nav,section]);

 const runAction=async(action:string,body:Record<string,unknown>,success:string)=>{
  setBusy(true);setError("");setNotice("");
  try{
   const result=await supabase.functions.invoke("admin-meta-otp",{body:{action,...body}});
   if(result.error)throw new Error(await getFunctionErrorMessage(result.error,"تعذر تنفيذ العملية."));
   if(result.data?.error)throw new Error(result.data.error);
   setNotice(result.data?.message||success);
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر تنفيذ العملية.");}
  finally{setBusy(false);}
 };
 const saveCentralTelegram=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const saved=await supabase.functions.invoke("admin-meta-otp",{body:{action:"configure_central_telegram",bot_token:centralTelegram.bot_token.trim(),webhook_secret:centralTelegram.webhook_secret.trim()}});
   if(saved.error)throw new Error(await getFunctionErrorMessage(saved.error,"تعذر حفظ إعدادات البوت."));
   if(saved.data?.error)throw new Error(saved.data.error);
   setCentralTelegram({bot_token:"",webhook_secret:""});
   const registered=await supabase.functions.invoke("admin-meta-otp",{body:{action:"register_central_telegram_webhook"}});
   if(registered.error||registered.data?.error){
    const detail=registered.error?await getFunctionErrorMessage(registered.error,"تعذر تسجيل Webhook."):registered.data?.error||"خطأ غير معروف";
    setNotice("حُفظت بيانات البوت، لكن تسجيل Webhook لم يكتمل: "+detail);
   }else setNotice("تم ربط البوت المركزي @"+registered.data.bot_username+" وتفعيله لجميع الشركات.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر إعداد بوت Telegram.");}
  finally{setBusy(false);}
 };
 const saveWhatsApp=async(c:Channel)=>{
  const form=waCredentials[c.id]||{phone_number_id:c.phone_number_id||"",waba_id:c.waba_id||"",access_token:"",verify_token:""};
  await runAction("configure_whatsapp_credentials",{tenant_id:c.tenant_id,channel_id:c.id,access_token:form.access_token,verify_token:form.verify_token},"تم حفظ بيانات Meta بأمان.");
 };
 const requestWhatsAppOtp=async(c:Channel)=>{
  const form=waCredentials[c.id]||{phone_number_id:c.phone_number_id||"",waba_id:c.waba_id||"",access_token:"",verify_token:""};
  await runAction("request_otp",{channel_id:c.id,phone_number_id:form.phone_number_id||c.phone_number_id,waba_id:form.waba_id||c.waba_id||"",code_method:waCredentials[c.id]?.code_method||"SMS",language:"en"},"تم طلب رمز التحقق من Meta.");
 };
 const saveEmail=async(c:Channel)=>{
  const form=emailCredentials[c.id]||{email_address:c.email_address||"",api_key:"",webhook_secret:""};
  await runAction("configure_email",{tenant_id:c.tenant_id,channel_id:c.id,email_address:form.email_address,smtp_or_api_key:form.api_key,email_webhook_secret:form.webhook_secret},"تم حفظ إعدادات البريد بأمان. تحقق من نطاق المرسل لدى Resend.");
 };
 const saveDelegate=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.rpc("admin_upsert_platform_delegate",{p_email:delegateEmail.trim(),p_permissions:delegatePermissions});
   if(error)throw error;
   setDelegateEmail("");setDelegatePermissions(["view_companies"]);setShowDelegateForm(false);
   setNotice("تم حفظ صلاحيات المدير المفوض.");await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ المدير المفوض.");}
  finally{setBusy(false);}
 };
 const removeDelegate=async(userId:string)=>{
  if(!window.confirm("هل تريد إلغاء صلاحيات هذا المدير؟"))return;
  setBusy(true);setError("");setNotice("");
  try{const {error}=await supabase.rpc("admin_remove_platform_delegate",{p_user_id:userId});if(error)throw error;setNotice("تم إلغاء صلاحيات المدير.");await load();}
  catch(e){setError(e instanceof Error?e.message:"تعذر إلغاء الصلاحيات.");}
  finally{setBusy(false);}
 };

 const telegramChannels=channels.filter(c=>c.platform==="telegram");
 const whatsappChannels=channels.filter(c=>c.platform==="whatsapp");
 const emailChannels=channels.filter(c=>c.platform==="email");
 const activeCompanies=companies.filter(c=>c.is_active).length;
 const memberTotal=companies.reduce((n,c)=>n+Number(c.member_count||0),0);
 const channelTotal=channels.length||companies.reduce((n,c)=>n+Number(c.channel_count||0),0);
 const activeChannels=channels.filter(c=>c.is_active).length;
 const analyticsTotals=analyticsData?.totals||{};
 const analyticsDaily=analyticsData?.daily||[];
 const maxDailyActivity=Math.max(1,...analyticsDaily.flatMap((d:any)=>[Number(d.conversations||0),Number(d.messages||0),Number(d.ai_events||0)]));
 const filteredCompanies=companies.filter(c=>[c.name,c.slug].some(v=>String(v||"").toLowerCase().includes(companyQuery.toLowerCase())));
 const title=nav.find(n=>n.id===section)?.label||"الرئيسية";
 const copyLink=(value:string)=>{void navigator.clipboard?.writeText(value);setNotice("تم نسخ رابط الشركة.");};
 const navButton=(item:any,compact=false)=>{
  const Icon=item.icon;
  return <button key={item.id} onClick={()=>{setSection(item.id);setMobileMenuOpen(false);}} aria-current={section===item.id?"page":undefined}
   className={"flex items-center gap-3 rounded-xl transition-all "+(compact?"shrink-0 min-w-[76px] flex-col justify-center px-2 py-2 text-[10px]":"w-full px-3 py-3 text-sm text-right")+(section===item.id?" bg-emerald-700 text-white shadow-sm":" text-slate-500 hover:bg-slate-100 hover:text-slate-900")}>
   <Icon size={compact?19:18}/><span className={compact?"leading-tight text-center":"font-semibold"}>{item.label}</span>
  </button>;
 };
 const metric=(label:string,value:string|number,sub:string,icon:any)=>{
  const Icon=icon;return <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 min-w-0"><div className="flex items-center justify-between gap-2"><span className="text-xs sm:text-sm text-slate-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Icon size={18}/></span></div><div className="mt-3 text-2xl sm:text-3xl font-black tabular-nums tracking-tight">{value}</div><div className="mt-1 text-[11px] text-slate-400">{sub}</div></div>;
 };
 const channelCard=(c:Channel,platform:"whatsapp"|"email")=>{
  const wa=platform==="whatsapp",Icon=wa?MessageCircle:Mail;
  return <article key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
   <div className="flex items-start gap-3"><div className={"grid h-11 w-11 shrink-0 place-items-center rounded-2xl "+(wa?"bg-emerald-50 text-emerald-700":"bg-violet-50 text-violet-700")}><Icon size={21}/></div><div className="min-w-0 flex-1"><div className="font-black truncate">{c.tenants?.name||"شركة"}</div><div className="mt-1 text-xs text-slate-500">{wa?(c.display_phone||c.pending_phone||c.display_name||"رقم غير محدد"):(c.email_address||c.display_name||"مرسل غير محدد")}</div><div className="mt-2 flex flex-wrap gap-2"><StatusPill active={!!c.is_active} label={statusLabel(c)}/><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] text-slate-500">{c.onboarding_status||"لم يبدأ الإعداد"}</span></div></div></div>
   {wa?<div className="grid gap-3 sm:grid-cols-2">
    <div><label className="text-xs font-bold text-slate-600">Phone Number ID</label><input dir="ltr" className="field mt-1" value={(waCredentials[c.id]?.phone_number_id??c.phone_number_id??"")} onChange={e=>setWaCredentials(v=>({...v,[c.id]:{phone_number_id:e.target.value,waba_id:v[c.id]?.waba_id||c.waba_id||"",access_token:v[c.id]?.access_token||"",verify_token:v[c.id]?.verify_token||""}}))} placeholder="Meta Phone Number ID"/></div>
    <div><label className="text-xs font-bold text-slate-600">WABA ID</label><input dir="ltr" className="field mt-1" value={waCredentials[c.id]?.waba_id??c.waba_id??""} onChange={e=>setWaCredentials(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id||c.phone_number_id||"",waba_id:e.target.value,access_token:v[c.id]?.access_token||"",verify_token:v[c.id]?.verify_token||""}}))} placeholder="WhatsApp Business Account ID"/></div>
    <div><label className="text-xs font-bold text-slate-600">Meta Access Token</label><input type="password" autoComplete="new-password" dir="ltr" className="field mt-1" value={waCredentials[c.id]?.access_token||""} onChange={e=>setWaCredentials(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id||c.phone_number_id||"",waba_id:v[c.id]?.waba_id||c.waba_id||"",access_token:e.target.value,verify_token:v[c.id]?.verify_token||""}}))} placeholder="أدخل الرمز عند الإعداد أو التدوير"/></div>
    <div className="sm:col-span-2"><label className="text-xs font-bold text-slate-600">Webhook Verify Token</label><input type="password" autoComplete="new-password" dir="ltr" className="field mt-1" value={waCredentials[c.id]?.verify_token||""} onChange={e=>setWaCredentials(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id||c.phone_number_id||"",waba_id:v[c.id]?.waba_id||c.waba_id||"",access_token:v[c.id]?.access_token||"",verify_token:e.target.value}}))} placeholder="رمز التحقق الخاص بـ Meta"/></div>
    <div className="sm:col-span-2"><label className="text-xs font-bold text-slate-600">طريقة إرسال رمز Meta</label><select className="field mt-1" value={waCredentials[c.id]?.code_method||"SMS"} onChange={e=>setWaCredentials(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id||c.phone_number_id||"",waba_id:v[c.id]?.waba_id||c.waba_id||"",access_token:v[c.id]?.access_token||"",verify_token:v[c.id]?.verify_token||"",code_method:e.target.value as "SMS"|"VOICE"}}))}><option value="SMS">رسالة نصية SMS</option><option value="VOICE">مكالمة صوتية</option></select></div>
    <div className="sm:col-span-2 flex flex-wrap gap-2"><button disabled={busy||!(waCredentials[c.id]?.access_token||"").trim()||!(waCredentials[c.id]?.verify_token||"").trim()} onClick={()=>void saveWhatsApp(c)} className="btn-primary"><ShieldCheck size={16}/>حفظ بيانات Meta بأمان</button><button disabled={busy||!c.phone_number_id&&!waCredentials[c.id]?.phone_number_id||!(waCredentials[c.id]?.waba_id||c.waba_id||"").trim()} onClick={()=>void requestWhatsAppOtp(c)} className="btn-secondary">طلب رمز اعتماد الرقم</button>{c.is_active&&c.waba_id&&<button disabled={busy} onClick={()=>void runAction("subscribe_waba",{tenant_id:c.tenant_id,channel_id:c.id},"تم ربط Webhook بنجاح.")} className="btn-secondary"><RefreshCw size={15}/>إعادة ربط Webhook</button>}</div>
   </div>:<div className="grid gap-3 sm:grid-cols-2">
    <div><label className="text-xs font-bold text-slate-600">بريد المرسل المعتمد</label><input type="email" dir="ltr" className="field mt-1" value={emailCredentials[c.id]?.email_address??c.email_address??""} onChange={e=>setEmailCredentials(v=>({...v,[c.id]:{email_address:e.target.value,api_key:v[c.id]?.api_key||"",webhook_secret:v[c.id]?.webhook_secret||""}}))} placeholder="sales@company.com"/></div>
    <div><label className="text-xs font-bold text-slate-600">Resend API Key</label><input type="password" autoComplete="new-password" dir="ltr" className="field mt-1" value={emailCredentials[c.id]?.api_key||""} onChange={e=>setEmailCredentials(v=>({...v,[c.id]:{email_address:v[c.id]?.email_address||c.email_address||"",api_key:e.target.value,webhook_secret:v[c.id]?.webhook_secret||""}}))} placeholder="re_..."/></div>
    <div className="sm:col-span-2"><label className="text-xs font-bold text-slate-600">Email Webhook Secret</label><input type="password" autoComplete="new-password" dir="ltr" className="field mt-1" value={emailCredentials[c.id]?.webhook_secret||""} onChange={e=>setEmailCredentials(v=>({...v,[c.id]:{email_address:v[c.id]?.email_address||c.email_address||"",api_key:v[c.id]?.api_key||"",webhook_secret:e.target.value}}))} placeholder="سر لا يقل عن 24 حرفاً"/></div>
    <div className="sm:col-span-2"><button disabled={busy||!(emailCredentials[c.id]?.email_address||c.email_address||"").includes("@")||!(emailCredentials[c.id]?.api_key||"").trim()||(emailCredentials[c.id]?.webhook_secret||"").length<24} onClick={()=>void saveEmail(c)} className="btn-primary"><ShieldCheck size={16}/>حفظ إعدادات البريد بأمان</button></div>
   </div>}
   <p className="text-[11px] leading-5 text-slate-400">{wa?"يتم تخزين رموز Meta في مخطط خاص ولا تُعاد إلى المتصفح. لا يُطلب من الشركة مشاركة الرمز في محادثة أو رسالة.":"تُخزن بيانات Resend وسر Webhook في مخطط خاص. يجب توثيق نطاق المرسل لدى Resend قبل الإرسال الفعلي."}</p>
  </article>;
 };

 return <div className="min-h-[calc(100dvh-4rem)] pb-24 lg:pb-0" dir="rtl">
  <div className="mb-5 flex items-center justify-between gap-3">
   <div className="min-w-0"><div className="mb-1 flex items-center gap-2 text-[11px] font-bold tracking-wide text-emerald-700"><ShieldCheck size={14}/>SELLO CONTROL CENTER</div><h1 className="truncate text-xl font-black text-slate-900 sm:text-2xl">{title}</h1><p className="mt-1 text-xs text-slate-500 sm:text-sm">{isSuperAdmin?"الإدارة المركزية للمنصة والشركات والتكاملات":"مساحة الإدارة وفق الصلاحيات الممنوحة"}</p></div>
   <div className="flex shrink-0 items-center gap-2"><button type="button" onClick={()=>setMobileMenuOpen(true)} className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm lg:hidden" aria-label="فتح قائمة الإدارة"><Menu size={19}/></button><button onClick={()=>void load()} disabled={busy} className="btn-secondary shrink-0"><RefreshCw size={15} className={busy?"animate-spin":""}/><span className="hidden sm:inline">تحديث البيانات</span></button></div>
  </div>
  <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[248px_minmax(0,1fr)]">
   <aside className="sticky top-4 hidden min-h-[calc(100dvh-2rem)] flex-col rounded-3xl border border-slate-200 bg-white p-3 shadow-sm lg:flex">
    <div className="mb-3 flex items-center gap-3 border-b border-slate-100 px-2 pb-4 pt-2"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-950 text-white"><ShieldCheck size={22}/></div><div><div className="font-black">Sello Control</div><div className="mt-0.5 text-[10px] text-slate-400">{isSuperAdmin?"المدير الأعلى":"مدير مفوض"}</div></div></div>
    {["الرئيسية","إدارة المنصة","القنوات والتكاملات","الأمان"].map(group=><div key={group} className="mt-3"><div className="mb-1 px-3 text-[10px] font-bold text-slate-400">{group}</div><div className="space-y-1">{nav.filter(x=>x.group===group).map(item=>navButton(item))}</div></div>)}
    <div className="mt-auto rounded-2xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500"><div className="mb-1 font-bold text-slate-700">حماية المنصة</div>يتم التحقق من الصلاحيات في الخادم وقاعدة البيانات، وليس من شكل الواجهة فقط.</div>
   </aside>
   <main className="min-w-0 space-y-4">
    {notice&&<div className="flex items-start gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} className="mt-0.5 shrink-0"/><span className="flex-1">{notice}</span><button onClick={()=>setNotice("")}>×</button></div>}
    {error&&<div className="flex items-start gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"><AlertCircle size={17} className="mt-0.5 shrink-0"/><span className="flex-1">{error}</span><button onClick={()=>setError("")}>×</button></div>}

    {section==="overview"&&<div className="space-y-5">
     <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-slate-950 via-slate-900 to-emerald-950 p-5 text-white sm:p-7"><div className="relative z-10 max-w-2xl"><div className="mb-2 text-xs font-bold text-emerald-300">{isSuperAdmin?"SUPER ADMINISTRATOR":"DELEGATED ADMINISTRATOR"}</div><h2 className="text-2xl font-black leading-tight sm:text-3xl">كل المنصة. من مركز واحد.</h2><p className="mt-3 max-w-xl text-sm leading-7 text-slate-300">تابع الشركات والقنوات وحالة التكاملات، وراقب مؤشرات التشغيل مع فصل كامل بين إدارة المنصة ومساحات عمل الشركات.</p><div className="mt-5 flex flex-wrap gap-2"><button onClick={()=>setSection("companies")} className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-900">استعراض الشركات <ChevronLeft className="inline" size={15}/></button><button onClick={()=>setSection("analytics")} className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-white">عرض التحليلات</button></div></div><div className="absolute -left-14 -top-20 h-72 w-72 rounded-full border-[36px] border-white/5"/><div className="absolute -left-2 top-16 h-40 w-40 rounded-full border border-emerald-300/10"/></section>
     <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{canCompanies&&<>{metric("إجمالي الشركات",companies.length,activeCompanies+" شركة نشطة",Building2)}{metric("أعضاء الشركات",memberTotal,"حسابات ضمن مساحات العمل",Users)}</>}{canChannels&&<>{metric("قنوات التواصل",channelTotal,activeChannels+" قناة متصلة",Radio)}{metric("قنوات WhatsApp",whatsappChannels.length,whatsappChannels.filter(c=>c.is_active).length+" متصلة",MessageCircle)}{metric("قنوات البريد",emailChannels.length,emailChannels.filter(c=>c.is_active).length+" متصلة",Mail)}</>}{canIntegrations&&metric("بوت Telegram",centralStatus?.configured?"مهيأ":"غير مهيأ",centralStatus?.bot_username?"@"+centralStatus.bot_username:"يحتاج إعداداً",Send)}</div>
     <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5"><div className="mb-4 flex items-center justify-between"><div><h3 className="font-black">القنوات والتكاملات</h3><p className="mt-1 text-xs text-slate-500">نظرة فورية على حالات الربط</p></div><PlugZap className="text-emerald-700"/></div><div className="space-y-3">
       {[{id:"whatsapp" as Section,label:"WhatsApp",count:whatsappChannels.length,active:whatsappChannels.filter(c=>c.is_active).length,icon:MessageCircle},{id:"email" as Section,label:"البريد الإلكتروني",count:emailChannels.length,active:emailChannels.filter(c=>c.is_active).length,icon:Mail},{id:"telegram" as Section,label:"Telegram",count:telegramChannels.length,active:telegramChannels.filter(c=>c.is_active).length,icon:Send}].map(x=>{const Icon=x.icon;return <button key={x.id} onClick={()=>setSection(x.id)} className="flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-right hover:bg-emerald-50"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-slate-700"><Icon size={19}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-bold">{x.label}</span><span className="mt-0.5 block text-[11px] text-slate-500">{x.active} متصلة من {x.count}</span></span><ChevronLeft size={16} className="text-slate-400"/></button>})}
      </div></section>
      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5"><div className="mb-3 flex items-center justify-between"><div><h3 className="font-black">أحدث الشركات</h3><p className="mt-1 text-xs text-slate-500">أحدث مساحات العمل المسجلة</p></div><button onClick={()=>setSection("companies")} className="text-xs font-bold text-emerald-700">عرض الكل</button></div>{companies.slice(0,5).map(c=><div key={c.id} className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0"><span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600"><Building2 size={17}/></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{c.name}</span><span className="block text-[10px] text-slate-400">{c.member_count||0} أعضاء · {c.channel_count||0} قنوات</span></span><StatusPill active={!!c.is_active} label={c.is_active?"نشطة":"موقوفة"}/></div>)}{!companies.length&&<div className="empty">لا توجد شركات متاحة.</div>}</section>
     </div>
    </div>}

    {section==="companies"&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">دليل الشركات</h2><p className="mt-1 text-xs text-slate-500">حالة كل مساحة عمل وعدد الأعضاء والقنوات</p></div><span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold">{companies.length} شركة</span></div><div className="relative mb-4"><Search className="absolute right-3 top-3 text-slate-400" size={16}/><input value={companyQuery} onChange={e=>setCompanyQuery(e.target.value)} className="field pr-10" placeholder="ابحث باسم الشركة أو المعرّف"/></div>{filteredCompanies.length?<div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead><tr className="border-b border-slate-100 text-xs text-slate-400"><th className="px-3 py-3">الشركة</th><th className="px-3 py-3">الأعضاء</th><th className="px-3 py-3">القنوات</th><th className="px-3 py-3">العملة</th><th className="px-3 py-3">تاريخ التسجيل</th><th className="px-3 py-3">الحالة</th></tr></thead><tbody>{filteredCompanies.map(c=><tr key={c.id} className="border-b border-slate-50 last:border-0"><td className="px-3 py-3"><div className="font-bold">{c.name}</div><div dir="ltr" className="text-[10px] text-slate-400">{c.slug}</div></td><td className="px-3 py-3 tabular-nums">{c.member_count||0}</td><td className="px-3 py-3 tabular-nums">{c.channel_count||0}</td><td className="px-3 py-3">{c.currency_code||"—"}</td><td className="px-3 py-3 text-xs text-slate-500">{c.created_at?new Date(c.created_at).toLocaleDateString("ar"): "—"}</td><td className="px-3 py-3"><StatusPill active={!!c.is_active} label={c.is_active?"نشطة":"موقوفة"}/></td></tr>)}</tbody></table></div>:<div className="empty">لا توجد شركات مطابقة لبحثك.</div>}</section>}

    {section==="analytics"&&<div className="space-y-4">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">تحليلات المنصة</h2><p className="mt-1 text-xs text-slate-500">مؤشرات تشغيل حقيقية مجمعة من سجلات الشركات والقنوات والمحادثات والاستخدام.</p></div><div className="flex rounded-xl border border-slate-200 bg-white p-1">{[7,30,90].map(days=><button key={days} onClick={()=>setAnalyticsDays(days)} className={"rounded-lg px-3 py-2 text-xs font-bold transition "+(analyticsDays===days?"bg-emerald-700 text-white":"text-slate-500 hover:bg-slate-50")}>{days} يوم</button>)}</div></div>
     <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metric("الشركات النشطة",analyticsTotals.active_companies??activeCompanies,"من "+(analyticsTotals.companies??companies.length)+" شركة",Building2)}
      {metric("المحادثات",analyticsTotals.conversations??"—",(analyticsTotals.human_takeover_conversations??0)+" محولة للموظفين",MessageCircle)}
      {metric("الرسائل",analyticsTotals.messages??"—",(analyticsTotals.inbound_messages??0)+" واردة · "+(analyticsTotals.outbound_messages??0)+" صادرة",Mail)}
      {metric("استخدام الذكاء الاصطناعي",analyticsTotals.ai_events??"—",(analyticsTotals.ai_units??0)+" وحدة استخدام",Activity)}
     </div>
     <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex items-center justify-between gap-2"><div><h3 className="font-black">نشاط المنصة اليومي</h3><p className="mt-1 text-xs text-slate-500">المحادثات والرسائل وعمليات الذكاء الاصطناعي خلال {analyticsDays} يوماً</p></div><Activity className="text-emerald-700" size={19}/></div>
       <div className="mt-5 flex h-44 items-end gap-1 overflow-x-auto border-b border-slate-100 pb-2">{analyticsDaily.map((d:any)=><div key={String(d.day)} title={String(d.day)+" · محادثات "+d.conversations+" · رسائل "+d.messages+" · AI "+d.ai_events} className="flex h-full min-w-[7px] flex-1 items-end justify-center gap-px"><span className="w-1/3 rounded-t bg-emerald-500" style={{height:Math.max(2,Number(d.conversations||0)/maxDailyActivity*100)+"%"}}/><span className="w-1/3 rounded-t bg-sky-500" style={{height:Math.max(2,Number(d.messages||0)/maxDailyActivity*100)+"%"}}/><span className="w-1/3 rounded-t bg-violet-500" style={{height:Math.max(2,Number(d.ai_events||0)/maxDailyActivity*100)+"%"}}/></div>)}</div>
       <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-slate-500"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500"/>المحادثات</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-sky-500"/>الرسائل</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-violet-500"/>استخدام AI</span></div>
      </section>
      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="font-black">القنوات حسب المنصة</h3><p className="mt-1 text-xs text-slate-500">عدد القنوات وحالتها الفعلية</p>{(analyticsData?.channels_by_platform||[]).map((x:any)=><div key={x.platform} className="mt-4"><div className="mb-2 flex items-center justify-between text-xs"><b>{x.platform==="whatsapp"?"WhatsApp":x.platform==="email"?"البريد الإلكتروني":"Telegram"}</b><span className="text-slate-500">{x.active} متصلة من {x.total}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{width:(x.total?x.active/x.total*100:0)+"%"}}/></div></div>)}{!(analyticsData?.channels_by_platform||[]).length&&<div className="empty">لا توجد قنوات مسجلة.</div>}</section>
     </div>
     <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metric("الفواتير",analyticsTotals.invoices??"—",(analyticsTotals.invoices_needing_review??0)+" تحتاج مراجعة",Smartphone)}
      {metric("عروض الأسعار",analyticsTotals.quotes??"—","إجمالي العروض المسجلة",BarChart3)}
      {metric("الاشتراكات النشطة",analyticsTotals.active_subscriptions??"—","اشتراكات بحالة نشطة",Globe2)}
      {metric("أعضاء الشركات",analyticsTotals.members??memberTotal,"إجمالي أعضاء مساحات العمل",Users)}
     </div>
     <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="text-sm font-bold text-slate-800">شفافية الأرقام</div><p className="mt-1 text-xs leading-6 text-slate-600">الأرقام تُقرأ مباشرة من قاعدة البيانات، وقد تظهر صفراً إذا لم يبدأ الاستخدام الفعلي بعد. لا نعرض إيرادات تقديرية؛ تسجيل المدفوعات وبوابة التحصيل غير موصولين بعد. إجمالي الرموز: {(analyticsTotals.ai_input_tokens??0).toLocaleString("en")} إدخال و{(analyticsTotals.ai_output_tokens??0).toLocaleString("en")} إخراج.</p></section>
    </div>}

    {section==="channels"&&<section className="space-y-4">
     <div><h2 className="text-lg font-black">مركز قنوات التواصل</h2><p className="mt-1 text-xs leading-6 text-slate-500">إدارة قنوات الشركات من مكان واحد. اختر القناة لمراجعة الربط والإعدادات وحالة التشغيل.</p></div>
     <div className="grid gap-3 md:grid-cols-3">
      {[{id:"whatsapp" as Section,label:"WhatsApp",description:"قنوات واتساب للأعمال وربط Meta Cloud API",count:whatsappChannels.length,active:whatsappChannels.filter(c=>c.is_active).length,icon:MessageCircle,tone:"bg-emerald-50 text-emerald-700"},{id:"email" as Section,label:"البريد الإلكتروني",description:"عناوين المرسل وربط Resend واستقبال البريد",count:emailChannels.length,active:emailChannels.filter(c=>c.is_active).length,icon:Mail,tone:"bg-violet-50 text-violet-700"},{id:"telegram" as Section,label:"Telegram",description:"بوت مركزي واحد وروابط مستقلة لكل شركة",count:telegramChannels.length,active:telegramChannels.filter(c=>c.is_active).length,icon:Send,tone:"bg-sky-50 text-sky-700"}].map(item=>{const Icon=item.icon;return <button key={item.id} onClick={()=>setSection(item.id)} className="group rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lg"><div className="flex items-start justify-between gap-3"><span className={"grid h-12 w-12 place-items-center rounded-2xl "+item.tone}><Icon size={22}/></span><ChevronLeft className="mt-2 text-slate-300 transition group-hover:-translate-x-1 group-hover:text-emerald-700" size={18}/></div><div className="mt-4 text-base font-black">{item.label}</div><p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{item.description}</p><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"><span className="text-xs text-slate-500">{item.active} متصلة من {item.count}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">إدارة القناة</span></div></button>})}
     </div>
     <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-4 text-xs leading-6 text-sky-900"><b>معلومة مهمة:</b> Telegram يعمل ببوت مركزي واحد للمنصة، وتُوجّه كل شركة عبر رابطها الخاص. لا تُستخدم هوية حساب Telegram الشخصي للشركة كهوية مرسل.</div>
    </section>}

    {section==="integrations"&&isSuperAdmin&&<section className="space-y-4">
     <div className="rounded-3xl bg-gradient-to-l from-slate-950 via-slate-900 to-indigo-950 p-5 text-white sm:p-7">
      <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10"><Handshake size={24}/></span><div><h2 className="text-xl font-black">مركز الشراكات والتكاملات</h2><p className="mt-1 text-xs leading-6 text-slate-300">إدارة شركات تطوير الأنظمة المحاسبية وERP التي نتعاون معها لبناء زر «Connect to Sello» داخل أنظمتها.</p></div></div>
      <div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-2xl bg-white/10 p-3"><div className="text-xs text-slate-300">شركات تقنية شريكة</div><div className="mt-1 text-2xl font-black">{integrations.length}</div></div><div className="rounded-2xl bg-white/10 p-3"><div className="text-xs text-slate-300">أنظمة مسجلة</div><div className="mt-1 text-2xl font-black">{integrations.reduce((n:any,p:any)=>n+(p.systems?.length||0),0)}</div></div></div>
     </div>
     <div className="flex flex-wrap gap-2"><button onClick={()=>setShowPartnerForm(v=>!v)} className="btn-primary"><PlusCircle size={16}/>إضافة شركة مطوّرة</button><button onClick={()=>setShowSystemForm(v=>!v)} disabled={!integrations.length} className="btn-secondary"><PlugZap size={16}/>إضافة نظام محاسبي</button><button onClick={()=>void load()} disabled={busy} className="btn-secondary"><RefreshCw size={15}/>تحديث</button></div>
     {showPartnerForm&&<div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"><h3 className="font-black">تسجيل شركة شريكة جديدة</h3><div className="grid gap-3 sm:grid-cols-2"><input className="field" placeholder="الاسم القانوني للشركة *" value={partnerForm.legal_name} onChange={e=>setPartnerForm(v=>({...v,legal_name:e.target.value}))}/><input className="field" placeholder="الاسم التجاري" value={partnerForm.brand_name} onChange={e=>setPartnerForm(v=>({...v,brand_name:e.target.value}))}/><input className="field" placeholder="الموقع الإلكتروني" dir="ltr" value={partnerForm.website_url} onChange={e=>setPartnerForm(v=>({...v,website_url:e.target.value}))}/><input className="field" placeholder="الدولة" value={partnerForm.country} onChange={e=>setPartnerForm(v=>({...v,country:e.target.value}))}/><input className="field" placeholder="اسم مسؤول التواصل" value={partnerForm.contact_name} onChange={e=>setPartnerForm(v=>({...v,contact_name:e.target.value}))}/><input className="field" placeholder="البريد الإلكتروني" dir="ltr" value={partnerForm.contact_email} onChange={e=>setPartnerForm(v=>({...v,contact_email:e.target.value}))}/><input className="field" placeholder="رقم الهاتف" dir="ltr" value={partnerForm.contact_phone} onChange={e=>setPartnerForm(v=>({...v,contact_phone:e.target.value}))}/><textarea className="field sm:col-span-2" placeholder="ملاحظات التواصل والاتفاق" value={partnerForm.notes} onChange={e=>setPartnerForm(v=>({...v,notes:e.target.value}))}/></div><div className="flex gap-2"><button disabled={busy||!partnerForm.legal_name.trim()} onClick={async()=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_create_integration_partner",{p_legal_name:partnerForm.legal_name,p_brand_name:partnerForm.brand_name,p_website_url:partnerForm.website_url,p_country:partnerForm.country,p_contact_name:partnerForm.contact_name,p_contact_email:partnerForm.contact_email,p_contact_phone:partnerForm.contact_phone,p_notes:partnerForm.notes});if(error)throw error;setPartnerForm({legal_name:"",brand_name:"",website_url:"",country:"",contact_name:"",contact_email:"",contact_phone:"",notes:""});setShowPartnerForm(false);setNotice("تم تسجيل الشركة الشريكة.");await load();}catch(e){setError(e instanceof Error?e.message:"تعذر تسجيل الشريك.");}finally{setBusy(false);}}} className="btn-primary">حفظ الشركة الشريكة</button><button onClick={()=>setShowPartnerForm(false)} className="btn-secondary">إلغاء</button></div></div>}
     {showSystemForm&&<div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"><h3 className="font-black">إضافة نظام تابع لشريك</h3><div className="grid gap-3 sm:grid-cols-2"><select className="field" value={systemForm.partner_id} onChange={e=>setSystemForm(v=>({...v,partner_id:e.target.value}))}><option value="">اختر الشركة المطوّرة *</option>{integrations.map(p=><option key={p.partner_id} value={p.partner_id}>{p.brand_name||p.legal_name}</option>)}</select><input className="field" placeholder="اسم النظام المحاسبي *" value={systemForm.system_name} onChange={e=>setSystemForm(v=>({...v,system_name:e.target.value}))}/><select className="field" value={systemForm.category} onChange={e=>setSystemForm(v=>({...v,category:e.target.value}))}><option value="accounting">نظام محاسبي</option><option value="erp">ERP</option><option value="pos">نقاط بيع</option><option value="inventory">إدارة مخزون</option><option value="other">أخرى</option></select><select className="field" value={systemForm.auth_type} onChange={e=>setSystemForm(v=>({...v,auth_type:e.target.value}))}><option value="not_provided">لم تحدد المصادقة</option><option value="oauth2">OAuth 2.0</option><option value="bearer">Bearer Token</option><option value="api_key">API Key</option><option value="basic">Basic Auth</option><option value="custom">مخصصة</option></select><input className="field" dir="ltr" placeholder="API Base URL" value={systemForm.api_base_url} onChange={e=>setSystemForm(v=>({...v,api_base_url:e.target.value}))}/><input className="field" placeholder="إصدار API" value={systemForm.api_version} onChange={e=>setSystemForm(v=>({...v,api_version:e.target.value}))}/><input className="field sm:col-span-2" dir="ltr" placeholder="رابط توثيق API" value={systemForm.documentation_url} onChange={e=>setSystemForm(v=>({...v,documentation_url:e.target.value}))}/><input className="field sm:col-span-2" placeholder="البيانات التي يوفرها (مثال: products, inventory, prices)" value={systemForm.capabilities} onChange={e=>setSystemForm(v=>({...v,capabilities:e.target.value}))}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={systemForm.sandbox_available} onChange={e=>setSystemForm(v=>({...v,sandbox_available:e.target.checked}))}/>يوفر بيئة اختبار Sandbox</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={systemForm.webhook_supported} onChange={e=>setSystemForm(v=>({...v,webhook_supported:e.target.checked}))}/>يدعم Webhooks</label></div><div className="flex gap-2"><button disabled={busy||!systemForm.partner_id||!systemForm.system_name.trim()} onClick={async()=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_create_integration_system",{p_partner_id:systemForm.partner_id,p_system_name:systemForm.system_name,p_category:systemForm.category,p_api_base_url:systemForm.api_base_url,p_api_version:systemForm.api_version,p_documentation_url:systemForm.documentation_url,p_auth_type:systemForm.auth_type,p_capabilities:systemForm.capabilities.split(",").map(x=>x.trim()).filter(Boolean),p_sandbox_available:systemForm.sandbox_available,p_webhook_supported:systemForm.webhook_supported});if(error)throw error;setSystemForm({partner_id:"",system_name:"",category:"accounting",api_base_url:"",api_version:"",documentation_url:"",auth_type:"not_provided",capabilities:"products,inventory,prices",sandbox_available:false,webhook_supported:false});setShowSystemForm(false);setNotice("تم تسجيل النظام ضمن الشريك.");await load();}catch(e){setError(e instanceof Error?e.message:"تعذر تسجيل النظام.");}finally{setBusy(false);}}} className="btn-primary">حفظ النظام</button><button onClick={()=>setShowSystemForm(false)} className="btn-secondary">إلغاء</button></div></div>}
     <div className="space-y-3">{integrations.map(p=><article key={p.partner_id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-black">{p.brand_name||p.legal_name}</h3><p className="mt-1 text-xs text-slate-500">{p.legal_name}{p.country?" · "+p.country:""}</p><div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">{p.contact_name&&<span>{p.contact_name}</span>}{p.contact_email&&<span dir="ltr">{p.contact_email}</span>}{p.contact_phone&&<span dir="ltr">{p.contact_phone}</span>}{p.website_url&&<a className="underline" href={p.website_url} target="_blank" rel="noreferrer">الموقع</a>}</div></div><StatusPill active={p.partnership_status==="approved"} label={({prospect:"مرشح",contacted:"تم التواصل",negotiating:"تفاوض",technical_review:"مراجعة تقنية",development:"تطوير",testing:"اختبار",approved:"شريك معتمد",paused:"متوقف",rejected:"مرفوض"} as any)[p.partnership_status]||p.partnership_status}/></div>{p.notes&&<p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">{p.notes}</p>}<div className="mt-4 border-t border-slate-100 pt-3"><div className="mb-2 flex items-center justify-between"><b className="text-sm">الأنظمة التابعة ({p.systems?.length||0})</b><span className="text-[10px] text-slate-400">توثيق وواجهات وقدرات API</span></div>{p.systems?.length?<div className="space-y-2">{p.systems.map((s:any)=><div key={s.system_id} className="rounded-xl bg-slate-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{s.system_name}</b><StatusPill active={s.integration_status==="approved"} label={s.integration_status}/></div><div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500">{s.api_base_url&&<span dir="ltr">{s.api_base_url}</span>}{s.api_version&&<span>API {s.api_version}</span>}<span>{s.auth_type}</span><span>{s.sandbox_available?"Sandbox متاح":"لا توجد Sandbox"}</span><span>{s.webhook_supported?"Webhooks متاحة":"بدون Webhooks"}</span></div><div className="mt-2 flex flex-wrap gap-1">{(s.capabilities||[]).map((x:string)=><span key={x} className="rounded-lg bg-white px-2 py-1 text-[10px] text-slate-600">{x}</span>)}</div>{s.documentation_url&&<a href={s.documentation_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-700 underline"><FileText size={13}/>توثيق API</a>}</div>)}</div>:<p className="text-xs text-slate-400">لم تُسجل أنظمة لهذه الشركة بعد.</p>}</div></article>)}{!integrations.length&&<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ابدأ بإضافة أول شركة مطوّرة لنظام محاسبي أو ERP.</div>}</div>
     <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-xs leading-6 text-amber-900"><b>حدود البيانات:</b> هذا المركز يسجل الشركاء الخارجيين ومعلومات API التشغيلية والتوثيق فقط. لا يعرض عملاء Sello أو مبيعاتهم أو أرباحهم أو بياناتهم المحاسبية أو مفاتيحهم السرية.</div>
    </section>}
    
    {section==="whatsapp"&&<div className="space-y-4"><section className="rounded-3xl bg-gradient-to-l from-emerald-950 to-emerald-800 p-5 text-white"><div className="flex items-center gap-3"><MessageCircle size={25}/><div><h2 className="text-xl font-black">إدارة WhatsApp</h2><p className="mt-1 text-xs text-emerald-100">مراجعة قنوات الشركات واعتماد بيانات Meta من مركز المنصة.</p></div></div><div className="mt-4 flex gap-5 text-sm"><span>{whatsappChannels.length} قناة</span><span>{whatsappChannels.filter(c=>c.is_active).length} متصلة</span></div></section>{whatsappChannels.length?whatsappChannels.map(c=>channelCard(c,"whatsapp")):<div className="empty rounded-3xl border border-dashed border-slate-300 bg-white">لا توجد قنوات WhatsApp مسجلة حتى الآن.</div>}</div>}

    {section==="email"&&<div className="space-y-4"><section className="rounded-3xl bg-gradient-to-l from-violet-950 to-violet-800 p-5 text-white"><div className="flex items-center gap-3"><Mail size={25}/><div><h2 className="text-xl font-black">إدارة البريد الإلكتروني</h2><p className="mt-1 text-xs text-violet-100">اعتماد عنوان المرسل وربط Resend لكل شركة مع حفظ الأسرار في الخادم.</p></div></div><div className="mt-4 flex gap-5 text-sm"><span>{emailChannels.length} قناة</span><span>{emailChannels.filter(c=>c.is_active).length} متصلة</span></div></section>{emailChannels.length?emailChannels.map(c=>channelCard(c,"email")):<div className="empty rounded-3xl border border-dashed border-slate-300 bg-white">لا توجد قنوات بريد مسجلة حتى الآن.</div>}</div>}

    {section==="telegram"&&<div className="space-y-4">
     {canIntegrations&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"><div className="flex items-start gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-sky-50 text-sky-700"><Send size={21}/></div><div className="min-w-0 flex-1"><h2 className="font-black">بوت Telegram المركزي</h2><p className="mt-1 text-xs leading-5 text-slate-500">بوت واحد لجميع الشركات، مع رابط start مستقل لكل شركة وتوجيه المحادثة إلى مساحة عملها.</p></div><StatusPill active={!!centralStatus?.configured} label={centralStatus?.configured?"البوت مهيأ":"غير مهيأ"}/></div>
      {centralStatus?.bot_username&&<div className="flex items-center justify-between gap-3 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900"><span>البوت: <b dir="ltr">@{centralStatus.bot_username}</b></span><a href={"https://t.me/"+centralStatus.bot_username} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs underline">فتح البوت <ExternalLink size={12}/></a></div>}
      <div className="grid gap-3 sm:grid-cols-2"><div><label className="text-xs font-bold text-slate-600">Bot Token من BotFather</label><input type="password" autoComplete="new-password" dir="ltr" value={centralTelegram.bot_token} onChange={e=>setCentralTelegram(v=>({...v,bot_token:e.target.value}))} className="field mt-2" placeholder="أدخل الرمز عند الإعداد أو التدوير فقط"/></div><div><label className="text-xs font-bold text-slate-600">Webhook Secret Token</label><input type="password" autoComplete="new-password" dir="ltr" value={centralTelegram.webhook_secret} onChange={e=>setCentralTelegram(v=>({...v,webhook_secret:e.target.value}))} className="field mt-2" placeholder="16 حرفاً على الأقل"/></div></div>
      <button onClick={()=>void saveCentralTelegram()} disabled={busy||!centralTelegram.bot_token.trim()||!centralTelegram.webhook_secret.trim()} className="btn-primary"><Send size={16}/>حفظ وربط البوت المركزي</button><p className="text-[11px] leading-5 text-slate-400">لا يُعاد عرض الرمز بعد الحفظ. يتم تخزينه في مخطط خاص، وتبقى هوية المرسل هي هوية البوت المركزي.</p>
     </section>}
     {canChannels&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"><div><h2 className="font-black">روابط Telegram للشركات</h2><p className="mt-1 text-xs text-slate-500">رابط منفصل لكل شركة دون إنشاء بوت مستقل لها.</p></div>{telegramChannels.length?telegramChannels.map(c=>{const bot=centralStatus?.bot_username||c.telegram_bot_username;const url=bot&&c.telegram_start_key?"https://t.me/"+bot+"?start="+c.telegram_start_key:"";return <article key={c.id} className="rounded-2xl border border-slate-100 p-3 sm:p-4"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="font-bold">{c.tenants?.name||c.display_name||"شركة"}</div><div className="mt-1 text-[11px] text-slate-400">{c.display_name||"قناة Telegram"}</div></div><StatusPill active={!!c.is_active} label={statusLabel(c)}/></div>{url?<div className="mt-3 flex flex-col gap-2 sm:flex-row"><code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl bg-slate-950 px-3 py-3 text-[11px] text-emerald-100">{url}</code><button onClick={()=>copyLink(url)} className="btn-secondary"><Copy size={14}/>نسخ الرابط</button></div>:<p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">اربط البوت المركزي وتأكد من وجود مفتاح رابط للشركة.</p>}</article>}):<div className="empty">لم تُنشأ قنوات Telegram للشركات بعد.</div>}</section>}
    </div>}

    {section==="admins"&&isSuperAdmin&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"><div className="flex items-start justify-between gap-3"><div><h2 className="font-black">المديرون المفوضون</h2><p className="mt-1 text-xs leading-5 text-slate-500">المدير الأعلى وحده يمنح الصلاحيات ويلغيها. المدير المفوض لا يستطيع إضافة مدير أو تعديل صلاحيات غيره.</p></div><button onClick={()=>setShowDelegateForm(v=>!v)} className="btn-primary shrink-0"><UserPlus size={15}/><span className="hidden sm:inline">إضافة مدير</span><span className="sm:hidden">إضافة</span></button></div>
     {showDelegateForm&&<div className="space-y-3 rounded-2xl bg-slate-50 p-4"><div><label className="text-xs font-bold text-slate-600">بريد مستخدم Sello المسجل</label><input type="email" dir="ltr" value={delegateEmail} onChange={e=>setDelegateEmail(e.target.value)} className="field mt-2" placeholder="manager@example.com"/></div><div className="space-y-2">{permissionOptions.map(p=><label key={p.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3"><input type="checkbox" className="mt-1 accent-emerald-700" checked={delegatePermissions.includes(p.id)} onChange={e=>setDelegatePermissions(v=>e.target.checked?[...v,p.id]:v.filter(x=>x!==p.id))}/><span><span className="block text-sm font-bold">{p.label}</span><span className="mt-1 block text-[11px] text-slate-500">{p.description}</span></span></label>)}</div><div className="flex gap-2"><button onClick={()=>void saveDelegate()} disabled={busy||!delegateEmail.includes("@")||!delegatePermissions.length} className="btn-primary flex-1">حفظ الصلاحيات</button><button onClick={()=>setShowDelegateForm(false)} className="btn-secondary">إلغاء</button></div></div>}
     <div className="space-y-2">{delegates.map(d=><article key={d.user_id} className="flex items-start gap-3 rounded-2xl border border-slate-100 p-3 sm:p-4"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700"><LockKeyhole size={18}/></div><div className="min-w-0 flex-1"><div dir="ltr" className="break-all text-sm font-bold">{d.email}</div><div className="mt-2 flex flex-wrap gap-1.5">{(d.permissions||[]).map((id:string)=><span key={id} className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{permissionOptions.find(p=>p.id===id)?.label||id}</span>)}</div></div><button onClick={()=>void removeDelegate(d.user_id)} disabled={busy} title="إلغاء الصلاحيات" className="rounded-xl border border-red-100 p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 size={16}/></button></article>)}{!delegates.length&&<div className="empty">لا يوجد مديرون مفوضون حتى الآن.</div>}</div>
    </section>}

    {busy&&<div className="py-2 text-center text-xs text-slate-400">جارٍ تحديث البيانات…</div>}
   </main>
  </div>
  <nav aria-label="التنقل السريع" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-1 border-t border-slate-200 bg-white/95 px-2 pb-safe pt-2 shadow-[0_-8px_30px_rgba(15,23,42,.08)] backdrop-blur lg:hidden">
   {(["overview","companies","channels","analytics"] as Section[]).filter(id=>id==="channels"||nav.some(item=>item.id===id)).map(id=>{const item=id==="channels"?{id:"channels",label:"القنوات",icon:Radio}:nav.find(x=>x.id===id)!;return navButton(item,true);})}
   <button type="button" onClick={()=>setMobileMenuOpen(true)} className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[10px] font-semibold text-slate-500 hover:bg-slate-50"><Menu size={19}/><span>المزيد</span></button>
  </nav>
  {mobileMenuOpen&&<div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="قائمة إدارة Sello"><button type="button" className="absolute inset-0 h-full w-full bg-slate-950/45" aria-label="إغلاق القائمة" onClick={()=>setMobileMenuOpen(false)}/><aside className="absolute inset-y-0 right-0 flex w-[min(86vw,340px)] flex-col overflow-y-auto border-l border-slate-200 bg-white p-4 shadow-2xl"><div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-950 text-white"><ShieldCheck size={20}/></span><span><span className="block font-black">Sello Control</span><span className="block text-[10px] text-slate-400">{isSuperAdmin?"المدير الأعلى":"مدير مفوض"}</span></span></div><button type="button" onClick={()=>setMobileMenuOpen(false)} className="icon-btn" aria-label="إغلاق"><X size={18}/></button></div>{["الرئيسية","إدارة المنصة","القنوات والتكاملات","الأمان"].map(group=><div key={group} className="mb-4"><div className="mb-2 px-2 text-[10px] font-bold text-slate-400">{group}</div><div className="space-y-1">{nav.filter(item=>item.group===group).map(item=>navButton(item))}</div></div>)}<div className="mt-auto rounded-2xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">جميع أقسام الإدارة متاحة من هذه القائمة، مع إظهار الأقسام المسموح بها لحسابك فقط.</div></aside></div>}
 </div>;
}
