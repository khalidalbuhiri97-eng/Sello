import React,{useCallback,useEffect,useMemo,useState} from "react";
import {AlertCircle,CheckCircle2,Copy,Loader2,Printer,RefreshCw,Upload,Image as ImageIcon,Store,Phone,Link2,MessageCircle} from "lucide-react";

type Profile={name:string;store_code:string;owner_phone:string;logo_url:string;welcome_message:string};
type Quota={monthly_quota:number;used_count:number;reset_at:string|null};
export function WhatsAppHubSettings({supabase,tenantId,onConfiguredChange}:{supabase:any;tenantId:string;onConfiguredChange?:(configured:boolean)=>void}){
 const [profile,setProfile]=useState<Profile>({name:"",store_code:"",owner_phone:"",logo_url:"",welcome_message:""});
 const [hubNumber,setHubNumber]=useState("");
 const [configured,setConfigured]=useState(false);
 const [quota,setQuota]=useState<Quota>({monthly_quota:0,used_count:0,reset_at:null});
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const {data,error:invokeError}=await supabase.functions.invoke("tenant-whatsapp-hub",{body:{action:"get",tenant_id:tenantId}});
   if(invokeError)throw invokeError;
   if(data?.error)throw new Error(data.error);
   const t=data?.tenant||{};
   setProfile({name:t.name||"",store_code:t.store_code||"",owner_phone:t.owner_phone||"",logo_url:t.logo_url||t.brand_logo_url||"",welcome_message:t.welcome_message||""});
   setHubNumber(String(data?.hub?.display_number||""));
   setConfigured(data?.hub?.configured===true);
   onConfiguredChange?.(data?.hub?.configured===true);
   setQuota({monthly_quota:Number(data?.quota?.monthly_quota||0),used_count:Number(data?.quota?.used_count||0),reset_at:data?.quota?.reset_at||null});
  }catch(e){setError(e instanceof Error?e.message:"تعذر تحميل إعدادات بوابة واتساب.");}
  finally{setLoading(false);}
 },[supabase,tenantId,onConfiguredChange]);
 useEffect(()=>{void load();},[load]);
 const digits=useMemo(()=>hubNumber.replace(/\D/g,""),[hubNumber]);
 const waLink=useMemo(()=>configured&&digits&&profile.store_code?"https://wa.me/"+digits+"?text="+encodeURIComponent("start_"+profile.store_code):"",[configured,digits,profile.store_code]);
 const qrUrl=useMemo(()=>waLink?"https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=12&data="+encodeURIComponent(waLink):"",[waLink]);
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   let logoUrl=profile.logo_url.trim();
   if(file){
    if(file.size>2*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("اختر صورة PNG أو JPG أو WebP بحجم لا يتجاوز 2 ميجابايت.");
    const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
    const path=tenantId+"/store-"+crypto.randomUUID()+"."+ext;
    const uploaded=await supabase.storage.from("tenant-logos").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
    if(uploaded.error)throw uploaded.error;
    logoUrl=supabase.storage.from("tenant-logos").getPublicUrl(path).data.publicUrl;
   }
   const {data,error:invokeError}=await supabase.functions.invoke("tenant-whatsapp-hub",{body:{
    action:"update",tenant_id:tenantId,name:profile.name,store_code:profile.store_code,
    owner_phone:profile.owner_phone,logo_url:logoUrl,welcome_message:profile.welcome_message
   }});
   if(invokeError)throw invokeError;
   if(data?.error)throw new Error(data.error);
   setFile(null);setProfile(p=>({...p,logo_url:logoUrl,store_code:data?.tenant?.store_code||p.store_code}));
   setNotice("تم حفظ بيانات المتجر ورابط بوابة واتساب.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ إعدادات المتجر.");}
  finally{setBusy(false);}
 };
 const copy=async()=>{
  if(!waLink)return;
  try{await navigator.clipboard.writeText(waLink);setNotice("تم نسخ رابط واتساب الخاص بمتجرك.");}
  catch{setError("تعذر النسخ التلقائي. انسخ الرابط يدوياً.");}
 };
 const used=Math.min(quota.monthly_quota,quota.used_count);
 const percent=quota.monthly_quota?Math.min(100,Math.round(used/quota.monthly_quota*100)):0;
 return <section className="space-y-4" dir="rtl">
  <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4 sm:p-5">
   <div className="flex items-start gap-3">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><MessageCircle size={22}/></span>
    <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-black text-slate-900">بوابة واتساب الموحدة</h3><span className={"rounded-full px-2.5 py-1 text-[11px] font-bold "+(configured?"bg-emerald-100 text-emerald-800":"bg-amber-100 text-amber-800")}>{configured?"رقم البوابة جاهز":"بانتظار إعداد الرقم المركزي"}</span></div><p className="mt-1 text-sm leading-6 text-slate-600">رقم واحد لجميع متاجر سيلو. يحصل كل متجر على رابط ورمز QR خاصين به، وتبقى محادثاته وبياناته معزولة عن بقية المتاجر.</p></div>
    <button type="button" onClick={()=>void load()} disabled={loading} className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500" aria-label="تحديث"><RefreshCw size={16} className={loading?"animate-spin":""}/></button>
   </div>
   {!configured&&<div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">لم يضبط مدير المنصة رقم Meta المركزي بعد. أكمل بيانات البوابة في أسرار Supabase، وسيظهر رابط متجرك وQR هنا تلقائياً.</div>}
  </div>
  <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="mb-4 flex items-center gap-2"><Store size={18} className="text-emerald-700"/><h4 className="font-black text-slate-900">بيانات المتجر ورابطه</h4></div>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">اسم المتجر</span><input required maxLength={160} value={profile.name} onChange={e=>setProfile(p=>({...p,name:e.target.value}))} className="field" placeholder="اسم شركتك أو متجرك"/></label>
    <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">رمز المتجر</span><input required dir="ltr" maxLength={26} value={profile.store_code} onChange={e=>setProfile(p=>({...p,store_code:e.target.value.toLowerCase().replace(/\s/g,"")}))} className="field text-left" placeholder="store_xxxxxx"/><span className="mt-1 block text-[11px] text-slate-400">يجب أن يبدأ بـ store_ ويليه 6 إلى 20 حرفاً أو رقماً.</span></label>
    <label className="block"><span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Phone size={14}/>رقم التاجر للتحويل عند إتمام الطلب</span><input dir="ltr" inputMode="tel" value={profile.owner_phone} onChange={e=>setProfile(p=>({...p,owner_phone:e.target.value}))} className="field text-left" placeholder="+9677xxxxxxxx"/><span className="mt-1 block text-[11px] text-slate-400">رقم دولي يستقبل رسائل واتساب.</span></label>
    <div className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">شعار المتجر</span><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3"><span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white text-emerald-700">{profile.logo_url&&!file?<img src={profile.logo_url} alt="شعار المتجر" className="h-full w-full object-contain"/>:file?<ImageIcon size={19}/>:<Upload size={19}/>}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-700">{file?.name|| (profile.logo_url?"تغيير الشعار":"رفع شعار")}</span><span className="block text-[11px] text-slate-400">PNG / JPG / WebP — 2MB</span></span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label></div>
   </div>
   <label className="mt-3 block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">رسالة الترحيب</span><textarea maxLength={1200} rows={3} value={profile.welcome_message} onChange={e=>setProfile(p=>({...p,welcome_message:e.target.value}))} className="field" placeholder="يا هلا بك، كيف نقدر نساعدك اليوم؟"/></label>
   <button disabled={busy||loading} className="btn-primary mt-4 w-full sm:w-auto">{busy?<><Loader2 size={16} className="animate-spin"/>جارٍ الحفظ…</>:"حفظ بيانات المتجر"}</button>
  </form>
  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
   <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex items-center gap-2"><Link2 size={18} className="text-emerald-700"/><h4 className="font-black">رابط واتساب الجاهز</h4></div>
    {waLink?<><p className="mt-2 text-sm leading-6 text-slate-500">عند فتح الرابط يرسل العميل رمز متجرك تلقائياً إلى رقم بوابة سيلو.</p><code dir="ltr" className="mt-3 block break-all rounded-xl bg-slate-50 p-3 text-xs text-slate-700">{waLink}</code><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={()=>void copy()} className="btn-primary"><Copy size={15}/>نسخ الرابط</button><button type="button" onClick={()=>window.print()} className="btn-secondary"><Printer size={15}/>طباعة الرمز</button></div></>:<p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-500">{configured?"احفظ رمز المتجر لعرض الرابط.":"سيظهر الرابط بعد إعداد رقم البوابة المركزي."}</p>}
   </div>
   <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-4 text-center">
    <div className="mb-2 text-sm font-bold text-slate-800">رمز QR للمتجر</div>
    {qrUrl?<img src={qrUrl} alt="رمز QR لرابط واتساب المتجر" className="h-44 w-44 rounded-lg bg-white object-contain" loading="lazy"/>:<div className="grid h-44 w-44 place-items-center rounded-xl bg-slate-50 text-xs text-slate-400">QR غير متاح حالياً</div>}
    <p className="mt-2 text-[11px] leading-5 text-slate-500">امسح الرمز لبدء المحادثة مع المتجر</p>
   </div>
  </div>
  <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-black text-slate-900">استهلاك الردود الذكية</h4><p className="mt-1 text-xs text-slate-500">الحصة الشهرية المشتركة لقنوات المتجر</p></div><span className="text-sm font-bold tabular-nums text-slate-700">{quota.monthly_quota?used.toLocaleString()+" / "+quota.monthly_quota.toLocaleString():"لم تبدأ الحصة بعد"}</span></div>
   <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{width:percent+"%"}}/></div>
   <div className="mt-2 flex justify-between gap-2 text-[11px] text-slate-400"><span>{percent}% مستخدم</span><span>{quota.reset_at?"إعادة التعيين: "+new Date(quota.reset_at+"T00:00:00").toLocaleDateString("ar"):"تبدأ عند أول استخدام"}</span></div>
  </div>
  {notice&&<div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={17}/>{notice}</div>}
  {error&&<div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={17}/>{error}</div>}
 </section>;
}
export default WhatsAppHubSettings;
