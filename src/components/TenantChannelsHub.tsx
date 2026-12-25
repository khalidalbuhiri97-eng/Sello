import React,{useEffect,useMemo,useState} from "react";
import {WhatsAppEmbeddedSignup} from "./WhatsAppEmbeddedSignup";
import {WhatsAppHubSettings} from "./WhatsAppHubSettings";
import {MessageCircle,Send,Mail,Copy,CheckCircle2,AlertCircle,RefreshCw,ShieldCheck,Upload,ExternalLink,Image as ImageIcon} from "lucide-react";

type Platform="whatsapp"|"telegram"|"email";
const channelMeta:Record<Platform,{label:string;description:string}> = {
 whatsapp:{label:"WhatsApp",description:"استقبال رسائل العملاء عبر WhatsApp Business."},
 telegram:{label:"Telegram",description:"اختر بوت Sello المركزي أو اربط بوت شركتك الخاص."},
 email:{label:"البريد الإلكتروني",description:"استقبال رسائل العملاء والرد عليها من صندوق الوارد."}
};

export function TenantChannelsHub({supabase,tenantId,initialPlatform="telegram"}:{supabase:any;tenantId:string;initialPlatform?:Platform}){
 const [channels,setChannels]=useState<any[]>([]);
 const [platform,setPlatform]=useState<Platform>(initialPlatform);
 const [displayName,setDisplayName]=useState("");
 const [avatarUrl,setAvatarUrl]=useState("");
 const [logoFile,setLogoFile]=useState<File|null>(null);
 const [welcome,setWelcome]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [hubReady,setHubReady]=useState(false);
 const [telegramToken,setTelegramToken]=useState("");
 const [telegramBotLink,setTelegramBotLink]=useState("");
 const [canManageTelegram,setCanManageTelegram]=useState(false);
 const [telegramSyncBusy,setTelegramSyncBusy]=useState(false);
 const [emailAddress,setEmailAddress]=useState("");
 const [emailApiKey,setEmailApiKey]=useState("");
 const [emailBusy,setEmailBusy]=useState(false);
 const [emailWebhookUrl,setEmailWebhookUrl]=useState("");
 const invokeErrorMessage=async(error:any,fallback:string)=>{
  const response=error?.context;
  if(response&&typeof response.clone==="function"){
   try{const payload=await response.clone().json();if(payload?.error)return String(payload.error);if(payload?.message)return String(payload.message);}catch{}
  }
  return error instanceof Error&&error.message?error.message:fallback;
 };

 const load=async()=>{
  setLoading(true);
  const [{data,error},{data:userData}]=await Promise.all([
   supabase.from("tenant_channels")
    .select("id,tenant_id,platform,display_name,avatar_url,telegram_start_key,telegram_deep_link,telegram_bot_username,telegram_private_bot_username,telegram_private_deep_link,telegram_private_is_active,telegram_private_status,telegram_private_checked_at,telegram_private_last_error,telegram_private_pending_updates,telegram_welcome_message,connection_status,is_active,email_address,display_phone,connection_mode,created_at")
    .eq("tenant_id",tenantId).order("created_at",{ascending:true}),
   supabase.auth.getUser()
  ]);
  if(error)setError(error.message);else setChannels(data||[]);
  const userId=userData?.user?.id;
  let canManage=false;
  if(userId){
   const {data:member,error:memberError}=await supabase.from("tenant_members")
    .select("role").eq("tenant_id",tenantId).eq("user_id",userId).maybeSingle();
   canManage=!memberError&&["owner","admin","manager"].includes(String(member?.role||""));
   setCanManageTelegram(canManage);
  }else setCanManageTelegram(false);
  if(canManage&&(data||[]).some((channel:any)=>channel.platform==="telegram")){
   const {data:links,error:linksError}=await supabase.functions.invoke("tenant-channel-config",{body:{action:"telegram_links",tenant_id:tenantId}});
   if(!linksError&&links?.ok){
    setChannels((previous:any[])=>previous.map(channel=>channel.platform==="telegram"?{
     ...channel,
     telegram_deep_link:links.central_deep_link||channel.telegram_deep_link,
     telegram_private_deep_link:links.private_deep_link||channel.telegram_private_deep_link,
     telegram_private_bot_username:links.private_bot_username||channel.telegram_private_bot_username,
     telegram_private_is_active:links.private_is_active??channel.telegram_private_is_active
    }:channel));
   }
  }
  setLoading(false);
 };
 useEffect(()=>{void load();},[tenantId]);
 const current=useMemo(()=>channels.find(c=>c.platform===platform)||null,[channels,platform]);
 useEffect(()=>{
  setDisplayName(current?.display_name||"");
  setAvatarUrl(current?.avatar_url||"");
  setWelcome(current?.telegram_welcome_message||"");
 },[current?.id,current?.display_name,current?.avatar_url,current?.telegram_welcome_message,platform]);
 const privateTelegramUrl=String(current?.telegram_private_deep_link||"");
 const telegramUrl=String(current?.telegram_deep_link||
  (current?.telegram_bot_username&&current?.telegram_start_key
   ?"https://t.me/"+String(current.telegram_bot_username).replace(/^@/,"")+"?start="+current.telegram_start_key:""));
 const saveTelegram=async(e:React.FormEvent)=>{
  e.preventDefault();const connectingPrivateBot=!!telegramToken.trim();setBusy(true);setError("");setNotice("");
  try{
   if(!canManageTelegram)throw new Error("إدارة قنوات الشركة متاحة لمالك الشركة أو المدير أو المدير المفوض فقط.");
   let finalAvatarUrl=avatarUrl.trim()||null;
   if(logoFile){
    const extension=logoFile.type==="image/png"?"png":logoFile.type==="image/webp"?"webp":"jpg";
    const objectPath=tenantId+"/"+crypto.randomUUID()+"."+extension;
    const {error:uploadError}=await supabase.storage.from("tenant-logos").upload(objectPath,logoFile,{contentType:logoFile.type,cacheControl:"3600",upsert:false});
    if(uploadError)throw uploadError;
    const {data:publicData}=supabase.storage.from("tenant-logos").getPublicUrl(objectPath);
    finalAvatarUrl=publicData.publicUrl;
   }
   const {error:centralError}=await supabase.rpc("upsert_tenant_telegram_channel",{
    p_tenant_id:tenantId,p_display_name:displayName.trim()||"Telegram",
    p_welcome_message:welcome.trim()||null,p_avatar_url:finalAvatarUrl
   });
   if(centralError)throw centralError;
   if(telegramToken.trim()){
    const {data,error}=await supabase.functions.invoke("tenant-channel-config",{body:{action:"telegram_private",tenant_id:tenantId,bot_token:telegramToken.trim(),bot_url:telegramBotLink.trim(),display_name:displayName.trim()||"Telegram"}});
    if(error)throw error;
    if(data?.error)throw new Error(data.error);
    setTelegramToken("");setTelegramBotLink("");
   }else if(telegramBotLink.trim()){
    throw new Error("أدخل توكن BotFather عند إضافة رابط البوت الخاص.");
   }
   setAvatarUrl(finalAvatarUrl||"");setLogoFile(null);
   await load();
   setNotice(connectingPrivateBot?"تم حفظ إعدادات الشركة وربط بوتها الخاص والتحقق من Webhook.":"تم حفظ شعار الشركة وهوية القناة ورسالة الترحيب.");
  }catch(e){setError(await invokeErrorMessage(e,"تعذر حفظ إعدادات Telegram."));}
  finally{setBusy(false);}
 };
 const syncTelegram=async()=>{
  if(!canManageTelegram||!current?.telegram_private_is_active)return;
  setTelegramSyncBusy(true);setError("");setNotice("");
  try{
   const {data,error}=await supabase.functions.invoke("tenant-channel-config",{body:{action:"telegram_sync",tenant_id:tenantId}});
   if(error)throw error;
   if(data?.error)throw new Error(data.error);
   await load();
   const details=[data?.message,data?.pending_update_count?("رسائل معلقة: "+data.pending_update_count):"",data?.last_error_message?("آخر خطأ من Telegram: "+data.last_error_message):""].filter(Boolean).join(" · ");
   setNotice(details||"تم فحص اتصال البوت بنجاح.");
  }catch(e){setError(await invokeErrorMessage(e,"تعذرت مزامنة البوت الخاص."));}
  finally{setTelegramSyncBusy(false);}
 };
 const copyLink=async()=>{
  if(!telegramUrl)return;
  try{await navigator.clipboard.writeText(telegramUrl);setNotice("تم نسخ رابط الشركة.");}
  catch{setError("تعذر النسخ تلقائياً. حدد الرابط وانسخه يدوياً.");}
 };
 const tabs:[Platform,any][]=[
  ["telegram",Send],["whatsapp",MessageCircle],["email",Mail]
 ];
 const status=(c:any,channel?:Platform)=>{
  if(channel==="whatsapp"&&hubReady)return {label:"متصلة",className:"bg-emerald-50 text-emerald-700"};
  if(!c)return {label:"لم يتم الإعداد",className:"bg-slate-100 text-slate-600"};
  if(c.is_active&&c.connection_status==="connected")return {label:"متصلة",className:"bg-emerald-50 text-emerald-700"};
  if(c.connection_status==="error")return {label:"تحتاج مراجعة",className:"bg-rose-50 text-rose-700"};
  return {label:"بانتظار التفعيل",className:"bg-amber-50 text-amber-700"};
 };
 return <div className="space-y-5" dir="rtl">
  <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3">
    <div><p className="text-xs font-bold text-emerald-700">إدارة قنوات التواصل</p><h2 className="mt-1 text-xl font-black text-slate-900">إدارة بوتات واتساب وقنوات متجرك</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">تحكم في رقم Sello المركزي الذي يخدم متجرك، أو اربط رقم WhatsApp Business مستقلاً باسم متجرك. تبقى بيانات كل متجر ومحادثاته معزولة.</p></div>
    <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600"><RefreshCw size={15} className={loading?"animate-spin":""}/>تحديث</button>
   </div>
   <div className="mt-5 grid grid-cols-3 gap-2">
    {tabs.map(([id,Icon])=>{const st=status(channels.find(c=>c.platform===id),id);return <button type="button" key={id} onClick={()=>setPlatform(id)} className={"min-w-0 rounded-xl border p-3 text-right transition "+(platform===id?"border-emerald-300 bg-emerald-50/70":"border-slate-200 bg-white hover:bg-slate-50")}><div className="flex items-center justify-between gap-2"><Icon size={18} className={platform===id?"text-emerald-700":"text-slate-400"}/><span className={"h-2 w-2 rounded-full "+(st.label==="متصلة"?"bg-emerald-500":st.label==="تحتاج مراجعة"?"bg-rose-500":"bg-slate-300")}/></div><div className="mt-3 truncate text-sm font-bold text-slate-800">{channelMeta[id].label}</div><div className="mt-1 text-[10px] text-slate-500">{st.label}</div></button>})}
   </div>
  </header>

  {platform==="telegram"&&<section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
   <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_330px]">
    <form onSubmit={saveTelegram} className="space-y-4">
     <div className="flex items-center gap-3 border-b border-slate-100 pb-4"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-700"><Send size={18}/></span><div><h3 className="font-black">هوية قناة Telegram</h3><p className="mt-1 text-xs text-slate-500">خصص الاسم والشعار ورسالة الترحيب التي تمثل شركتك داخل المحادثة</p></div></div>
     <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
      <div className="rounded-lg border border-sky-100 bg-white p-3"><div className="text-sm font-bold text-slate-800">البوت المركزي من Sello</div><p className="mt-1 text-xs leading-5 text-slate-500">رابط مستقل يفتح @CoS00bot مباشرة ويستخدم توكن Sello المركزي.</p></div>
      {canManageTelegram&&<><label className="block text-sm font-semibold text-slate-700">توكن بوت شركتك من BotFather<input type="password" autoComplete="new-password" dir="ltr" className="field mt-1" value={telegramToken} onChange={e=>setTelegramToken(e.target.value)} placeholder="123456:ABC..."/><span className="mt-1 block text-xs font-normal text-slate-500">توكن منفصل وآمن؛ لا يؤثر في البوت المركزي.</span></label><label className="block text-sm font-semibold text-slate-700">رابط بوت شركتك الخاص<input type="text" dir="ltr" className="field mt-1" value={telegramBotLink} onChange={e=>setTelegramBotLink(e.target.value)} placeholder="https://t.me/YourCompanyBot أو @YourCompanyBot"/><span className="mt-1 block text-xs font-normal text-slate-500">يجب أن يطابق اسم البوت الذي يرجعه Telegram لهذا التوكن.</span></label></>}
      {!canManageTelegram&&<p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">يمكنك مشاهدة إعدادات القناة ورابطها، لكن إضافة التوكن أو تعديل الربط متاح لمالك الشركة والمدير والمدير المفوض فقط.</p>}
     </div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">اسم الشركة الظاهر للعميل</label><input className="field" maxLength={100} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="مثال: خدمة عملاء شركة النور"/></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">شعار الشركة</label><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 transition hover:border-sky-400 hover:bg-sky-50"><span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-sky-700">{logoFile?<ImageIcon size={20}/>:avatarUrl?<img src={avatarUrl} alt="الشعار الحالي" className="h-full w-full object-cover"/>:<Upload size={20}/>}</span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{logoFile?logoFile.name:avatarUrl?"تغيير شعار الشركة":"اضغط لرفع شعار الشركة"}</span><span className="mt-1 block text-xs text-slate-500">PNG أو JPG أو WebP — بحد أقصى 2 ميجابايت</span></span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0]||null;if(file&&(file.size>2*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type))){setError("اختر صورة PNG أو JPG أو WebP بحجم لا يتجاوز 2 ميجابايت.");e.currentTarget.value="";return;}setError("");setLogoFile(file);}}/></label></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">رسالة الترحيب</label><textarea className="field min-h-28" maxLength={1200} value={welcome} onChange={e=>setWelcome(e.target.value)} placeholder="مرحباً بك، يسعدنا خدمتك. كيف يمكننا مساعدتك؟"/></div>
     <button disabled={busy||!canManageTelegram} className="btn-primary w-full sm:w-auto">{busy?"جارٍ الحفظ…":!canManageTelegram?"صلاحية المدير مطلوبة":"حفظ هوية القناة"}</button>
    </form>
    <aside className="space-y-4 rounded-2xl bg-slate-50 p-4">
     <div className="flex items-center justify-between gap-3"><h4 className="font-bold text-slate-800">حالة الاتصال</h4><span className={"rounded-full px-3 py-1 text-xs font-bold "+status(current,platform).className}>{status(current,platform).label}</span></div>
     <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"><div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-sky-50 text-sky-700">{avatarUrl?<img src={avatarUrl} alt="شعار الشركة" className="h-full w-full object-cover"/>:<Send size={19}/>}</div><div className="min-w-0"><div className="truncate text-sm font-bold">{displayName||"اسم شركتك"}</div><div className="mt-1 text-xs text-slate-400">@{String(current?.telegram_bot_username||"Sello bot").replace(/^@/,"")}</div></div></div>
     <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-sm font-bold">رابط البوت المركزي Sello</div>{telegramUrl?<><p className="mt-1 text-xs leading-5 text-slate-500">شارك الرابط مع العملاء لفتح البوت وتوجيه المحادثة إلى صندوق شركتك</p><code dir="ltr" className="mt-3 block break-all rounded-lg bg-slate-50 p-3 text-[11px] text-slate-700">{telegramUrl}</code><button type="button" onClick={()=>void copyLink()} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700"><Copy size={15}/>نسخ رابط الشركة</button><a href={telegramUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 py-2.5 text-sm font-semibold text-white"><ExternalLink size={15}/>فتح البوت المركزي</a></>:<p className="mt-2 text-xs leading-5 text-amber-700">سيظهر الرابط بعد تفعيل البوت المركزي وربط القناة من مدير المنصة</p>}</div>
     <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-sm font-bold">رابط بوت الشركة الخاص</div>{privateTelegramUrl?<><p className="mt-1 text-xs leading-5 text-slate-500">يفتح بوت شركتك مباشرة باستخدام توكن BotFather الخاص بها.</p><code dir="ltr" className="mt-3 block break-all rounded-lg bg-slate-50 p-3 text-[11px] text-slate-700">{privateTelegramUrl}</code><button type="button" onClick={()=>void navigator.clipboard.writeText(privateTelegramUrl)} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700"><Copy size={15}/>نسخ رابط البوت الخاص</button><a href={privateTelegramUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white"><ExternalLink size={15}/>فتح بوت الشركة الخاص</a></>:<p className="mt-2 text-xs leading-5 text-amber-700">أدخل توكن بوت BotFather ورابطه ثم احفظ لإظهار الرابط الخاص.</p>}</div>
     {current?.telegram_private_is_active&&<div className="rounded-xl border border-slate-200 bg-white p-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-bold">حالة بوت الشركة الخاص</span><span className={"rounded-full px-2.5 py-1 text-xs font-bold "+(current.telegram_private_status==="connected"?"bg-emerald-50 text-emerald-700":current.telegram_private_status==="error"?"bg-rose-50 text-rose-700":"bg-amber-50 text-amber-700")}>{current.telegram_private_status==="connected"?"متصل":current.telegram_private_status==="error"?"يحتاج إصلاح":"قيد التحقق"}</span></div>{current.telegram_private_checked_at&&<p className="mt-2 text-xs text-slate-500">آخر فحص: {new Date(current.telegram_private_checked_at).toLocaleString("ar")}</p>}{current.telegram_private_pending_updates>0&&<p className="mt-1 text-xs text-amber-700">رسائل بانتظار المعالجة: {current.telegram_private_pending_updates}</p>}{current.telegram_private_last_error&&<p className="mt-2 text-xs leading-5 text-rose-700">{current.telegram_private_last_error}</p>}</div>}
     {current?.telegram_private_is_active&&canManageTelegram&&<button type="button" onClick={()=>void syncTelegram()} disabled={telegramSyncBusy||busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-semibold text-sky-800 disabled:opacity-50"><RefreshCw size={15} className={telegramSyncBusy?"animate-spin":""}/>{telegramSyncBusy?"جارٍ فحص الاتصال…":"فحص حالة البوت وإصلاح Webhook"}</button>}
     <p className="text-xs leading-5 text-slate-500">{current?.telegram_private_is_active?"البوتان يعملان بشكل مستقل: المركزي عبر Sello والخاص عبر توكن شركتك.":"البوت المركزي يعمل عبر Sello؛ يمكنك إضافة بوتك الخاص دون التأثير عليه."}</p>
    </aside>
   </div>
  </section>}

  {platform!=="telegram"&&<section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <div className="flex items-center gap-3"><span className={"grid h-10 w-10 place-items-center rounded-xl "+(platform==="whatsapp"?"bg-emerald-50 text-emerald-700":"bg-violet-50 text-violet-700")}>{platform==="whatsapp"?<MessageCircle size={20}/>:<Mail size={20}/>}</span><div><h3 className="font-black">{channelMeta[platform].label}</h3><p className="mt-1 text-xs text-slate-500">{channelMeta[platform].description}</p></div></div>
   <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-700">حالة القناة</span><span className={"rounded-full px-3 py-1 text-xs font-bold "+status(current).className}>{status(current).label}</span></div><p className="mt-3 text-sm leading-6 text-slate-500">{current?(platform==="whatsapp"?(current.display_phone||"تم إنشاء سجل القناة. يحتاج إعداد اتصال Meta واعتماده من مدير المنصة."):(current.email_address||"تم إنشاء سجل البريد. يحتاج اعتماد عنوان المرسل وإعداد مزود البريد من مدير المنصة.")):"لم يتم إنشاء قناة لهذه الشركة بعد. يتولى مدير المنصة إعداد بيانات الربط والتحقق من المزود."}</p></div>
   {platform==="email"?<div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
    <div><h4 className="font-black text-slate-900">إعداد بريد خاص بالشركة</h4><p className="mt-1 text-sm leading-6 text-slate-600">اربط حساب Brevo الخاص بشركتك. سيتحقق Sello من المفتاح ويستخدمه لإرسال الردود من بريدك.</p></div>
    <label className="block text-sm font-semibold">عنوان البريد المرسل<input type="email" dir="ltr" className="field mt-1" value={emailAddress||current?.email_address||""} onChange={e=>setEmailAddress(e.target.value)} placeholder="support@company.com"/></label>
    <label className="block text-sm font-semibold">مفتاح Brevo API<input type="password" dir="ltr" autoComplete="new-password" className="field mt-1" value={emailApiKey} onChange={e=>setEmailApiKey(e.target.value)} placeholder="xkeysib-..."/><span className="mt-1 block text-xs font-normal text-slate-500">يُحفظ في مخزن الأسرار الخاص. لا تضع كلمة مرور بريدك هنا.</span></label>
    <button type="button" disabled={emailBusy||!emailAddress.trim()||!emailApiKey.trim()} onClick={async()=>{setEmailBusy(true);setError("");setNotice("");try{const {data,error}=await supabase.functions.invoke("tenant-channel-config",{body:{action:"email",tenant_id:tenantId,email_address:emailAddress.trim(),api_key:emailApiKey.trim()}});if(error)throw error;if(data?.error)throw new Error(data.error);setEmailApiKey("");setEmailWebhookUrl(String(data.inbound_webhook_url||""));setNotice("تم ربط البريد. أكمل إعداد استقبال الرسائل في Brevo.");await load();}catch(e){setError(e instanceof Error?e.message:"تعذر ربط البريد.");}finally{setEmailBusy(false);}}} className="btn-primary w-full">{emailBusy?"جارٍ التحقق والربط…":"التحقق وربط البريد الخاص"}</button>
    {emailWebhookUrl&&<div className="rounded-xl border border-violet-200 bg-white p-3"><b className="text-sm">رابط استقبال البريد — أضفه في Brevo</b><code dir="ltr" className="mt-2 block break-all text-xs text-slate-600">{emailWebhookUrl}</code><button type="button" className="btn-secondary mt-2" onClick={()=>{void navigator.clipboard.writeText(emailWebhookUrl);setNotice("تم نسخ رابط استقبال البريد.");}}>نسخ الرابط</button></div>}
    <p className="text-xs leading-5 text-slate-500">يدعم هذا المسار Brevo حالياً. يجب أيضاً ضبط Inbound webhook لدى Brevo باستخدام الرابط أعلاه بعد الربط.</p>
   </div>:null}
  {platform==="whatsapp"?<><section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white"><div className="flex items-center gap-3 border-b border-emerald-100 bg-emerald-50/70 p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><MessageCircle size={20}/></span><div><h4 className="font-black text-slate-900">البوت المركزي — رقم Sello</h4><p className="mt-1 text-xs leading-5 text-slate-600">رقم واحد يستقبل رسائل العملاء، ويوجه كل محادثة إلى مساحة المتجر الصحيحة باستخدام رابط المتجر.</p></div></div><div className="p-3 sm:p-4"><WhatsAppHubSettings supabase={supabase} tenantId={tenantId} onConfiguredChange={setHubReady}/></div></section><section className="mt-5 overflow-hidden rounded-2xl border border-sky-200 bg-white"><div className="flex items-center gap-3 border-b border-sky-100 bg-sky-50/70 p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800"><ShieldCheck size={20}/></span><div><h4 className="font-black text-slate-900">بوت واتساب الخاص بمتجري</h4><p className="mt-1 text-xs leading-5 text-slate-600">اربط رقم WhatsApp Business مملوكاً لمتجرك عبر Meta. سيعمل بصورة مستقلة عن رقم Sello المركزي.</p></div></div><div className="p-4 sm:p-5"><WhatsAppEmbeddedSignup supabase={supabase} tenantId={tenantId} onConnected={()=>{void load();setNotice("تم ربط حساب WhatsApp Business والتحقق من الرقم عبر Meta.");}}/></div></section><div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-900"><ShieldCheck size={18} className="mt-0.5 shrink-0"/><p>تُدار مفاتيح Meta السرية من خادم Sello ولا تظهر في واجهة المتجر. هوية المرسل في البوابة الموحدة هي رقم Sello المركزي، بينما يحتفظ الرقم المستقل بهوية WhatsApp Business الخاصة بالشركة.</p></div></>:<div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-900"><ShieldCheck size={18} className="mt-0.5 shrink-0"/><p>لحماية حساب شركتك، لا نطلب منك إدخال مفاتيح API أو بيانات سرية في إعدادات مساحة العمل. تتم إدارة بيانات الربط السرية من خادم Sello.</p></div>}
  </section>}

  {notice&&<div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={17}/>{notice}</div>}
  {error&&<div className="flex items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={17}/>{error}</div>}
 </div>;
}
export default TenantChannelsHub;
