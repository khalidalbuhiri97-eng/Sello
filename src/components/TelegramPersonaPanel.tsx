import React,{useEffect,useMemo,useState} from "react";
import {Bot,Check,Copy,ExternalLink,ImagePlus,Loader2,Palette,Save,Sparkles,WandSparkles} from "lucide-react";

type Persona = {
 bot_display_name:string; bot_agent_name:string; bot_role:string; brand_voice:string;
 logo_url:string; bot_bg_url:string; theme_color:string; raw_instructions:string;
 refined_prompt:string; welcome_message:string; owner_phone:string; telegram_store_code:string;
};
const defaults:Persona={bot_display_name:"",bot_agent_name:"",bot_role:"مساعد خدمة العملاء والمبيعات",brand_voice:"ودودة، واضحة، ومهنية",logo_url:"",bot_bg_url:"",theme_color:"#087F5B",raw_instructions:"",refined_prompt:"",welcome_message:"",owner_phone:"",telegram_store_code:""};

export function TelegramPersonaPanel({supabase,tenantId,tenantName}:{supabase:any;tenantId:string;tenantName:string}){
 const [form,setForm]=useState<Persona>(defaults);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [refining,setRefining]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [refinedReady,setRefinedReady]=useState(false);
 const [copied,setCopied]=useState(false);
 useEffect(()=>{let alive=true;(async()=>{
  setLoading(true);
  const {data,error}=await supabase.from("tenants").select("bot_display_name,bot_agent_name,bot_role,brand_voice,logo_url,bot_bg_url,theme_color,raw_instructions,refined_prompt,welcome_message,owner_phone,telegram_store_code,store_code,assistant_name,brand_primary_color,brand_logo_url").eq("id",tenantId).single();
  if(!alive)return;
  if(error)setError(error.message);
  else setForm({...defaults,bot_display_name:data.bot_display_name||("مساعد "+tenantName),bot_agent_name:data.bot_agent_name||data.assistant_name||"",bot_role:data.bot_role||defaults.bot_role,brand_voice:data.brand_voice||"",logo_url:data.logo_url||data.brand_logo_url||"",bot_bg_url:data.bot_bg_url||"",theme_color:data.theme_color||data.brand_primary_color||defaults.theme_color,raw_instructions:data.raw_instructions||"",refined_prompt:data.refined_prompt||"",welcome_message:data.welcome_message||"",owner_phone:data.owner_phone||"",telegram_store_code:data.telegram_store_code||data.store_code||""});
  setLoading(false);
 })();return()=>{alive=false}},[supabase,tenantId,tenantName]);
 const url=useMemo(()=>form.telegram_store_code?"https://t.me/CoS00bot?start="+encodeURIComponent(form.telegram_store_code):"",[form.telegram_store_code]);
 const change=(key:keyof Persona,value:string)=>setForm(current=>({...current,[key]:value}));
 const upload=async(file?:File,target:"logo_url"|"bot_bg_url"="logo_url")=>{
  if(!file)return;
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)){setError("اختر صورة PNG أو JPG أو WebP.");return}
  if(file.size>4*1024*1024){setError("الحد الأقصى للصورة 4 ميجابايت.");return}
  setUploading(true);setError("");setNotice("");
  try{
   const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
   const path=tenantId+"/telegram-brand/"+crypto.randomUUID()+"."+ext;
   const {error}=await supabase.storage.from("tenant-logos").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
   if(error)throw error;
   const {data}=supabase.storage.from("tenant-logos").getPublicUrl(path);
   change(target,data.publicUrl);setNotice("تم رفع الصورة. احفظ التغييرات لاعتمادها.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر رفع الصورة")}
  finally{setUploading(false)}
 };
 const refine=async()=>{
  setRefining(true);setError("");setNotice("");setRefinedReady(false);
  try{
   const {data,error}=await supabase.functions.invoke("refine-bot-persona",{body:{tenant_id:tenantId,raw_instructions:form.raw_instructions,company_name:tenantName,bot_display_name:form.bot_display_name,brand_voice:form.brand_voice,owner_phone:form.owner_phone}});
   if(error)throw error;
   if(!data?.refined_prompt||!data?.welcome_message)throw new Error(data?.error||"لم تصل نتيجة مكتملة من Gemini");
   setForm(current=>({...current,refined_prompt:data.refined_prompt,welcome_message:data.welcome_message}));
   setRefinedReady(true);setNotice("تم تنقيح التعليمات. راجعها ثم احفظها لاعتمادها.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر تنقيح التعليمات")}
  finally{setRefining(false)}
 };
 const save=async()=>{
  setSaving(true);setError("");setNotice("");
  try{
   const payload={bot_display_name:form.bot_display_name.trim(),bot_agent_name:form.bot_agent_name.trim(),bot_role:form.bot_role.trim(),brand_voice:form.brand_voice.trim(),logo_url:form.logo_url.trim()||null,bot_bg_url:form.bot_bg_url.trim()||null,theme_color:form.theme_color,raw_instructions:form.raw_instructions.trim(),refined_prompt:form.refined_prompt.trim(),welcome_message:form.welcome_message.trim(),owner_phone:form.owner_phone.trim()||null,telegram_store_code:form.telegram_store_code.trim().toLowerCase()||null,assistant_name:form.bot_agent_name.trim()||form.bot_display_name.trim(),brand_logo_url:form.logo_url.trim()||null,brand_primary_color:form.theme_color,brand_voice_instructions:form.brand_voice.trim()||null};
   const {error}=await supabase.from("tenants").update(payload).eq("id",tenantId);
   if(error)throw error;
   setNotice("تم حفظ هوية المساعد وتعليماته وروابط الشركة.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ الهوية")}
  finally{setSaving(false)}
 };
 const copy=async()=>{if(!url)return;try{await navigator.clipboard.writeText(url);setCopied(true);setNotice("تم نسخ رابط تيليجرام.");setTimeout(()=>setCopied(false),1800)}catch{setError("تعذر النسخ التلقائي؛ انسخ الرابط يدوياً.")}};
 if(loading)return <section className="rounded-2xl border bg-white p-6 grid place-items-center"><Loader2 className="animate-spin text-emerald-700"/></section>;
 return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" dir="rtl">
  <div className="border-b border-slate-100 bg-gradient-to-l from-emerald-50 to-white p-4 sm:p-6">
   <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-100 text-emerald-800"><Bot size={22}/></span><div><h3 className="font-black text-slate-900">هوية وتخصيص البوت (تيليجرام والقنوات)</h3><p className="mt-1 text-xs text-slate-500">خصص شخصية المساعد ورسالة الترحيب ومظهر المحادثة لكل شركة</p></div></div>
  </div>
  <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
   <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="block"><span className="label">اسم البوت الظاهر داخل المحادثة</span><input className="field mt-1" value={form.bot_display_name} onChange={e=>change("bot_display_name",e.target.value)} maxLength={100}/></label>
     <label className="block"><span className="label">اسم الموظف / المساعد</span><input className="field mt-1" value={form.bot_agent_name} onChange={e=>change("bot_agent_name",e.target.value)} maxLength={100} placeholder="مثال: سارة من فريق الشركة"/></label>
     <label className="block"><span className="label">دور المساعد</span><input className="field mt-1" value={form.bot_role} onChange={e=>change("bot_role",e.target.value)} maxLength={160}/></label>
     <label className="block"><span className="label">نبرة العلامة التجارية</span><input className="field mt-1" value={form.brand_voice} onChange={e=>change("brand_voice",e.target.value)} maxLength={500}/></label>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
     <div><label className="label">لون الهوية</label><div className="field mt-1 flex items-center gap-3"><input aria-label="لون الهوية" type="color" value={form.theme_color} onChange={e=>change("theme_color",e.target.value)} className="h-9 w-12 cursor-pointer border-0 bg-transparent"/><code dir="ltr">{form.theme_color}</code><Palette size={16} className="mr-auto text-slate-400"/></div></div>
     <label className="block"><span className="label">كود رابط تيليجرام</span><input className="field mt-1" value={form.telegram_store_code} onChange={e=>change("telegram_store_code",e.target.value.replace(/[^a-zA-Z0-9_-]/g,"").slice(0,64))} dir="ltr" placeholder="nomow_acc"/></label>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="block"><span className="label">شعار الشركة</span><span className="mt-1 flex items-center gap-3 rounded-xl border border-dashed p-3"><span className="grid h-14 w-14 place-items-center overflow-hidden rounded-xl bg-slate-50">{form.logo_url?<img src={form.logo_url} alt="شعار الشركة" className="h-full w-full object-contain"/>:<ImagePlus className="text-slate-400"/>}</span><span className="text-sm font-semibold">{uploading?"جارٍ الرفع":"رفع الشعار"}</span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={e=>{void upload(e.target.files?.[0],"logo_url");e.currentTarget.value=""}}/></span></label>
     <label className="block"><span className="label">صورة بطاقة الترحيب / الخلفية</span><span className="mt-1 flex items-center gap-3 rounded-xl border border-dashed p-3"><span className="grid h-14 w-14 place-items-center overflow-hidden rounded-xl bg-slate-50">{form.bot_bg_url?<img src={form.bot_bg_url} alt="خلفية الترحيب" className="h-full w-full object-cover"/>:<ImagePlus className="text-slate-400"/>}</span><span className="text-sm font-semibold">رفع الخلفية</span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={e=>{void upload(e.target.files?.[0],"bot_bg_url");e.currentTarget.value=""}}/></span></label>
    </div>
    <label className="block"><span className="label">رقم التواصل المباشر للإدارة (اختياري)</span><input className="field mt-1" dir="ltr" value={form.owner_phone} onChange={e=>change("owner_phone",e.target.value)} placeholder="+967..."/></label>
    <label className="block"><span className="label">تعليماتك الخام للمساعد</span><textarea className="field mt-1 min-h-32" value={form.raw_instructions} onChange={e=>change("raw_instructions",e.target.value)} placeholder="اكتب ما تريد من المساعد معرفته عن أسلوب البيع، طريقة التعامل، المنتجات، وسياسة الشركة..."/></label>
    <button type="button" onClick={()=>void refine()} disabled={refining||!form.raw_instructions.trim()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-3 text-sm font-bold text-white hover:bg-violet-800 disabled:opacity-50"><WandSparkles size={17}/>{refining?"Gemini ينقح التعليمات...":"تنقيح وصياغة عبر Gemini 2.5 Flash"}</button>
    <label className="block"><span className="label">الدستور المنقح (قابل للتعديل)</span><textarea className="field mt-1 min-h-44" value={form.refined_prompt} onChange={e=>change("refined_prompt",e.target.value)} placeholder="ستظهر هنا تعليمات المساعد بعد التنقيح..."/></label>
    <label className="block"><span className="label">رسالة الترحيب (قابلة للتعديل)</span><textarea className="field mt-1 min-h-24" value={form.welcome_message} onChange={e=>change("welcome_message",e.target.value)} placeholder="رسالة الترحيب التي ستظهر عند دخول العميل..."/></label>
    <button type="button" onClick={()=>void save()} disabled={saving||uploading} className="btn-primary w-full justify-center"><Save size={17}/>{saving?"جارٍ الحفظ...":"حفظ واعتماد الهوية"}</button>
    {notice&&<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {error&&<p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
   </div>
   <aside className="space-y-4">
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#f0f2f5]">
     <div className="flex items-center gap-3 bg-white p-3 shadow-sm"><span className="grid h-10 w-10 place-items-center overflow-hidden rounded-full" style={{backgroundColor:form.theme_color}}>{form.logo_url?<img src={form.logo_url} alt="" className="h-full w-full object-cover"/>:<Bot className="text-white"/>}</span><div className="min-w-0"><b className="block truncate text-sm">{form.bot_display_name||tenantName}</b><span className="text-[10px] text-emerald-600">حساب أعمال · متصل</span></div></div>
     <div className="space-y-3 p-3" style={{backgroundImage:form.bot_bg_url?"linear-gradient(#f0f2f5cc,#f0f2f5cc),url("+form.bot_bg_url+")":undefined,backgroundSize:"cover",backgroundPosition:"center"}}>
      <div className="mx-auto max-w-[95%] overflow-hidden rounded-2xl bg-white shadow-sm">
       {form.bot_bg_url&&<img src={form.bot_bg_url} alt="" className="h-28 w-full object-cover"/>}
       <div className="p-3"><div className="mb-1 text-[10px] font-bold" style={{color:form.theme_color}}>{form.bot_display_name||tenantName}</div><p className="whitespace-pre-wrap text-xs leading-6 text-slate-700">{form.welcome_message||("أهلاً بك في "+tenantName+"، كيف نقدر نساعدك اليوم؟")}</p><div className="mt-3 grid gap-1.5"><div className="rounded-lg border px-2 py-2 text-center text-[11px] font-semibold" style={{borderColor:form.theme_color,color:form.theme_color}}>📦 استعراض الأنظمة والمنتجات</div><div className="rounded-lg border px-2 py-2 text-center text-[11px] font-semibold" style={{borderColor:form.theme_color,color:form.theme_color}}>💰 طلب عرض سعر</div><div className="rounded-lg border px-2 py-2 text-center text-[11px] font-semibold" style={{borderColor:form.theme_color,color:form.theme_color}}>📞 تواصل مباشر مع الإدارة</div></div></div>
      </div>
      <p className="text-center text-[10px] text-slate-500">معاينة تقريبية لبطاقة الترحيب داخل Telegram</p>
     </div>
    </div>
    {url&&<div className="rounded-2xl border border-slate-200 bg-white p-4"><b className="text-sm">رابط تيليجرام المباشر</b><p dir="ltr" className="mt-2 break-all rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{url}</p><div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={()=>void copy()} className="btn-secondary justify-center"><Copy size={15}/>{copied?"تم النسخ":"نسخ الرابط"}</button><a href={url} target="_blank" rel="noreferrer" className="btn-primary justify-center"><ExternalLink size={15}/>تجربة البوت</a></div></div>}
    <div className="rounded-xl bg-sky-50 p-3 text-xs leading-6 text-sky-900"><Sparkles size={15} className="mb-1"/>اسم وصورة البوت في شريط Telegram العلوي يظلان للبوت المركزي؛ التخصيص هنا يظهر في بطاقة الترحيب ومحتوى المحادثة.</div>
   </aside>
  </div>
 </section>
}
