import React,{useEffect,useMemo,useState} from "react";
import {WhatsAppEmbeddedSignup} from "./WhatsAppEmbeddedSignup";
import {MessageCircle,Send,Mail,Copy,CheckCircle2,AlertCircle,RefreshCw,ShieldCheck,Upload,Image as ImageIcon} from "lucide-react";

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
 const [avatarUrl,setAvatarUrl]=useState("");
 const [logoFile,setLogoFile]=useState<File|null>(null);
 const [welcome,setWelcome]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [whatsappProvider,setWhatsappProvider]=useState<"meta"|"gupshup">("gupshup");
 const [gupshupAppName,setGupshupAppName]=useState("");
 const [sourcePhone,setSourcePhone]=useState("");
 const [gupshupApiKey,setGupshupApiKey]=useState("");
 const [gupshupCatToken,setGupshupCatToken]=useState("");
 const [gupshupAppId,setGupshupAppId]=useState("");
 const [webhookSecret,setWebhookSecret]=useState("");
 const [webhookUrl,setWebhookUrl]=useState("");
 const [templates,setTemplates]=useState<any[]>([]);
 const [templateName,setTemplateName]=useState("");
 const [providerTemplateId,setProviderTemplateId]=useState("");
 const [templateLanguage,setTemplateLanguage]=useState("ar");
 const [templateCategory,setTemplateCategory]=useState("utility");
 const [templateStatus,setTemplateStatus]=useState("pending");

 const load=async()=>{
  setLoading(true);
  const {data,error}=await supabase.from("tenant_channels")
   .select("id,tenant_id,platform,display_name,avatar_url,telegram_start_key,telegram_deep_link,telegram_bot_username,telegram_welcome_message,connection_status,is_active,email_address,display_phone,whatsapp_provider,app_name,source_phone,gupshup_app_id,created_at")
   .eq("tenant_id",tenantId).order("created_at",{ascending:true});
  if(error)setError(error.message);else{
   setChannels(data||[]);
   const wa=(data||[]).find((c:any)=>c.platform==="whatsapp");
   if(wa&&wa.whatsapp_provider==="gupshup"){
    const result=await supabase.from("whatsapp_templates")
     .select("id,provider_template_id,template_name,language_code,category,status")
     .eq("tenant_id",tenantId).eq("channel_id",wa.id).order("created_at",{ascending:false});
    if(result.error)setError(result.error.message);else setTemplates(result.data||[]);
   }else setTemplates([]);
  }
  setLoading(false);
 };
 useEffect(()=>{void load();},[tenantId]);
 const current=useMemo(()=>channels.find(c=>c.platform===platform)||null,[channels,platform]);
 useEffect(()=>{
  setDisplayName(current?.display_name||"");
  setAvatarUrl(current?.avatar_url||"");
  setWelcome(current?.telegram_welcome_message||"");
  if(platform==="whatsapp"){
   setWhatsappProvider(current?.whatsapp_provider==="gupshup"?"gupshup":(current?.connection_status==="connected"&&current?.display_phone?"meta":"gupshup"));
   setGupshupAppName(current?.app_name||"");
   setSourcePhone(current?.source_phone||"");
  }
 },[current?.id,current?.display_name,current?.avatar_url,current?.telegram_welcome_message,current?.whatsapp_provider,current?.app_name,current?.source_phone,platform]);
 const telegramUrl=String(current?.telegram_deep_link||
  (current?.telegram_bot_username&&current?.telegram_start_key
   ?"https://t.me/"+String(current.telegram_bot_username).replace(/^@/,"")+"?start="+current.telegram_start_key:""));
 const saveTelegram=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   let finalAvatarUrl=avatarUrl.trim()||null;
   if(logoFile){
    const extension=logoFile.type==="image/png"?"png":logoFile.type==="image/webp"?"webp":"jpg";
    const objectPath=tenantId+"/"+crypto.randomUUID()+"."+extension;
    const {error:uploadError}=await supabase.storage.from("tenant-logos").upload(objectPath,logoFile,{contentType:logoFile.type,cacheControl:"3600",upsert:false});
    if(uploadError)throw uploadError;
    const {data:publicData}=supabase.storage.from("tenant-logos").getPublicUrl(objectPath);
    finalAvatarUrl=publicData.publicUrl;
   }
   const {error}=await supabase.rpc("upsert_tenant_telegram_channel",{
    p_tenant_id:tenantId,p_display_name:displayName.trim()||"Telegram",
    p_welcome_message:welcome.trim()||null,p_avatar_url:finalAvatarUrl
   });
   if(error)throw error;
   setAvatarUrl(finalAvatarUrl||"");setLogoFile(null);
   await load();
   setNotice("تم حفظ شعار الشركة وهوية القناة ورسالة الترحيب.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ إعدادات Telegram.");}
  finally{setBusy(false);}
 };
 const saveGupshup=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");setWebhookUrl("");
  try{
   const {data,error}=await supabase.functions.invoke("tenant-gupshup-config",{body:{
    tenant_id:tenantId,app_name:gupshupAppName.trim(),source_phone:sourcePhone.trim(),
    gupshup_app_id:gupshupAppId.trim()||null,api_key:gupshupApiKey.trim(),
    cat_token:gupshupCatToken.trim()||null,webhook_secret:webhookSecret.trim()
   }});
   if(error)throw error;
   if(data?.error)throw new Error(data.error);
   setGupshupApiKey("");setGupshupCatToken("");
   setWebhookUrl(String(data?.webhook_url||"")+(String(data?.webhook_url||"").includes("?")?"&":"?")+"secret="+encodeURIComponent(webhookSecret.trim()));
   await load();
   setNotice("تم حفظ بيانات Gupshup في الخادم. أضف رابط Webhook إلى إعدادات تطبيقك في Gupshup.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ إعدادات Gupshup.");}
  finally{setBusy(false);}
 };
 const saveTemplate=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(!current?.id)throw new Error("احفظ إعدادات Gupshup أولاً.");
   const {error}=await supabase.from("whatsapp_templates").insert({
    tenant_id:tenantId,channel_id:current.id,provider:"gupshup",
    provider_template_id:providerTemplateId.trim(),template_name:templateName.trim(),
    language_code:templateLanguage.trim(),category:templateCategory,status:templateStatus
   });
   if(error)throw error;
   setTemplateName("");setProviderTemplateId("");setTemplateStatus("pending");
   await load();setNotice("تم تسجيل القالب في Sello. لا ترسله قبل اعتماد حالته من Gupshup.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر تسجيل القالب.");}
  finally{setBusy(false);}
 };
 const generateWebhookSecret=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(24));
  setWebhookSecret(Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join(""));
 };
 const copyWebhookUrl=async()=>{
  if(!webhookUrl)return;
  try{await navigator.clipboard.writeText(webhookUrl);setNotice("تم نسخ رابط Webhook.");}
  catch{setError("تعذر النسخ. انسخ الرابط يدوياً.");}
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
    <div><p className="text-xs font-bold text-emerald-700">إعدادات التواصل</p><h2 className="mt-1 text-xl font-black text-slate-900">قنوات شركتك</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">خصص طريقة استقبال العملاء. مفاتيح Gupshup تُرسل إلى خادم Sello عبر اتصال آمن وتُحفظ في قاعدة بيانات خاصة.</p></div>
    <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600"><RefreshCw size={15} className={loading?"animate-spin":""}/>تحديث</button>
   </div>
   <div className="mt-5 grid grid-cols-3 gap-2">
    {tabs.map(([id,Icon])=>{const st=status(channels.find(c=>c.platform===id));return <button type="button" key={id} onClick={()=>setPlatform(id)} className={"min-w-0 rounded-xl border p-3 text-right transition "+(platform===id?"border-emerald-300 bg-emerald-50/70":"border-slate-200 bg-white hover:bg-slate-50")}><div className="flex items-center justify-between gap-2"><Icon size={18} className={platform===id?"text-emerald-700":"text-slate-400"}/><span className={"h-2 w-2 rounded-full "+(st.label==="متصلة"?"bg-emerald-500":st.label==="تحتاج مراجعة"?"bg-rose-500":"bg-slate-300")}/></div><div className="mt-3 truncate text-sm font-bold text-slate-800">{channelMeta[id].label}</div><div className="mt-1 text-[10px] text-slate-500">{st.label}</div></button>})}
   </div>
  </header>

  {platform==="telegram"&&<section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
   <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_330px]">
    <form onSubmit={saveTelegram} className="space-y-4">
     <div className="flex items-center gap-3 border-b border-slate-100 pb-4"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-700"><Send size={18}/></span><div><h3 className="font-black">هوية قناة Telegram</h3><p className="mt-1 text-xs text-slate-500">خصص الاسم والشعار ورسالة الترحيب التي تمثل شركتك داخل المحادثة</p></div></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">اسم الشركة الظاهر للعميل</label><input className="field" maxLength={100} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="مثال: خدمة عملاء شركة النور"/></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">شعار الشركة</label><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 transition hover:border-sky-400 hover:bg-sky-50"><span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-sky-700">{logoFile?<ImageIcon size={20}/>:avatarUrl?<img src={avatarUrl} alt="الشعار الحالي" className="h-full w-full object-cover"/>:<Upload size={20}/>}</span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{logoFile?logoFile.name:avatarUrl?"تغيير شعار الشركة":"اضغط لرفع شعار الشركة"}</span><span className="mt-1 block text-xs text-slate-500">PNG أو JPG أو WebP — بحد أقصى 2 ميجابايت</span></span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0]||null;if(file&&(file.size>2*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type))){setError("اختر صورة PNG أو JPG أو WebP بحجم لا يتجاوز 2 ميجابايت.");e.currentTarget.value="";return;}setError("");setLogoFile(file);}}/></label></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">رسالة الترحيب</label><textarea className="field min-h-28" maxLength={1200} value={welcome} onChange={e=>setWelcome(e.target.value)} placeholder="مرحباً بك، يسعدنا خدمتك. كيف يمكننا مساعدتك؟"/></div>
     <button disabled={busy} className="btn-primary w-full sm:w-auto">{busy?"جارٍ الحفظ…":"حفظ هوية القناة"}</button>
    </form>
    <aside className="space-y-4 rounded-2xl bg-slate-50 p-4">
     <div className="flex items-center justify-between gap-3"><h4 className="font-bold text-slate-800">حالة الاتصال</h4><span className={"rounded-full px-3 py-1 text-xs font-bold "+status(current).className}>{status(current).label}</span></div>
     <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"><div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-sky-50 text-sky-700">{avatarUrl?<img src={avatarUrl} alt="شعار الشركة" className="h-full w-full object-cover"/>:<Send size={19}/>}</div><div className="min-w-0"><div className="truncate text-sm font-bold">{displayName||"اسم شركتك"}</div><div className="mt-1 text-xs text-slate-400">@{String(current?.telegram_bot_username||"Sello bot").replace(/^@/,"")}</div></div></div>
     <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-sm font-bold">رابط الشركة</div>{telegramUrl?<><p className="mt-1 text-xs leading-5 text-slate-500">شارك الرابط مع العملاء لفتح البوت وتوجيه المحادثة إلى صندوق شركتك</p><code dir="ltr" className="mt-3 block break-all rounded-lg bg-slate-50 p-3 text-[11px] text-slate-700">{telegramUrl}</code><button type="button" onClick={()=>void copyLink()} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700"><Copy size={15}/>نسخ رابط الشركة</button></>:<p className="mt-2 text-xs leading-5 text-amber-700">سيظهر الرابط بعد تفعيل البوت المركزي وربط القناة من مدير المنصة</p>}</div>
     <p className="text-xs leading-5 text-slate-500">ملاحظة: اسم وشعار ورسالة شركتك تظهر في محتوى المحادثة، بينما تبقى هوية مرسل Telegram هي البوت المركزي Sello.</p>
    </aside>
   </div>
  </section>}

  {platform!=="telegram"&&<section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <div className="flex items-center gap-3"><span className={"grid h-10 w-10 place-items-center rounded-xl "+(platform==="whatsapp"?"bg-emerald-50 text-emerald-700":"bg-violet-50 text-violet-700")}>{platform==="whatsapp"?<MessageCircle size={20}/>:<Mail size={20}/>}</span><div><h3 className="font-black">{channelMeta[platform].label}</h3><p className="mt-1 text-xs text-slate-500">{channelMeta[platform].description}</p></div></div>
   <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-700">حالة القناة</span><span className={"rounded-full px-3 py-1 text-xs font-bold "+status(current).className}>{status(current).label}</span></div><p className="mt-3 text-sm leading-6 text-slate-500">{current?(platform==="whatsapp"?(current.source_phone||current.display_phone||(current.whatsapp_provider==="gupshup"?"تم حفظ بيانات Gupshup. أرسل رسالة اختبار لتأكيد الاتصال.":"تم إنشاء سجل القناة. يحتاج إعداد اتصال Meta واعتماده.")):(current.email_address||"تم إنشاء سجل البريد. يحتاج اعتماد عنوان المرسل وإعداد مزود البريد من مدير المنصة.")):"لم يتم إنشاء قناة لهذه الشركة بعد. يتولى مدير المنصة إعداد بيانات الربط والتحقق من المزود."}</p></div>
   {platform==="whatsapp"?<>
    <div className="mt-5 grid grid-cols-2 gap-2">
     <button type="button" onClick={()=>setWhatsappProvider("gupshup")} className={"rounded-xl border p-3 text-sm font-bold "+(whatsappProvider==="gupshup"?"border-emerald-300 bg-emerald-50 text-emerald-800":"border-slate-200 text-slate-600")}>Gupshup API</button>
     <button type="button" onClick={()=>setWhatsappProvider("meta")} className={"rounded-xl border p-3 text-sm font-bold "+(whatsappProvider==="meta"?"border-emerald-300 bg-emerald-50 text-emerald-800":"border-slate-200 text-slate-600")}>Meta Cloud API</button>
    </div>
    {whatsappProvider==="gupshup"?<form onSubmit={saveGupshup} className="mt-4 space-y-4">
     <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm leading-6 text-emerald-900">أدخل بيانات تطبيق Gupshup الخاص بالشركة. تحفظ المفاتيح في الخادم فقط ولا تُعاد إلى المتصفح بعد الحفظ.</div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">اسم التطبيق في Gupshup</label><input required maxLength={128} className="field" value={gupshupAppName} onChange={e=>setGupshupAppName(e.target.value)} placeholder="MyBusinessApp"/></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">معرف التطبيق (اختياري)</label><input dir="ltr" className="field" value={gupshupAppId} onChange={e=>setGupshupAppId(e.target.value)} placeholder="Gupshup App ID"/></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">رقم واتساب المرسل بصيغة دولية</label><input required dir="ltr" className="field" value={sourcePhone} onChange={e=>setSourcePhone(e.target.value)} placeholder="+9677XXXXXXXX"/></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">Gupshup API Key</label><input required type="password" autoComplete="new-password" className="field" value={gupshupApiKey} onChange={e=>setGupshupApiKey(e.target.value)} placeholder="أدخل مفتاح API"/></div>
     <div><label className="mb-1.5 block text-sm font-semibold text-slate-700">CAT Token (اختياري)</label><input type="password" autoComplete="new-password" dir="ltr" className="field" value={gupshupCatToken} onChange={e=>setGupshupCatToken(e.target.value)} placeholder="أدخل CAT Token إذا كان حسابك يستخدمه"/></div>
     <div><div className="mb-1.5 flex items-center justify-between gap-2"><label className="text-sm font-semibold text-slate-700">Webhook Secret</label><button type="button" onClick={generateWebhookSecret} className="text-xs font-bold text-emerald-700">إنشاء رمز آمن</button></div><input required minLength={24} maxLength={256} dir="ltr" className="field" value={webhookSecret} onChange={e=>setWebhookSecret(e.target.value)} placeholder="رمز عشوائي لا يقل عن 24 حرفاً"/></div>
     <button disabled={busy} className="btn-primary w-full">{busy?"جارٍ حفظ بيانات Gupshup…":"حفظ وربط Gupshup"}</button>
     {webhookUrl&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="text-sm font-bold">رابط استقبال Webhook</div><code dir="ltr" className="mt-2 block break-all rounded-lg bg-white p-3 text-xs">{webhookUrl}</code><button type="button" onClick={()=>void copyWebhookUrl()} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"><Copy size={15}/>نسخ الرابط</button><p className="mt-2 text-xs leading-5 text-slate-500">أضف هذا الرابط في إعدادات Webhook لتطبيق Gupshup. يجب أن يحتوي الرابط على secret الذي أدخلته.</p></div>}
     {current?.id&&current?.whatsapp_provider==="gupshup"&&<div className="rounded-xl border border-slate-200 p-4">
      <div className="mb-3"><div className="font-bold text-slate-800">قوالب WhatsApp المعتمدة</div><p className="mt-1 text-xs leading-5 text-slate-500">سجّل معرف القالب الذي أنشأته واعتمدته مسبقاً في لوحة Gupshup.</p></div>
      <form onSubmit={saveTemplate} className="space-y-3">
       <div><label className="mb-1 block text-xs font-semibold text-slate-600">اسم القالب</label><input required maxLength={100} className="field" value={templateName} onChange={e=>setTemplateName(e.target.value)} placeholder="order_confirmation"/></div>
       <div><label className="mb-1 block text-xs font-semibold text-slate-600">Template ID من Gupshup</label><input required dir="ltr" className="field" value={providerTemplateId} onChange={e=>setProviderTemplateId(e.target.value)} placeholder="UUID أو Template ID"/></div>
       <div className="grid grid-cols-2 gap-2">
        <div><label className="mb-1 block text-xs font-semibold text-slate-600">اللغة</label><input required dir="ltr" className="field" value={templateLanguage} onChange={e=>setTemplateLanguage(e.target.value)} placeholder="ar"/></div>
        <div><label className="mb-1 block text-xs font-semibold text-slate-600">الفئة</label><select className="field" value={templateCategory} onChange={e=>setTemplateCategory(e.target.value)}><option value="utility">Utility</option><option value="marketing">Marketing</option><option value="authentication">Authentication</option></select></div>
       </div>
       <div><label className="mb-1 block text-xs font-semibold text-slate-600">حالة القالب في Gupshup</label><select className="field" value={templateStatus} onChange={e=>setTemplateStatus(e.target.value)}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
       <button disabled={busy} className="btn-primary w-full">{busy?"جارٍ التسجيل…":"إضافة القالب"}</button>
      </form>
      {templates.length>0&&<div className="mt-4 space-y-2">{templates.map(t=><div key={t.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3"><div className="min-w-0"><div className="truncate text-sm font-semibold text-slate-800">{t.template_name}</div><code dir="ltr" className="mt-1 block truncate text-[10px] text-slate-500">{t.provider_template_id}</code><div className="mt-1 text-[10px] text-slate-500">{t.language_code} · {t.category}</div></div><span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-bold "+(t.status==="approved"?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}>{t.status}</span></div>)}</div>}
     </div>}
    </form>:<>
     <WhatsAppEmbeddedSignup supabase={supabase} tenantId={tenantId} onConnected={()=>{void load();setNotice("تم ربط حساب WhatsApp Business والتحقق من الرقم عبر Meta.");}}/>
     <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-900"><ShieldCheck size={18} className="mt-0.5 shrink-0"/><p>سيطلب Meta منك تسجيل الدخول والموافقة على مشاركة حساب WhatsApp Business مع Sello. لن نطلب منك مشاركة كلمة مرور Meta أو Access Token.</p></div>
    </>}
   </>:<div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-900"><ShieldCheck size={18} className="mt-0.5 shrink-0"/><p>يتم إعداد مزود البريد من خادم Sello مع حماية بيانات الاعتماد.</p></div>}
  </section>}

  {notice&&<div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={17}/>{notice}</div>}
  {error&&<div className="flex items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={17}/>{error}</div>}
 </div>;
}
export default TenantChannelsHub;
