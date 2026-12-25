import React,{useCallback,useEffect,useMemo,useState} from "react";
import {getFunctionErrorMessage} from "../lib/functionError";
import {
 ShieldCheck,RefreshCw,Send,CheckCircle2,AlertCircle,Building2,UserPlus,Trash2,
 LockKeyhole,LayoutDashboard,Users,Radio,MessageCircle,ChevronLeft,Copy,ExternalLink,
 Mail,BarChart3,Search,Activity,Globe2,Settings,Smartphone,PlugZap,Menu,X,Handshake,PlusCircle,FileText
} from "lucide-react";

type Section = "overview"|"companies"|"analytics"|"channels"|"whatsapp"|"email"|"telegram"|"integrations"|"admins";
type Channel = {id:string;tenant_id:string;platform:string;display_name?:string;pending_phone?:string;display_phone?:string;phone_number_id?:string;waba_id?:string;email_address?:string;telegram_bot_username?:string;telegram_start_key?:string;telegram_deep_link?:string;telegram_private_bot_username?:string;telegram_private_deep_link?:string;telegram_private_is_active?:boolean;connection_mode?:"central"|"private";is_active?:boolean;connection_status?:string;onboarding_status?:string;tenants?:{name?:string;slug?:string}};
const permissionOptions=[
 {id:"view_companies",label:"عرض الشركات",description:"عرض مساحات العمل ومؤشرات المنصة"},
 {id:"manage_channels",label:"إدارة القنوات",description:"إدارة قنوات WhatsApp والبريد للشركات"},
 {id:"manage_integrations",label:"التكاملات المركزية",description:"إعداد بوت Telegram والتكاملات المركزية"}
];
const statusLabel=(c:Channel)=>c.is_active&&c.connection_status==="connected"?"متصلة":c.connection_status==="error"?"تحتاج معالجة":c.connection_status==="pending"?"بانتظار التحقق":c.is_active?"قيد المراجعة":"غير مفعلة";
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
 const [exchangeDraft,setExchangeDraft]=useState({partner_id:"",direction:"requested_from_partner",title:"",description:""});
 const [analyticsData,setAnalyticsData]=useState<any>(null);
 const [usageData,setUsageData]=useState<any>(null);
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
 const [selectedChannelCompanyId,setSelectedChannelCompanyId]=useState<string|null>(null);
 const [editingCompanyId,setEditingCompanyId]=useState<string|null>(null);
 const [companyDraft,setCompanyDraft]=useState<any>({});
 const [telegramTokens,setTelegramTokens]=useState<Record<string,string>>({});
 const [telegramBotLinks,setTelegramBotLinks]=useState<Record<string,string>>({});
 const [waCredentials,setWaCredentials]=useState<Record<string,{phone_number_id:string;waba_id:string;access_token:string;verify_token:string;code_method?:"SMS"|"VOICE"}>>({});
 const [centralWhatsAppForm,setCentralWhatsAppForm]=useState({phone_number_id:"",waba_id:"",access_token:"",verify_token:""});
 const [centralWhatsAppStatus,setCentralWhatsAppStatus]=useState<any>(null);
 const [emailCredentials,setEmailCredentials]=useState<Record<string,{email_address:string;api_key:string;webhook_secret:string}>>({});

 const canCompanies=isSuperAdmin||permissions.includes("view_companies");
 const canChannels=isSuperAdmin||permissions.includes("manage_channels");
 const canIntegrations=isSuperAdmin||permissions.includes("manage_integrations");
 const nav=useMemo(()=>[
  {id:"channels" as Section,label:"مركز القنوات",icon:Radio,show:canChannels||canIntegrations,group:"القنوات والتكاملات"},
  {id:"companies" as Section,label:"الشركات",icon:Building2,show:canCompanies,group:"إدارة المنصة"},
  {id:"whatsapp" as Section,label:"WhatsApp",icon:MessageCircle,show:canChannels,group:"القنوات والتكاملات"},
  {id:"telegram" as Section,label:"Telegram",icon:Send,show:canIntegrations||canChannels,group:"القنوات والتكاملات"},
  {id:"integrations" as Section,label:"الشراكات والتكاملات",icon:Handshake,show:isSuperAdmin,group:"إدارة المنصة"},
  {id:"admins" as Section,label:"المديرون والصلاحيات",icon:Users,show:isSuperAdmin,group:"الأمان"}
 ].filter(x=>x.show),[canCompanies,canChannels,canIntegrations,isSuperAdmin]);

 const load=useCallback(async()=>{
  setBusy(true);setError("");
  const failures:string[]=[];
  const capture=async(label:string,task:Promise<any>,apply:(data:any)=>void)=>{
   try{
    const result=await task;
    if(result?.error)throw result.error;
    if(result?.data?.error)throw new Error(result.data.error);
    apply(result?.data);
   }catch(e){
    const message=e instanceof Error?e.message:String(e||"تعذر التحميل");
    failures.push(label+": "+message);
   }
  };
  const tasks:Promise<void>[]=[];
  if(canChannels){
   tasks.push(capture("القنوات",supabase.functions.invoke("admin-meta-otp",{body:{action:"list_channels"}}),data=>setChannels((data?.channels||[]).filter((channel:any)=>["whatsapp","telegram"].includes(String(channel.platform))))));
   tasks.push(capture("واتساب المركزي",supabase.functions.invoke("admin-meta-otp",{body:{action:"central_whatsapp_status"}}),data=>setCentralWhatsAppStatus(data||null)));
  }
  if(canCompanies){
   tasks.push(capture("الشركات",supabase.rpc("admin_list_tenants"),data=>setCompanies(data||[])));
   tasks.push(capture("استخدام الشركات والقنوات",supabase.rpc("admin_platform_usage_by_tenant",{p_days:analyticsDays}),data=>setUsageData(data||null)));
  }
  if(canIntegrations)tasks.push(capture("حالة Telegram",supabase.functions.invoke("admin-meta-otp",{body:{action:"central_telegram_status"}}),data=>setCentralStatus(data||null)));
  if(isSuperAdmin){
   tasks.push(capture("المديرون المفوضون",supabase.rpc("admin_list_platform_delegates"),data=>setDelegates(data||[])));
   tasks.push(capture("الشراكات",supabase.rpc("admin_list_integration_partners_v2"),data=>setIntegrations(data||[])));
  }
  await Promise.all(tasks);
  if(failures.length)setError(failures.join(" · "));
  setBusy(false);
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
 const checkAllTelegramBots=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const result=await supabase.functions.invoke("admin-meta-otp",{body:{action:"sync_all_telegram_bots"}});
   if(result.error)throw new Error(await getFunctionErrorMessage(result.error,"تعذر فحص البوتات."));
   if(result.data?.error)throw new Error(result.data.error);
   setNotice(result.data?.message||"اكتمل فحص البوتات.");
   if(result.data?.results?.some((x:any)=>!x.healthy))setError(result.data.results.filter((x:any)=>!x.healthy).map((x:any)=>"@"+(x.username||"bot")+": "+x.error).join(" · "));
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر فحص جميع البوتات.");}
  finally{setBusy(false);}
 };
 const checkCentralTelegram=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const result=await supabase.functions.invoke("admin-meta-otp",{body:{action:"central_telegram_sync"}});
   if(result.error)throw new Error(await getFunctionErrorMessage(result.error,"تعذر فحص البوت المركزي."));
   if(result.data?.error)throw new Error(result.data.error);
   setNotice([result.data?.message,result.data?.pending_update_count?("رسائل معلقة: "+result.data.pending_update_count):"",result.data?.last_error_message?("آخر خطأ: "+result.data.last_error_message):""].filter(Boolean).join(" · "));
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر فحص البوت المركزي.");}
  finally{setBusy(false);}
 };
 const saveWhatsApp=async(c:Channel)=>{
  const form=waCredentials[c.id]||{phone_number_id:c.phone_number_id||"",waba_id:c.waba_id||"",access_token:"",verify_token:""};
  await runAction("configure_whatsapp_credentials",{tenant_id:c.tenant_id,channel_id:c.id,access_token:form.access_token,verify_token:form.verify_token},"تم حفظ بيانات Meta بأمان.");
 };
 const saveCentralWhatsApp=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const result=await supabase.functions.invoke("admin-meta-otp",{body:{action:"configure_central_whatsapp",...centralWhatsAppForm}});
   if(result.error)throw new Error(await getFunctionErrorMessage(result.error,"تعذر حفظ إعدادات واتساب المركزي."));
   if(result.data?.error)throw new Error(result.data.error);
   setCentralWhatsAppForm({phone_number_id:"",waba_id:"",access_token:"",verify_token:""});
   setNotice(result.data?.message||"تم حفظ إعدادات واتساب المركزي والتحقق منها.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ إعدادات واتساب المركزي.");}
  finally{setBusy(false);}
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

 const editCompany=async(id:string)=>{
  setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.rpc("admin_get_tenant_admin_details",{p_tenant_id:id});if(error)throw error;if(!data)throw new Error("تعذر تحميل بيانات الشركة.");setCompanyDraft({...data,logo_url:data.logo_url||data.brand_logo_url||""});setEditingCompanyId(id);}
  catch(e){setError(e instanceof Error?e.message:"تعذر تحميل بيانات الشركة.");}
  finally{setBusy(false);}
 };
 const saveCompany=async()=>{
  if(!editingCompanyId)return;
  setBusy(true);setError("");setNotice("");
  try{
   const patch={name:companyDraft.name,slug:companyDraft.slug,currency_code:companyDraft.currency_code,is_active:!!companyDraft.is_active,
    industry:companyDraft.industry,max_discount_percent:Number(companyDraft.max_discount_percent||0),reply_style:companyDraft.reply_style,
    custom_reply_instructions:companyDraft.custom_reply_instructions||"",owner_phone:companyDraft.owner_phone||"",
    welcome_message:companyDraft.welcome_message||"",assistant_name:companyDraft.assistant_name||"",
    brand_primary_color:companyDraft.brand_primary_color,brand_background_color:companyDraft.brand_background_color,
    logo_url:companyDraft.logo_url||"",brand_logo_url:companyDraft.logo_url||"",bot_display_name:companyDraft.bot_display_name||"",bot_agent_name:companyDraft.bot_agent_name||"",
    bot_role:companyDraft.bot_role||"",brand_voice:companyDraft.brand_voice||"",legal_name:companyDraft.legal_name||"",commercial_registration_number:companyDraft.commercial_registration_number||"",tax_registration_number:companyDraft.tax_registration_number||"",country:companyDraft.country||"",city:companyDraft.city||"",business_address:companyDraft.business_address||"",public_phone:companyDraft.public_phone||"",public_email:companyDraft.public_email||"",website_url:companyDraft.website_url||"",business_description:companyDraft.business_description||"",business_hours:companyDraft.business_hours||""};
   const {error}=await supabase.rpc("admin_update_tenant",{p_tenant_id:editingCompanyId,p_patch:patch});if(error)throw error;
   setNotice("تم تحديث بيانات الشركة بنجاح.");setEditingCompanyId(null);setCompanyDraft({});await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر تحديث بيانات الشركة.");}
  finally{setBusy(false);}
 };
 const savePrivateTelegram=async(c:Channel)=>{
  const token=(telegramTokens[c.id]||"").trim();
  if(!token)return;
  setBusy(true);setError("");setNotice("");
  try{
   const {data,error}=await supabase.functions.invoke("admin-meta-otp",{body:{action:"configure_private_telegram",tenant_id:c.tenant_id,channel_id:c.id,bot_token:token,bot_url:(telegramBotLinks[c.id]||"").trim()}});
   if(error)throw new Error(await getFunctionErrorMessage(error,"تعذر حفظ توكن بوت الشركة."));
   if(data?.error)throw new Error(data.error);
   setTelegramTokens(v=>({...v,[c.id]:""}));setTelegramBotLinks(v=>({...v,[c.id]:""}));setNotice(data?.message||"تم حفظ توكن البوت.");await load();
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ توكن البوت.");}
  finally{setBusy(false);}
 };
 const telegramChannels=channels.filter(c=>c.platform==="telegram");
 const visibleTelegramChannels=selectedChannelCompanyId?telegramChannels.filter(c=>c.tenant_id===selectedChannelCompanyId):telegramChannels;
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
 const selectedChannelCompany=companies.find(c=>c.id===selectedChannelCompanyId)||null;
 const selectedCompanyChannels=channels.filter(c=>c.tenant_id===selectedChannelCompanyId&&["whatsapp","telegram"].includes(String(c.platform)));
 const selectedCompanyUsage=(usageData?.companies||[]).find((c:any)=>c.tenant_id===selectedChannelCompanyId)||null;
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

    {section==="companies"&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">دليل الشركات</h2><p className="mt-1 text-xs text-slate-500">حالة كل مساحة عمل وعدد الأعضاء والقنوات</p></div><span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold">{companies.length} شركة</span></div><div className="relative mb-4"><Search className="absolute right-3 top-3 text-slate-400" size={16}/><input value={companyQuery} onChange={e=>setCompanyQuery(e.target.value)} className="field pr-10" placeholder="ابحث باسم الشركة أو المعرّف"/></div>
     {editingCompanyId&&<div className="mb-5 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
      <div className="flex items-center justify-between gap-2"><div><h3 className="font-black">تعديل بيانات الشركة</h3><p className="mt-1 text-xs text-slate-500">تُحفظ التغييرات مباشرة في مساحة الشركة المحددة.</p></div><button onClick={()=>{setEditingCompanyId(null);setCompanyDraft({});}} className="btn-secondary">إغلاق</button></div>
      <div className="grid gap-3 sm:grid-cols-2">
       <label className="text-xs font-bold text-slate-600">اسم الشركة<input className="field mt-1" value={companyDraft.name||""} onChange={e=>setCompanyDraft((v:any)=>({...v,name:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">المعرّف المختصر (Slug)<input dir="ltr" className="field mt-1" value={companyDraft.slug||""} onChange={e=>setCompanyDraft((v:any)=>({...v,slug:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">العملة<input dir="ltr" maxLength={3} className="field mt-1" value={companyDraft.currency_code||""} onChange={e=>setCompanyDraft((v:any)=>({...v,currency_code:e.target.value.toUpperCase()}))}/></label>
       <label className="text-xs font-bold text-slate-600">النشاط<input className="field mt-1" value={companyDraft.industry||""} onChange={e=>setCompanyDraft((v:any)=>({...v,industry:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">الحد الأقصى للخصم %<input type="number" min="0" max="100" className="field mt-1" value={companyDraft.max_discount_percent??0} onChange={e=>setCompanyDraft((v:any)=>({...v,max_discount_percent:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">أسلوب الرد<select className="field mt-1" value={companyDraft.reply_style||"professional"} onChange={e=>setCompanyDraft((v:any)=>({...v,reply_style:e.target.value}))}><option value="professional">احترافي</option><option value="friendly">ودود</option><option value="concise">مختصر</option><option value="formal">رسمي</option><option value="custom">مخصص</option></select></label>
       <label className="text-xs font-bold text-slate-600">هاتف المالك<input dir="ltr" className="field mt-1" value={companyDraft.owner_phone||""} onChange={e=>setCompanyDraft((v:any)=>({...v,owner_phone:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">اسم المساعد<input className="field mt-1" value={companyDraft.assistant_name||""} onChange={e=>setCompanyDraft((v:any)=>({...v,assistant_name:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">اسم البوت الظاهر<input className="field mt-1" value={companyDraft.bot_display_name||""} onChange={e=>setCompanyDraft((v:any)=>({...v,bot_display_name:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">اسم الوكيل<input className="field mt-1" value={companyDraft.bot_agent_name||""} onChange={e=>setCompanyDraft((v:any)=>({...v,bot_agent_name:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">رابط الشعار<input dir="ltr" className="field mt-1" value={companyDraft.logo_url||""} onChange={e=>setCompanyDraft((v:any)=>({...v,logo_url:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">اللون الأساسي<input type="color" className="field mt-1 h-11" value={companyDraft.brand_primary_color||"#087F5B"} onChange={e=>setCompanyDraft((v:any)=>({...v,brand_primary_color:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">لون الخلفية<input type="color" className="field mt-1 h-11" value={companyDraft.brand_background_color||"#F3F7F5"} onChange={e=>setCompanyDraft((v:any)=>({...v,brand_background_color:e.target.value}))}/></label>
       <div className="sm:col-span-2 mt-2 border-t border-slate-200 pt-3"><h4 className="mb-2 text-sm font-black text-slate-800">بيانات الشركة التي يستخدمها الذكاء الاصطناعي في الرد على العملاء</h4><p className="mb-3 text-[11px] text-slate-500">أدخل المعلومات التي يمكن مشاركتها مع العملاء، مثل السجل التجاري وبيانات التواصل والعنوان.</p></div>
       <label className="text-xs font-bold text-slate-600">الاسم القانوني<input className="field mt-1" value={companyDraft.legal_name||""} onChange={e=>setCompanyDraft((v:any)=>({...v,legal_name:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">رقم السجل التجاري<input dir="ltr" className="field mt-1" value={companyDraft.commercial_registration_number||""} onChange={e=>setCompanyDraft((v:any)=>({...v,commercial_registration_number:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">الرقم الضريبي<input dir="ltr" className="field mt-1" value={companyDraft.tax_registration_number||""} onChange={e=>setCompanyDraft((v:any)=>({...v,tax_registration_number:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">الدولة<input className="field mt-1" value={companyDraft.country||""} onChange={e=>setCompanyDraft((v:any)=>({...v,country:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">المدينة<input className="field mt-1" value={companyDraft.city||""} onChange={e=>setCompanyDraft((v:any)=>({...v,city:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">العنوان التجاري<input className="field mt-1" value={companyDraft.business_address||""} onChange={e=>setCompanyDraft((v:any)=>({...v,business_address:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">رقم التواصل العام<input dir="ltr" className="field mt-1" value={companyDraft.public_phone||""} onChange={e=>setCompanyDraft((v:any)=>({...v,public_phone:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">البريد العام<input dir="ltr" className="field mt-1" value={companyDraft.public_email||""} onChange={e=>setCompanyDraft((v:any)=>({...v,public_email:e.target.value}))}/></label>
       <label className="text-xs font-bold text-slate-600">الموقع الإلكتروني<input dir="ltr" className="field mt-1" value={companyDraft.website_url||""} onChange={e=>setCompanyDraft((v:any)=>({...v,website_url:e.target.value}))}/></label>
       <label className="sm:col-span-2 text-xs font-bold text-slate-600">وصف الشركة ونشاطها<textarea rows={3} className="field mt-1" value={companyDraft.business_description||""} onChange={e=>setCompanyDraft((v:any)=>({...v,business_description:e.target.value}))}/></label>
       <label className="sm:col-span-2 text-xs font-bold text-slate-600">ساعات العمل<textarea rows={2} className="field mt-1" value={companyDraft.business_hours||""} onChange={e=>setCompanyDraft((v:any)=>({...v,business_hours:e.target.value}))}/></label>
       <label className="sm:col-span-2 text-xs font-bold text-slate-600">رسالة الترحيب<textarea rows={2} className="field mt-1" value={companyDraft.welcome_message||""} onChange={e=>setCompanyDraft((v:any)=>({...v,welcome_message:e.target.value}))}/></label>
       <label className="sm:col-span-2 text-xs font-bold text-slate-600">تعليمات الرد المخصصة<textarea rows={3} className="field mt-1" value={companyDraft.custom_reply_instructions||""} onChange={e=>setCompanyDraft((v:any)=>({...v,custom_reply_instructions:e.target.value}))}/></label>
       <label className="sm:col-span-2 flex items-center gap-3 rounded-xl bg-white p-3 text-sm font-bold"><input type="checkbox" checked={!!companyDraft.is_active} onChange={e=>setCompanyDraft((v:any)=>({...v,is_active:e.target.checked}))}/>الشركة مفعّلة</label>
      </div>
      <div className="flex flex-wrap gap-2"><button disabled={busy||!String(companyDraft.name||"").trim()||!String(companyDraft.slug||"").trim()} onClick={()=>void saveCompany()} className="btn-primary"><CheckCircle2 size={15}/>حفظ تعديلات الشركة</button><button disabled={busy} onClick={()=>{setEditingCompanyId(null);setCompanyDraft({});}} className="btn-secondary">إلغاء</button></div>
     </div>}{filteredCompanies.length?<div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead><tr className="border-b border-slate-100 text-xs text-slate-400"><th className="px-3 py-3">الشركة</th><th className="px-3 py-3">الأعضاء</th><th className="px-3 py-3">القنوات</th><th className="px-3 py-3">العملة</th><th className="px-3 py-3">تاريخ التسجيل</th><th className="px-3 py-3">الحالة</th></tr></thead><tbody>{filteredCompanies.map(c=><tr key={c.id} className="border-b border-slate-50 last:border-0"><td className="px-3 py-3"><div className="font-bold">{c.name}</div><div dir="ltr" className="text-[10px] text-slate-400">{c.slug}</div>{isSuperAdmin&&<button onClick={()=>void editCompany(c.id)} className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700"><Settings size={12}/>تعديل الشركة</button>}</td><td className="px-3 py-3 tabular-nums">{c.member_count||0}</td><td className="px-3 py-3 tabular-nums">{c.channel_count||0}</td><td className="px-3 py-3">{c.currency_code||"—"}</td><td className="px-3 py-3 text-xs text-slate-500">{c.created_at?new Date(c.created_at).toLocaleDateString("ar"): "—"}</td><td className="px-3 py-3"><StatusPill active={!!c.is_active} label={c.is_active?"نشطة":"موقوفة"}/></td></tr>)}</tbody></table></div>:<div className="empty">لا توجد شركات مطابقة لبحثك.</div>}</section>}

    {section==="analytics"&&<div className="space-y-4">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">تحليلات المنصة</h2><p className="mt-1 text-xs text-slate-500">مؤشرات تشغيل حقيقية مجمعة من سجلات الشركات والقنوات والمحادثات والاستخدام.</p></div><div className="flex rounded-xl border border-slate-200 bg-white p-1">{[7,30,90].map(days=><button key={days} onClick={()=>setAnalyticsDays(days)} className={"rounded-lg px-3 py-2 text-xs font-bold transition "+(analyticsDays===days?"bg-emerald-700 text-white":"text-slate-500 hover:bg-slate-50")}>{days} يوم</button>)}</div></div>
     <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metric("الشركات النشطة",analyticsTotals.active_companies??activeCompanies,"من "+(analyticsTotals.companies??companies.length)+" شركة",Building2)}
      {metric("المحادثات",analyticsTotals.conversations??"—",(analyticsTotals.human_takeover_conversations??0)+" محولة للموظفين",MessageCircle)}
      {metric("الرسائل",analyticsTotals.messages??"—",(analyticsTotals.inbound_messages??0)+" واردة · "+(analyticsTotals.outbound_messages??0)+" صادرة",Mail)}
      {metric("استخدام الذكاء الاصطناعي",analyticsTotals.ai_events??"—",(analyticsTotals.ai_units??0)+" وحدة استخدام",Activity)}
     </div>
     <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metric("رسائل الشركات",usageData?.totals?.messages??"—","الواردة والصادرة خلال "+analyticsDays+" يوماً",Mail)}
      {metric("رسائل العملاء",usageData?.totals?.inbound_messages??"—","إجمالي الرسائل الواردة",MessageCircle)}
      {metric("الرسائل الصادرة",usageData?.totals?.outbound_messages??"—","إجمالي الرسائل المرسلة",Send)}
      {metric("مخرجات الذكاء الاصطناعي",usageData?.totals?.ai_outputs??"—","ردود AI المسجلة فعلياً",Activity)}
     </div>
     <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4"><h3 className="font-black">استهلاك الرسائل والذكاء الاصطناعي حسب الشركة والقناة</h3><p className="mt-1 text-xs leading-5 text-slate-500">تفصيل للفترة المحددة، مع فصل رسائل العملاء عن الرسائل الصادرة وردود الذكاء الاصطناعي.</p></div>
      {(usageData?.companies||[]).length?<div className="space-y-4">{usageData.companies.map((company:any)=><article key={company.tenant_id} className="overflow-hidden rounded-2xl border border-slate-100">
       <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-3 py-3"><div className="font-black">{company.company_name||"شركة بدون اسم"}</div><div className="flex flex-wrap gap-3 text-[11px] tabular-nums text-slate-600"><span>الكل: <b>{company.messages}</b></span><span>وارد: <b>{company.inbound_messages}</b></span><span>صادر: <b>{company.outbound_messages}</b></span><span className="text-violet-700">AI: <b>{company.ai_outputs}</b></span></div></div>
       <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-right text-xs"><thead className="text-[10px] text-slate-400"><tr><th className="px-3 py-2">القناة</th><th className="px-3 py-2">إجمالي الرسائل</th><th className="px-3 py-2">واردة</th><th className="px-3 py-2">صادرة</th><th className="px-3 py-2">مخرجات AI</th></tr></thead><tbody>{(company.channels||[]).map((channel:any)=><tr key={channel.platform} className="border-t border-slate-50"><td className="px-3 py-2 font-bold">{channel.platform==="whatsapp"?"WhatsApp":channel.platform==="telegram"?"Telegram":channel.platform==="email"?"البريد الإلكتروني":channel.platform}{channel.channel_name&&channel.channel_name!==channel.platform?" · "+channel.channel_name:""}</td><td className="px-3 py-2 tabular-nums">{channel.messages}</td><td className="px-3 py-2 tabular-nums">{channel.inbound_messages}</td><td className="px-3 py-2 tabular-nums">{channel.outbound_messages}</td><td className="px-3 py-2 font-bold tabular-nums text-violet-700">{channel.ai_outputs}</td></tr>)}</tbody></table></div>
      </article>)}</div>:<div className="empty">لا توجد شركات أو بيانات رسائل في الفترة المحددة.</div>}
     </section>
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
     <div><h2 className="text-lg font-black">مركز قنوات التواصل</h2><p className="mt-1 text-xs leading-6 text-slate-500">ابحث عن الشركة ثم افتح ملفها لمراجعة كل قنواتها وبوتاتها واستخداماتها بشكل مستقل.</p></div>
     <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="relative"><Search className="absolute right-3 top-3 text-slate-400" size={17}/><input value={companyQuery} onChange={e=>setCompanyQuery(e.target.value)} className="field pr-10" placeholder="ابحث باسم الشركة أو المعرّف..." /></div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{filteredCompanies.map((company:any)=>{
       const rows=channels.filter(ch=>ch.tenant_id===company.id&&["whatsapp","telegram"].includes(String(ch.platform)));
       const usage=(usageData?.companies||[]).find((x:any)=>x.tenant_id===company.id);
       const active=rows.filter(ch=>ch.is_active).length;
       return <button type="button" key={company.id} onClick={()=>setSelectedChannelCompanyId(company.id)} className={"rounded-xl border p-3 text-right transition "+(selectedChannelCompanyId===company.id?"border-emerald-500 bg-emerald-50":"border-slate-200 hover:border-emerald-300 hover:bg-slate-50")}>
        <div className="flex items-center justify-between gap-2"><span className="truncate font-black">{company.name||"شركة بدون اسم"}</span><ChevronLeft size={16} className="shrink-0 text-slate-400"/></div>
        <div className="mt-1 text-[10px] text-slate-400">{company.slug||"—"}</div>
        <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-slate-600"><span>{rows.length} قناة</span><span>{active} نشطة</span><span>{Number(usage?.messages||0).toLocaleString("en")} رسالة</span><span>AI {Number(usage?.ai_outputs||0).toLocaleString("en")}</span></div>
       </button>;
      })}</div>
      {!filteredCompanies.length&&<div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">لا توجد شركة تطابق البحث.</div>}
     </section>
     {selectedChannelCompany&&<section className="rounded-3xl border border-emerald-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[10px] font-bold text-emerald-700">ملف قنوات الشركة</div><h3 className="mt-1 text-xl font-black">{selectedChannelCompany.name}</h3><p className="mt-1 text-xs text-slate-500">{selectedChannelCompany.slug||selectedChannelCompany.id}</p></div><div className="flex gap-2"><button type="button" onClick={()=>setSection("telegram")} className="btn-primary">إدارة بوتات Telegram</button><button type="button" onClick={()=>setSelectedChannelCompanyId(null)} className="btn-secondary">إغلاق التفاصيل</button></div></div>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
       {metric("القنوات",selectedCompanyChannels.length,"كل القنوات المسجلة",Radio)}
       {metric("القنوات النشطة",selectedCompanyChannels.filter(ch=>ch.is_active).length,"حسب حالة القناة",Activity)}
       {metric("الرسائل",selectedCompanyUsage?.messages||0,"خلال "+analyticsDays+" يوماً",MessageCircle)}
       {metric("مخرجات AI",selectedCompanyUsage?.ai_outputs||0,"ردود الذكاء الاصطناعي",Send)}
      </div>
      <div className="space-y-2">{selectedCompanyChannels.map(ch=><article key={ch.id} className="rounded-xl border border-slate-100 p-3">
       <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-bold">{ch.platform==="telegram"?"Telegram":ch.platform==="whatsapp"?"WhatsApp":ch.platform==="email"?"البريد الإلكتروني":ch.platform} · {ch.display_name||ch.telegram_bot_username||ch.telegram_private_bot_username||ch.email_address||ch.display_phone||"قناة"}</div><StatusPill active={!!ch.is_active&&ch.connection_status==="connected"} label={statusLabel(ch)}/></div>
       {ch.platform==="telegram"&&<div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500"><span>المركزي: {ch.telegram_bot_username?"@"+ch.telegram_bot_username:"غير مربوط"}</span><span>الخاص: {ch.telegram_private_bot_username?"@"+ch.telegram_private_bot_username:"غير مربوط"}</span><span>الخاص {ch.telegram_private_is_active?"مفعّل":"متوقف"}</span></div>}
       <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">{(selectedCompanyUsage?.channels||[]).filter((u:any)=>u.channel_id===ch.id).map((u:any)=><span key={u.channel_id}>رسائل {u.messages} · وارد {u.inbound_messages} · صادر {u.outbound_messages} · AI {u.ai_outputs}</span>)}</div>
      </article>)}
      {!selectedCompanyChannels.length&&<div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">لا توجد قنوات مسجلة لهذه الشركة.</div>}</div>
     </section>}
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
     {showPartnerForm&&<div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"><h3 className="font-black">تسجيل شركة شريكة جديدة</h3><div className="grid gap-3 sm:grid-cols-2"><input className="field" placeholder="الاسم القانوني للشركة *" value={partnerForm.legal_name} onChange={e=>setPartnerForm(v=>({...v,legal_name:e.target.value}))}/><input className="field" placeholder="الاسم التجاري" value={partnerForm.brand_name} onChange={e=>setPartnerForm(v=>({...v,brand_name:e.target.value}))}/><input className="field" placeholder="الموقع الإلكتروني" dir="ltr" value={partnerForm.website_url} onChange={e=>setPartnerForm(v=>({...v,website_url:e.target.value}))}/><input className="field" placeholder="الدولة" value={partnerForm.country} onChange={e=>setPartnerForm(v=>({...v,country:e.target.value}))}/><input className="field" placeholder="اسم مسؤول التواصل" value={partnerForm.contact_name} onChange={e=>setPartnerForm(v=>({...v,contact_name:e.target.value}))}/><input className="field" placeholder="البريد الإلكتروني" dir="ltr" value={partnerForm.contact_email} onChange={e=>setPartnerForm(v=>({...v,contact_email:e.target.value}))}/><input className="field" placeholder="رقم الهاتف" dir="ltr" value={partnerForm.contact_phone} onChange={e=>setPartnerForm(v=>({...v,contact_phone:e.target.value}))}/><textarea className="field sm:col-span-2" placeholder="ملاحظات التواصل والاتفاق" value={partnerForm.notes} onChange={e=>setPartnerForm(v=>({...v,notes:e.target.value}))}/></div><div className="flex gap-2"><button disabled={busy||!partnerForm.legal_name.trim()} onClick={async()=>{setBusy(true);setError("");try{const {data:partnerId,error}=await supabase.rpc("admin_create_integration_partner",{p_legal_name:partnerForm.legal_name,p_brand_name:partnerForm.brand_name,p_website_url:partnerForm.website_url,p_country:partnerForm.country,p_contact_name:partnerForm.contact_name,p_contact_email:partnerForm.contact_email,p_contact_phone:partnerForm.contact_phone,p_notes:partnerForm.notes});if(error)throw error;if(partnerId){const seeded=await supabase.rpc("admin_seed_partner_exchange_checklist",{p_partner_id:partnerId});if(seeded.error)throw seeded.error;}setPartnerForm({legal_name:"",brand_name:"",website_url:"",country:"",contact_name:"",contact_email:"",contact_phone:"",notes:""});setShowPartnerForm(false);setNotice("تم تسجيل الشركة الشريكة.");await load();}catch(e){setError(e instanceof Error?e.message:"تعذر تسجيل الشريك.");}finally{setBusy(false);}}} className="btn-primary">حفظ الشركة الشريكة</button><button onClick={()=>setShowPartnerForm(false)} className="btn-secondary">إلغاء</button></div></div>}
     {showSystemForm&&<div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"><h3 className="font-black">إضافة نظام تابع لشريك</h3><div className="grid gap-3 sm:grid-cols-2"><select className="field" value={systemForm.partner_id} onChange={e=>setSystemForm(v=>({...v,partner_id:e.target.value}))}><option value="">اختر الشركة المطوّرة *</option>{integrations.map(p=><option key={p.partner_id} value={p.partner_id}>{p.brand_name||p.legal_name}</option>)}</select><input className="field" placeholder="اسم النظام المحاسبي *" value={systemForm.system_name} onChange={e=>setSystemForm(v=>({...v,system_name:e.target.value}))}/><select className="field" value={systemForm.category} onChange={e=>setSystemForm(v=>({...v,category:e.target.value}))}><option value="accounting">نظام محاسبي</option><option value="erp">ERP</option><option value="pos">نقاط بيع</option><option value="inventory">إدارة مخزون</option><option value="other">أخرى</option></select><select className="field" value={systemForm.auth_type} onChange={e=>setSystemForm(v=>({...v,auth_type:e.target.value}))}><option value="not_provided">لم تحدد المصادقة</option><option value="oauth2">OAuth 2.0</option><option value="bearer">Bearer Token</option><option value="api_key">API Key</option><option value="basic">Basic Auth</option><option value="custom">مخصصة</option></select><input className="field" dir="ltr" placeholder="API Base URL" value={systemForm.api_base_url} onChange={e=>setSystemForm(v=>({...v,api_base_url:e.target.value}))}/><input className="field" placeholder="إصدار API" value={systemForm.api_version} onChange={e=>setSystemForm(v=>({...v,api_version:e.target.value}))}/><input className="field sm:col-span-2" dir="ltr" placeholder="رابط توثيق API" value={systemForm.documentation_url} onChange={e=>setSystemForm(v=>({...v,documentation_url:e.target.value}))}/><input className="field sm:col-span-2" placeholder="البيانات التي يوفرها (مثال: products, inventory, prices)" value={systemForm.capabilities} onChange={e=>setSystemForm(v=>({...v,capabilities:e.target.value}))}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={systemForm.sandbox_available} onChange={e=>setSystemForm(v=>({...v,sandbox_available:e.target.checked}))}/>يوفر بيئة اختبار Sandbox</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={systemForm.webhook_supported} onChange={e=>setSystemForm(v=>({...v,webhook_supported:e.target.checked}))}/>يدعم Webhooks</label></div><div className="flex gap-2"><button disabled={busy||!systemForm.partner_id||!systemForm.system_name.trim()} onClick={async()=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_create_integration_system",{p_partner_id:systemForm.partner_id,p_system_name:systemForm.system_name,p_category:systemForm.category,p_api_base_url:systemForm.api_base_url,p_api_version:systemForm.api_version,p_documentation_url:systemForm.documentation_url,p_auth_type:systemForm.auth_type,p_capabilities:systemForm.capabilities.split(",").map(x=>x.trim()).filter(Boolean),p_sandbox_available:systemForm.sandbox_available,p_webhook_supported:systemForm.webhook_supported});if(error)throw error;setSystemForm({partner_id:"",system_name:"",category:"accounting",api_base_url:"",api_version:"",documentation_url:"",auth_type:"not_provided",capabilities:"products,inventory,prices",sandbox_available:false,webhook_supported:false});setShowSystemForm(false);setNotice("تم تسجيل النظام ضمن الشريك.");await load();}catch(e){setError(e instanceof Error?e.message:"تعذر تسجيل النظام.");}finally{setBusy(false);}}} className="btn-primary">حفظ النظام</button><button onClick={()=>setShowSystemForm(false)} className="btn-secondary">إلغاء</button></div></div>}
     <div className="space-y-3">{integrations.map(p=><article key={p.partner_id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-black">{p.brand_name||p.legal_name}</h3><p className="mt-1 text-xs text-slate-500">{p.legal_name}{p.country?" · "+p.country:""}</p><div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">{p.contact_name&&<span>{p.contact_name}</span>}{p.contact_email&&<span dir="ltr">{p.contact_email}</span>}{p.contact_phone&&<span dir="ltr">{p.contact_phone}</span>}{p.website_url&&<a className="underline" href={p.website_url} target="_blank" rel="noreferrer">الموقع</a>}</div></div><div className="flex flex-col items-end gap-2"><div className="flex flex-col items-end gap-2"><StatusPill active={p.partnership_status==="approved"} label={({prospect:"مرشح",contacted:"تم التواصل",negotiating:"تفاوض",technical_review:"مراجعة تقنية",development:"تطوير",testing:"اختبار",approved:"شريك معتمد",paused:"متوقف",rejected:"مرفوض"} as any)[p.partnership_status]||p.partnership_status}/><select aria-label="حالة الشراكة" className="field py-1.5 text-[10px]" value={p.partnership_status} disabled={busy} onChange={async e=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_update_integration_partner_status",{p_partner_id:p.partner_id,p_status:e.target.value});if(error)throw error;await load();}catch(err){setError(err instanceof Error?err.message:"تعذر تحديث حالة الشراكة.");}finally{setBusy(false);}}}><option value="prospect">مرشح</option><option value="contacted">تم التواصل</option><option value="negotiating">تفاوض</option><option value="technical_review">مراجعة تقنية</option><option value="development">تطوير</option><option value="testing">اختبار</option><option value="approved">شريك معتمد</option><option value="paused">متوقف</option><option value="rejected">مرفوض</option></select></div><select aria-label="مرحلة الشراكة" className="field w-auto py-1.5 text-[10px]" value={p.partnership_status} onChange={async e=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_update_integration_partner_status",{p_partner_id:p.partner_id,p_status:e.target.value});if(error)throw error;await load();}catch(err){setError(err instanceof Error?err.message:"تعذر تحديث مرحلة الشراكة.");}finally{setBusy(false);}}}><option value="prospect">مرشح</option><option value="contacted">تم التواصل</option><option value="negotiating">تفاوض</option><option value="technical_review">مراجعة تقنية</option><option value="development">تطوير</option><option value="testing">اختبار</option><option value="approved">شريك معتمد</option><option value="paused">متوقف</option><option value="rejected">مرفوض</option></select></div></div>{p.notes&&<p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">{p.notes}</p>}<div className="mt-4 border-t border-slate-100 pt-3"><div className="mb-2 flex items-center justify-between"><b className="text-sm">الأنظمة التابعة ({p.systems?.length||0})</b><span className="text-[10px] text-slate-400">توثيق وواجهات وقدرات API</span></div>{p.systems?.length?<div className="space-y-2">{p.systems.map((s:any)=><div key={s.system_id} className="rounded-xl bg-slate-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{s.system_name}</b><div className="flex items-center gap-2"><div className="flex items-center gap-2"><StatusPill active={s.integration_status==="approved"} label={s.integration_status}/><select aria-label={"حالة "+s.system_name} className="field w-auto py-1 text-[10px]" value={s.integration_status} disabled={busy} onChange={async e=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_update_integration_system_status",{p_system_id:s.system_id,p_status:e.target.value,p_api_received:s.api_received});if(error)throw error;await load();}catch(err){setError(err instanceof Error?err.message:"تعذر تحديث حالة النظام.");}finally{setBusy(false);}}}><option value="discovery">استكشاف</option><option value="waiting_partner">بانتظار الشريك</option><option value="technical_review">مراجعة تقنية</option><option value="development">تطوير</option><option value="testing">اختبار</option><option value="approved">معتمد</option><option value="paused">متوقف</option></select></div><select aria-label={"مرحلة اعتماد "+s.system_name} className="field w-auto py-1 text-[10px]" value={s.integration_status} onChange={async e=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_update_integration_system_status",{p_system_id:s.system_id,p_status:e.target.value});if(error)throw error;await load();}catch(err){setError(err instanceof Error?err.message:"تعذر تحديث حالة النظام.");}finally{setBusy(false);}}}><option value="discovery">استكشاف</option><option value="waiting_partner">بانتظار الشريك</option><option value="technical_review">مراجعة تقنية</option><option value="development">تطوير</option><option value="testing">اختبار</option><option value="approved">معتمد</option><option value="paused">متوقف</option></select></div></div><div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500">{s.api_base_url&&<span dir="ltr">{s.api_base_url}</span>}{s.api_version&&<span>API {s.api_version}</span>}<span>{s.auth_type}</span><span>{s.sandbox_available?"Sandbox متاح":"لا توجد Sandbox"}</span><span>{s.webhook_supported?"Webhooks متاحة":"بدون Webhooks"}</span></div><div className="mt-2 flex flex-wrap gap-1">{(s.capabilities||[]).map((x:string)=><span key={x} className="rounded-lg bg-white px-2 py-1 text-[10px] text-slate-600">{x}</span>)}</div>{s.documentation_url&&<a href={s.documentation_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-700 underline"><FileText size={13}/>توثيق API</a>}</div>)}</div>:<p className="text-xs text-slate-400">لم تُسجل أنظمة لهذه الشركة بعد.</p>}</div>
     <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-3"><div className="mb-2 text-xs font-bold">إضافة بند تبادل جديد</div><div className="grid gap-2 sm:grid-cols-2"><select className="field py-2 text-xs" value={exchangeDraft.partner_id===p.partner_id?exchangeDraft.direction:"requested_from_partner"} onChange={e=>setExchangeDraft(v=>({...v,partner_id:p.partner_id,direction:e.target.value}))}><option value="requested_from_partner">مطلوب من الشريك</option><option value="provided_by_sello">سنقدمه من Sello</option></select><input className="field py-2 text-xs" placeholder="عنوان البند" value={exchangeDraft.partner_id===p.partner_id?exchangeDraft.title:""} onChange={e=>setExchangeDraft(v=>({...v,partner_id:p.partner_id,title:e.target.value}))}/><input className="field py-2 text-xs sm:col-span-2" placeholder="وصف أو تفاصيل إضافية" value={exchangeDraft.partner_id===p.partner_id?exchangeDraft.description:""} onChange={e=>setExchangeDraft(v=>({...v,partner_id:p.partner_id,description:e.target.value}))}/></div><button disabled={busy||exchangeDraft.partner_id!==p.partner_id||!exchangeDraft.title.trim()} onClick={async()=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_add_partner_exchange_item",{p_partner_id:p.partner_id,p_direction:exchangeDraft.direction,p_title:exchangeDraft.title,p_description:exchangeDraft.description,p_system_id:null,p_reference_url:null,p_is_sensitive:false});if(error)throw error;setExchangeDraft({partner_id:"",direction:"requested_from_partner",title:"",description:""});setNotice("تمت إضافة بند التبادل.");await load();}catch(err){setError(err instanceof Error?err.message:"تعذرت إضافة البند.");}finally{setBusy(false);}}} className="btn-secondary mt-2">إضافة إلى قائمة المتابعة</button></div>
     <div className="mt-4 grid gap-3 lg:grid-cols-2">
      {(["requested_from_partner","provided_by_sello"] as const).map(direction=>{const items=(p.exchange_items||[]).filter((x:any)=>x.direction===direction);const done=items.filter((x:any)=>["received","provided","verified","not_applicable"].includes(x.status)).length;return <div key={direction} className="rounded-xl border border-slate-200 p-3"><div className="mb-2 flex items-center justify-between gap-2"><b className="text-xs">{direction==="requested_from_partner"?"مطلوب من الشركة المطوّرة":"سنقدمه من Sello"}</b><span className="text-[10px] text-slate-500">{done}/{items.length} مكتمل</span></div><div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{width:items.length?(done/items.length*100)+"%":"0%"}}/></div><div className="space-y-2">{items.map((item:any)=><div key={item.id} className="rounded-lg bg-slate-50 p-2.5"><div className="text-xs font-bold">{item.title}</div>{item.description&&<p className="mt-1 text-[10px] leading-5 text-slate-500">{item.description}</p>}<div className="mt-2 flex items-center gap-2"><select aria-label={"حالة "+item.title} className="field min-w-0 flex-1 py-1.5 text-[10px]" value={item.status} onChange={async e=>{setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_update_partner_exchange_item",{p_item_id:item.id,p_status:e.target.value});if(error)throw error;await load();}catch(err){setError(err instanceof Error?err.message:"تعذر تحديث حالة البند.");}finally{setBusy(false);}}}><option value="pending">لم يبدأ</option><option value="requested">تم الطلب</option><option value="received">تم الاستلام</option><option value="provided">تم التسليم</option><option value="verified">تم التحقق</option><option value="blocked">متوقف</option><option value="not_applicable">غير مطلوب</option></select>{item.reference_url&&<a href={item.reference_url} target="_blank" rel="noreferrer" className="text-[10px] text-emerald-700 underline">فتح المرجع</a>}</div></div>)}{!items.length&&<p className="text-[10px] text-slate-400">لا توجد بنود في هذه القائمة.</p>}</div></div>})}
     </div>
    </article>)}{!integrations.length&&<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ابدأ بإضافة أول شركة مطوّرة لنظام محاسبي أو ERP.</div>}</div>
     <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-xs leading-6 text-amber-900"><b>حدود البيانات:</b> هذا المركز يسجل الشركاء الخارجيين ومعلومات API التشغيلية والتوثيق فقط. لا يعرض عملاء Sello أو مبيعاتهم أو أرباحهم أو بياناتهم المحاسبية أو مفاتيحهم السرية.</div>
    </section>}
    

    {section==="whatsapp"&&<div className="space-y-4">
     <section className="rounded-3xl bg-gradient-to-l from-emerald-950 to-emerald-800 p-5 text-white"><div className="flex items-center gap-3"><MessageCircle size={25}/><div><h2 className="text-xl font-black">إدارة WhatsApp</h2><p className="mt-1 text-xs text-emerald-100">إدارة الرقم المركزي للمنصة وربط أرقام المتاجر بصورة مستقلة.</p></div></div><div className="mt-4 flex gap-5 text-sm"><span>{whatsappChannels.length} قناة متجر</span><span>{whatsappChannels.filter(c=>c.is_active).length} متصلة</span></div></section>
     <section className="rounded-3xl border border-emerald-100 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-black text-slate-900">رقم WhatsApp المركزي — Sello</h2><p className="mt-1 text-xs leading-5 text-slate-500">إعداد مستقل للرقم العام. تُحفظ بيانات الوصول في المخطط الخاص ولا تظهر بعد الحفظ.</p></div><StatusPill active={!!centralWhatsAppStatus?.configured} label={centralWhatsAppStatus?.configured?"تم حفظ الإعداد":"غير مهيأ"}/></div>
      {centralWhatsAppStatus?.configured&&<div className="rounded-2xl bg-emerald-50 p-3 text-xs leading-6 text-emerald-950"><div>Phone Number ID: <b dir="ltr">{centralWhatsAppStatus.phone_number_id}</b></div><div>WABA ID: <b dir="ltr">{centralWhatsAppStatus.waba_id}</b></div>{centralWhatsAppStatus.display_phone_number&&<div>الرقم: <b dir="ltr">{centralWhatsAppStatus.display_phone_number}</b></div>}{centralWhatsAppStatus.verified_name&&<div>الاسم المعتمد: <b>{centralWhatsAppStatus.verified_name}</b></div>}</div>}
      <div className="grid gap-3 sm:grid-cols-2">
       <div><label className="text-xs font-bold text-slate-600">Phone Number ID</label><input dir="ltr" inputMode="numeric" className="field mt-2" value={centralWhatsAppForm.phone_number_id} onChange={e=>setCentralWhatsAppForm(v=>({...v,phone_number_id:e.target.value}))} placeholder="معرّف رقم الهاتف من Meta"/></div>
       <div><label className="text-xs font-bold text-slate-600">WhatsApp Business Account ID (WABA)</label><input dir="ltr" inputMode="numeric" className="field mt-2" value={centralWhatsAppForm.waba_id} onChange={e=>setCentralWhatsAppForm(v=>({...v,waba_id:e.target.value}))} placeholder="معرّف حساب WhatsApp Business"/></div>
       <div><label className="text-xs font-bold text-slate-600">Meta Access Token</label><input type="password" autoComplete="new-password" dir="ltr" className="field mt-2" value={centralWhatsAppForm.access_token} onChange={e=>setCentralWhatsAppForm(v=>({...v,access_token:e.target.value}))} placeholder="أدخل الرمز الدائم أو الصالح من Meta"/></div>
       <div><label className="text-xs font-bold text-slate-600">Webhook Verify Token</label><input type="password" autoComplete="new-password" dir="ltr" className="field mt-2" value={centralWhatsAppForm.verify_token} onChange={e=>setCentralWhatsAppForm(v=>({...v,verify_token:e.target.value}))} placeholder="نفس القيمة التي ستدخلها في إعداد Webhook لدى Meta"/></div>
      </div>
      <div className="flex flex-wrap gap-2"><button onClick={()=>void saveCentralWhatsApp()} disabled={busy||!centralWhatsAppForm.phone_number_id.trim()||!centralWhatsAppForm.waba_id.trim()||centralWhatsAppForm.access_token.trim().length<30||centralWhatsAppForm.verify_token.trim().length<8} className="btn-primary"><ShieldCheck size={15}/>التحقق وحفظ الرقم المركزي</button><button onClick={()=>void load()} disabled={busy} className="btn-secondary"><RefreshCw size={15}/>تحديث الحالة</button></div>
      <p className="text-[10px] leading-5 text-slate-400">يتحقق Sello من Phone Number ID مباشرة عبر Graph API قبل الحفظ. سر توقيع التطبيق META_APP_SECRET يبقى إعداداً منفصلاً ولا يُستبدل هنا.</p>
     </section>
     <section className="space-y-3"><div><h3 className="font-black text-slate-900">أرقام واتساب الخاصة بالمتاجر</h3><p className="mt-1 text-xs text-slate-500">كل متجر يحتفظ ببيانات Meta ورقمه وتوكنه المستقل.</p></div>{whatsappChannels.length?whatsappChannels.map(c=>channelCard(c,"whatsapp")):<div className="empty rounded-3xl border border-dashed border-slate-300 bg-white">لا توجد قنوات WhatsApp مسجلة للمتاجر حتى الآن.</div>}</section>
    </div>}

    {section==="email"&&<div className="space-y-4"><section className="rounded-3xl bg-gradient-to-l from-violet-950 to-violet-800 p-5 text-white"><div className="flex items-center gap-3"><Mail size={25}/><div><h2 className="text-xl font-black">إدارة البريد الإلكتروني</h2><p className="mt-1 text-xs text-violet-100">اعتماد عنوان المرسل وربط Resend لكل شركة مع حفظ الأسرار في الخادم.</p></div></div><div className="mt-4 flex gap-5 text-sm"><span>{emailChannels.length} قناة</span><span>{emailChannels.filter(c=>c.is_active).length} متصلة</span></div></section>{emailChannels.length?emailChannels.map(c=>channelCard(c,"email")):<div className="empty rounded-3xl border border-dashed border-slate-300 bg-white">لا توجد قنوات بريد مسجلة حتى الآن.</div>}</div>}

    {section==="telegram"&&<div className="space-y-4">
     {canIntegrations&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"><div className="flex items-start gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-sky-50 text-sky-700"><Send size={21}/></div><div className="min-w-0 flex-1"><h2 className="font-black">بوت Telegram المركزي</h2><p className="mt-1 text-xs leading-5 text-slate-500">بوت واحد لجميع الشركات، مع رابط start مستقل لكل شركة وتوجيه المحادثة إلى مساحة عملها.</p></div><StatusPill active={!!centralStatus?.configured} label={centralStatus?.configured?"البوت مهيأ":"غير مهيأ"}/></div>
      {centralStatus?.bot_username&&<div className="flex items-center justify-between gap-3 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900"><span>البوت: <b dir="ltr">@{centralStatus.bot_username}</b></span><a href={"https://t.me/"+centralStatus.bot_username} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs underline">فتح البوت <ExternalLink size={12}/></a></div>}
      <div className="grid gap-3 sm:grid-cols-2"><div><label className="text-xs font-bold text-slate-600">Bot Token من BotFather</label><input type="password" autoComplete="new-password" dir="ltr" value={centralTelegram.bot_token} onChange={e=>setCentralTelegram(v=>({...v,bot_token:e.target.value}))} className="field mt-2" placeholder="أدخل الرمز عند الإعداد أو التدوير فقط"/></div><div><label className="text-xs font-bold text-slate-600">Webhook Secret Token</label><input type="password" autoComplete="new-password" dir="ltr" value={centralTelegram.webhook_secret} onChange={e=>setCentralTelegram(v=>({...v,webhook_secret:e.target.value}))} className="field mt-2" placeholder="16 حرفاً على الأقل"/></div></div>
      <div className="flex flex-wrap gap-2"><button onClick={()=>void saveCentralTelegram()} disabled={busy||!centralTelegram.bot_token.trim()||!centralTelegram.webhook_secret.trim()} className="btn-primary"><Send size={16}/>حفظ وربط البوت المركزي</button>{centralStatus?.configured&&<button onClick={()=>void checkCentralTelegram()} disabled={busy} className="btn-secondary"><RefreshCw size={15} className={busy?"animate-spin":""}/>فحص البوت المركزي</button>}{centralStatus?.configured&&<button onClick={()=>void checkAllTelegramBots()} disabled={busy} className="btn-secondary"><Activity size={15} className={busy?"animate-pulse":""}/>فحص وإصلاح جميع البوتات</button>}</div><p className="text-[11px] leading-5 text-slate-400">لا يُعاد عرض الرمز بعد الحفظ. يتم تخزينه في مخطط خاص، وتبقى هوية المرسل هي هوية البوت المركزي.</p>
     </section>}
     {(canChannels||canIntegrations)&&<section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"><div><h2 className="font-black">روابط Telegram للشركات</h2><p className="mt-1 text-xs text-slate-500">يظهر رابط البوت الفعلي لكل شركة: البوت المركزي أو بوت الشركة الخاص.</p></div>{visibleTelegramChannels.length?visibleTelegramChannels.map(c=>{const privateBot=!!c.telegram_private_bot_username;const centralBot=centralStatus?.bot_username||c.telegram_bot_username;const centralUrl=centralBot&&c.telegram_start_key?"https://t.me/"+String(centralBot).replace(/^@/,"")+"?start="+c.telegram_start_key:(c.telegram_deep_link||"");const privateUrl=c.telegram_private_deep_link||"";return <article key={c.id} className="rounded-2xl border border-slate-100 p-3 sm:p-4"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="font-bold">{c.tenants?.name||c.display_name||"شركة"}</div><div className="mt-1 text-[11px] text-slate-400">رابط Sello المركزي {centralBot?" · @"+String(centralBot).replace(/^@/,""):""}</div><div className="mt-1 text-[11px] text-slate-400">{privateBot?"بوت الشركة الخاص · @"+c.telegram_private_bot_username:"لم يُربط بوت خاص بعد"}</div></div><StatusPill active={!!c.is_active&&c.connection_status==="connected"} label={statusLabel(c)}/></div>
      {canIntegrations&&<div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3"><label className="block text-xs font-bold text-slate-600">توكن بوت الشركة من BotFather</label><input type="password" autoComplete="new-password" dir="ltr" className="field" value={telegramTokens[c.id]||""} onChange={e=>setTelegramTokens(v=>({...v,[c.id]:e.target.value}))} placeholder={privateBot?"تحديث توكن البوت الخاص":"أدخل توكن البوت الخاص بهذه الشركة"}/><label className="block text-xs font-bold text-slate-600">رابط البوت أو اسم المستخدم (اختياري)</label><input type="text" dir="ltr" className="field" value={telegramBotLinks[c.id]||""} onChange={e=>setTelegramBotLinks(v=>({...v,[c.id]:e.target.value}))} placeholder="https://t.me/CompanyBot أو @CompanyBot"/><div className="flex flex-wrap gap-2"><button disabled={busy||!(telegramTokens[c.id]||"").trim()} onClick={()=>void savePrivateTelegram(c)} className="btn-primary"><ShieldCheck size={14}/>حفظ التوكن والتحقق منه</button>{privateBot&&<button disabled={busy} onClick={()=>void runAction("set_private_telegram_status",{tenant_id:c.tenant_id,channel_id:c.id,is_active:!c.telegram_private_is_active},c.telegram_private_is_active?"تم إيقاف بوت الشركة.":"تم تفعيل بوت الشركة.")} className="btn-secondary">{c.telegram_private_is_active?"إيقاف البوت الخاص":"تفعيل البوت الخاص"}</button>}</div><p className="text-[10px] leading-5 text-slate-400">يُحفظ التوكن في المخطط الخاص ولا يُعاد عرضه. حفظ التوكن لا يغير رابط Sello المركزي؛ فعّل البوت الخاص من زر التفعيل عند الحاجة.</p></div>}
      {centralUrl?<div className="mt-3 space-y-2"><div className="text-xs font-bold text-slate-600">رابط البوت المركزي Sello</div><div className="flex flex-col gap-2 sm:flex-row"><code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl bg-slate-950 px-3 py-3 text-[11px] text-emerald-100">{centralUrl}</code><button onClick={()=>copyLink(centralUrl)} className="btn-secondary"><Copy size={14}/>نسخ المركزي</button><a href={centralUrl} target="_blank" rel="noreferrer" className="btn-secondary"><ExternalLink size={14}/>فتح المركزي</a></div></div>:<p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">لا يوجد رابط مركزي لهذه الشركة حتى الآن.</p>}{privateUrl?<div className="mt-3 space-y-2"><div className="text-xs font-bold text-slate-600">رابط بوت الشركة الخاص</div><div className="flex flex-col gap-2 sm:flex-row"><code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl bg-slate-950 px-3 py-3 text-[11px] text-emerald-100">{privateUrl}</code><button onClick={()=>copyLink(privateUrl)} className="btn-secondary"><Copy size={14}/>نسخ الخاص</button><a href={privateUrl} target="_blank" rel="noreferrer" className="btn-secondary"><ExternalLink size={14}/>فتح الخاص</a></div></div>:null}</article>}):<div className="empty">لم تُنشأ قنوات Telegram للشركات بعد.</div>}</section>}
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
