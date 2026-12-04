import React,{useCallback,useEffect,useState} from "react";
import {ShieldCheck,RefreshCw,Send,Mail,CheckCircle2,AlertCircle,Clock3,Building2,UserPlus,Trash2,LockKeyhole} from "lucide-react";
export function PlatformAdminPanel({supabase,permissions=[],isSuperAdmin=false}:{supabase:any;permissions?:string[];isSuperAdmin?:boolean}){
 const [channels,setChannels]=useState<any[]>([]),[companies,setCompanies]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [ids,setIds]=useState<Record<string,{phone_number_id:string;waba_id:string;access_token:string;verify_token:string}>>({});
 const [email,setEmail]=useState<Record<string,{email_address:string;api_key:string;webhook_secret:string}>>({});
 const [centralTelegram,setCentralTelegram]=useState({bot_token:"",webhook_secret:""});
 const [centralStatus,setCentralStatus]=useState<any>(null);
 const [delegates,setDelegates]=useState<any[]>([]);
 const [delegateEmail,setDelegateEmail]=useState("");
 const [delegatePermissions,setDelegatePermissions]=useState<string[]>(["view_companies"]);
 const canChannels=isSuperAdmin||permissions.includes("manage_channels");
 const canCompanies=isSuperAdmin||permissions.includes("view_companies");
 const canIntegrations=isSuperAdmin||permissions.includes("manage_integrations");
 const permissionOptions=[{id:"view_companies",label:"عرض الشركات ومؤشرات المنصة"},{id:"manage_channels",label:"إدارة قنوات WhatsApp والبريد وTelegram"},{id:"manage_integrations",label:"إدارة تكاملات المنصة والبوت المركزي"},{id:"manage_billing",label:"إدارة الاشتراكات والفوترة"}];
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{
   const [channelResult,companyResult,central,delegateResult]=await Promise.all([
    canChannels?supabase.functions.invoke("admin-meta-otp",{body:{action:"list_channels"}}):Promise.resolve({data:{channels:[]},error:null}),
    canCompanies?supabase.rpc("admin_list_tenants"):Promise.resolve({data:[],error:null}),
    canIntegrations?supabase.functions.invoke("admin-meta-otp",{body:{action:"central_telegram_status"}}):Promise.resolve({data:null,error:null}),
    isSuperAdmin?supabase.rpc("admin_list_platform_delegates"):Promise.resolve({data:[],error:null})
   ]);
   if(companyResult.error)throw companyResult.error;
   setCompanies(companyResult.data||[]);
   if(channelResult.error||channelResult.data?.error)throw new Error(channelResult.data?.error||channelResult.error?.message||"تعذر تحميل القنوات.");
   setChannels(channelResult.data?.channels||[]);
   if(central.data&&!central.error&&!central.data.error)setCentralStatus(central.data);
   if(delegateResult.error)throw delegateResult.error;
   setDelegates(delegateResult.data||[]);
  }catch(e){setError(e instanceof Error?e.message:"تعذر تحميل بيانات لوحة التحكم.");}
  finally{setBusy(false);}
 },[supabase,canChannels,canCompanies,canIntegrations,isSuperAdmin]);
 useEffect(()=>{void load();},[load]);
 const requestOtp=async(channel:any)=>{
  setBusy(true);setError("");setNotice("");
  const values=ids[channel.id]||{phone_number_id:channel.phone_number_id||"",waba_id:channel.waba_id||"",access_token:"",verify_token:""};
  const saved=await supabase.functions.invoke("admin-meta-otp",{body:{action:"configure_whatsapp_credentials",tenant_id:channel.tenant_id,channel_id:channel.id,access_token:values.access_token,verify_token:values.verify_token}});
  if(saved.error||saved.data?.error){setError(saved.data?.error||saved.error?.message||"تعذر حفظ أسرار Meta");setBusy(false);return;}
  const {data,error}=await supabase.functions.invoke("admin-meta-otp",{body:{action:"request_otp",channel_id:channel.id,phone_number_id:values.phone_number_id,waba_id:values.waba_id,code_method:"SMS",language:"en"}});
  if(error||data?.error)setError(data?.error||error?.message||"فشل إرسال رمز Meta.");
  else{setNotice("أرسل Meta رمز التحقق إلى "+(data.phone||channel.pending_phone));await load();}
  setBusy(false);
 };
 const saveEmail=async(channel:any)=>{
  const values=email[channel.id]||{email_address:channel.email_address||"",api_key:"",webhook_secret:""};
  setBusy(true);setError("");setNotice("");
  const {data,error}=await supabase.functions.invoke("admin-meta-otp",{body:{action:"configure_email",tenant_id:channel.tenant_id,channel_id:channel.id,email_address:values.email_address,smtp_or_api_key:values.api_key,email_webhook_secret:values.webhook_secret}});
  if(error||data?.error)setError(data?.error||error?.message||"فشل حفظ إعداد البريد.");
  else{setNotice(data.message||"تم تفعيل البريد.");setEmail(v=>({...v,[channel.id]:{...values,api_key:"",webhook_secret:""}}));await load();}
  setBusy(false);
 };
 const saveCentralTelegram=async()=>{
  setBusy(true);setError("");setNotice("");
  const saved=await supabase.functions.invoke("admin-meta-otp",{body:{action:"configure_central_telegram",bot_token:centralTelegram.bot_token,webhook_secret:centralTelegram.webhook_secret}});
  if(saved.error||saved.data?.error){setError(saved.data?.error||saved.error?.message||"تعذر حفظ إعدادات البوت المركزي");setBusy(false);return;}
  setCentralTelegram({bot_token:"",webhook_secret:""});
  const registered=await supabase.functions.invoke("admin-meta-otp",{body:{action:"register_central_telegram_webhook"}});
  if(registered.error||registered.data?.error){setError(registered.data?.error||registered.error?.message||"تم الحفظ لكن تعذر تسجيل Webhook");}
  else setNotice("تم حفظ وربط البوت المركزي @"+registered.data.bot_username+" لجميع الشركات.");
  await load();setBusy(false);
 };
 const saveDelegate=async()=>{
  setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.rpc("admin_upsert_platform_delegate",{p_email:delegateEmail.trim(),p_permissions:delegatePermissions});
   if(error)throw error;
   setDelegateEmail("");setNotice("تم حفظ المدير المفوض وصلاحياته.");
   await load();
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
 const grouped=channels.filter(c=>c.platform==="whatsapp"||c.platform==="email");
 const telegramChannels=channels.filter(c=>c.platform==="telegram");
 return <div className="space-y-4" dir="rtl">
  <div className="panel p-5 flex items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="w-11 h-11 rounded-xl bg-slate-900 text-white grid place-items-center"><ShieldCheck/></div><div><h2 className="font-black text-lg">مدير منصة سلو</h2><p className="text-xs text-slate-500">اعتماد القنوات وإدارة ربط Meta والبريد الإلكتروني</p></div></div><button className="btn-secondary" onClick={()=>void load()} disabled={busy}><RefreshCw size={16}/>تحديث</button></div>
  {notice&&<div className="rounded-xl bg-emerald-50 text-emerald-800 p-3 text-sm flex gap-2"><CheckCircle2 size={16}/>{notice}</div>}
  {canCompanies&&<div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
   <div className="panel p-4"><div className="text-xs text-slate-500">إجمالي الشركات</div><div className="text-2xl font-black mt-2">{companies.length}</div><div className="text-xs text-slate-400 mt-1">مساحات العمل المسجلة</div></div>
   <div className="panel p-4"><div className="text-xs text-slate-500">الشركات النشطة</div><div className="text-2xl font-black mt-2">{companies.filter(c=>c.is_active).length}</div><div className="text-xs text-slate-400 mt-1">حسابات مفعلة</div></div>
   <div className="panel p-4"><div className="text-xs text-slate-500">أعضاء الشركات</div><div className="text-2xl font-black mt-2">{companies.reduce((n,c)=>n+Number(c.member_count||0),0)}</div><div className="text-xs text-slate-400 mt-1">مستخدمون ضمن مساحات العمل</div></div>
   <div className="panel p-4"><div className="text-xs text-slate-500">قنوات التواصل</div><div className="text-2xl font-black mt-2">{companies.reduce((n,c)=>n+Number(c.channel_count||0),0)}</div><div className="text-xs text-slate-400 mt-1">قنوات مرتبطة بالشركات</div></div>
  </div>}
  {isSuperAdmin&&<section className="panel p-5 space-y-4">
   <div className="flex items-center gap-3"><div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-700 grid place-items-center"><LockKeyhole/></div><div><h3 className="font-black">المديرون المفوضون</h3><p className="text-xs text-slate-500 mt-1">المدير الأعلى وحده يمنح الصلاحيات أو يلغيها. يجب أن يكون للمستخدم حساب Sello مسجل مسبقاً.</p></div></div>
   <div className="grid lg:grid-cols-[1fr_1.4fr_auto] gap-3 items-end"><div><label className="label">بريد حساب المدير</label><input type="email" className="field mt-1" dir="ltr" value={delegateEmail} onChange={e=>setDelegateEmail(e.target.value)} placeholder="manager@company.com"/></div>
    <div className="grid sm:grid-cols-2 gap-2">{permissionOptions.filter(p=>p.id!=="manage_billing").map(p=><label key={p.id} className="flex items-center gap-2 text-xs bg-slate-50 rounded-lg p-2"><input type="checkbox" checked={delegatePermissions.includes(p.id)} onChange={e=>setDelegatePermissions(v=>e.target.checked?[...v,p.id]:v.filter(x=>x!==p.id))}/>{p.label}</label>)}</div>
    <button className="btn-primary" disabled={busy||!delegateEmail.includes("@")||!delegatePermissions.length} onClick={()=>void saveDelegate()}><UserPlus size={16}/>منح الصلاحيات</button>
   </div>
   <div className="divide-y divide-slate-100">{delegates.map(d=><div key={d.user_id} className="py-3 flex flex-wrap items-center justify-between gap-3"><div><div className="font-semibold text-sm" dir="ltr">{d.email}</div><div className="text-xs text-slate-500 mt-1">{(d.permissions||[]).map((id:string)=>permissionOptions.find(p=>p.id===id)?.label||id).join(" · ")}</div></div><button className="btn-secondary text-red-600" disabled={busy} onClick={()=>void removeDelegate(d.user_id)}><Trash2 size={15}/>إلغاء الصلاحيات</button></div>)}{!delegates.length&&<p className="text-sm text-slate-400 py-3">لا يوجد مديرون مفوضون حالياً.</p>}</div>
  </section>}
  {!isSuperAdmin&&!canChannels&&!canCompanies&&!canIntegrations&&<div className="panel p-6 text-center text-slate-600">لا توجد صلاحيات إدارية مفعلة لهذا الحساب. تواصل مع المدير الأعلى.</div>}
  {canCompanies&&<section className="panel p-5 space-y-4">
   <div className="flex items-center justify-between gap-3"><div><h3 className="font-black">دليل الشركات</h3><p className="text-xs text-slate-500 mt-1">نظرة مركزية على مساحات العمل وأعضائها وقنواتها</p></div><span className="pill">{companies.length} شركة</span></div>
   {companies.length?<div className="overflow-x-auto"><table className="w-full text-sm text-right"><thead><tr className="text-xs text-slate-400 border-b border-slate-100"><th className="py-3 px-2">الشركة</th><th className="py-3 px-2">الأعضاء</th><th className="py-3 px-2">القنوات</th><th className="py-3 px-2">العملة</th><th className="py-3 px-2">الحالة</th></tr></thead><tbody>{companies.map(c=><tr key={c.id} className="border-b border-slate-50"><td className="py-3 px-2"><div className="font-bold">{c.name}</div><div className="text-[11px] text-slate-400" dir="ltr">{c.slug}</div></td><td className="py-3 px-2 tabular-nums">{c.member_count}</td><td className="py-3 px-2 tabular-nums">{c.channel_count}</td><td className="py-3 px-2">{c.currency_code}</td><td className="py-3 px-2"><span className={c.is_active?"pill-green":"pill"}>{c.is_active?"نشطة":"موقوفة"}</span></td></tr>)}</tbody></table></div>:<p className="text-sm text-slate-500">لا توجد شركات ظاهرة أو لم تُطبق ترقية قاعدة البيانات بعد.</p>}
  </section>}
  {canIntegrations&&<section className="panel p-5 space-y-4">
   <div className="flex items-center justify-between gap-3"><div><h3 className="font-black">بوت Telegram المركزي</h3><p className="text-xs text-slate-500 mt-1">إعداد واحد لجميع شركات Sello؛ لا تنشئ بوتاً لكل شركة.</p></div><span className={centralStatus?.configured?"pill-green":"pill"}>{centralStatus?.configured?"تم حفظ بيانات البوت":"غير مهيأ"}</span></div>
   {centralStatus?.bot_username&&<div className="rounded-xl bg-sky-50 text-sky-800 p-3 text-sm">البوت المرتبط: <b dir="ltr">@{centralStatus.bot_username}</b> · يتم توجيه العملاء حسب رابط الشركة.</div>}
   <div className="grid sm:grid-cols-2 gap-3"><div><label className="label">Bot Token من BotFather</label><input type="password" className="field mt-1" dir="ltr" autoComplete="new-password" value={centralTelegram.bot_token} onChange={e=>setCentralTelegram(v=>({...v,bot_token:e.target.value}))} placeholder="123456:ABC..."/></div><div><label className="label">Webhook Secret Token</label><input type="password" className="field mt-1" dir="ltr" autoComplete="new-password" value={centralTelegram.webhook_secret} onChange={e=>setCentralTelegram(v=>({...v,webhook_secret:e.target.value}))} placeholder="سر عشوائي طويل"/></div></div>
   <button className="btn-primary" disabled={busy||!centralTelegram.bot_token||!centralTelegram.webhook_secret} onClick={()=>void saveCentralTelegram()}><Send size={16}/>حفظ وربط البوت المركزي</button>
   <p className="text-xs text-slate-400">يُحفظ الرمز في مخطط قاعدة بيانات خاص ولا يُعاد إلى المتصفح. استخدم Secret Token عشوائياً بطول 16 حرفاً على الأقل.</p>
  </section>}
  {canChannels&&<section className="panel p-5 space-y-3"><h3 className="font-bold">شركات Telegram المرتبطة</h3>{telegramChannels.length?telegramChannels.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3"><div><b>{c.tenants?.name||c.display_name||"شركة"}</b><div className="text-xs text-slate-500">{c.connection_status}</div></div>{centralStatus?.bot_username&&c.telegram_start_key?<a className="text-sm text-sky-700 underline break-all" href={"https://t.me/"+centralStatus.bot_username+"?start="+c.telegram_start_key} target="_blank" rel="noreferrer">فتح رابط الشركة</a>:<span className="text-xs text-slate-400">الرابط سيظهر بعد حفظ إعدادات الشركة</span>}</div>):<p className="text-sm text-slate-500">لا توجد قنوات Telegram للشركات حتى الآن.</p>}</section>}

  {error&&<div className="rounded-xl bg-red-50 text-red-700 p-3 text-sm flex gap-2"><AlertCircle size={16}/>{error}</div>}
  {!error&&!channels.length&&!busy&&<div className="panel p-8 text-center text-slate-500">لا توجد قنوات مسجلة بعد.</div>}
  {canChannels&&grouped.map(c=><section key={c.id} className="panel p-4 sm:p-5 space-y-3">
   <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-xl bg-slate-100 grid place-items-center">{c.platform==="whatsapp"?<Building2/>:<Mail/>}</div><div><b>{c.tenants?.name||"شركة" } · {c.platform==="whatsapp"?"واتساب":"البريد الإلكتروني"}</b><div className="text-xs text-slate-500 mt-1">{c.display_name||"بدون اسم"} · {c.onboarding_status}</div></div></div><span className={c.is_active?"pill-green":"pill"}>{c.connection_status}</span></div>
   {c.platform==="whatsapp"?<><div className="grid sm:grid-cols-2 gap-3"><div><label className="label">Phone Number ID من Meta</label><input className="field mt-1" dir="ltr" value={(ids[c.id]?.phone_number_id??c.phone_number_id) || ""} onChange={e=>setIds(v=>({...v,[c.id]:{phone_number_id:e.target.value,waba_id:v[c.id]?.waba_id??c.waba_id??"",access_token:v[c.id]?.access_token||"",verify_token:v[c.id]?.verify_token||""}}))}/></div><div><label className="label">WhatsApp Business Account ID</label><input className="field mt-1" dir="ltr" value={(ids[c.id]?.waba_id??c.waba_id)||""} onChange={e=>setIds(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id??c.phone_number_id??"",waba_id:e.target.value,access_token:v[c.id]?.access_token||"",verify_token:v[c.id]?.verify_token||""}}))}/></div></div><div className="grid sm:grid-cols-2 gap-3"><div><label className="label">Meta Permanent Access Token</label><input type="password" className="field mt-1" dir="ltr" value={ids[c.id]?.access_token||""} onChange={e=>setIds(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id??c.phone_number_id??"",waba_id:v[c.id]?.waba_id??c.waba_id??"",access_token:e.target.value,verify_token:v[c.id]?.verify_token||""}}))}/></div><div><label className="label">Webhook Verify Token</label><input type="password" className="field mt-1" dir="ltr" value={ids[c.id]?.verify_token||""} onChange={e=>setIds(v=>({...v,[c.id]:{phone_number_id:v[c.id]?.phone_number_id??c.phone_number_id??"",waba_id:v[c.id]?.waba_id??c.waba_id??"",access_token:v[c.id]?.access_token||"",verify_token:e.target.value}}))}/></div></div><div className="rounded-xl bg-slate-50 p-3 text-sm"><div className="flex gap-2 items-center"><Clock3 size={15}/>رقم العميل: <b dir="ltr">{c.pending_phone||"لم يحدد"}</b></div><div className="text-xs text-slate-500 mt-1">الرقم المعتمد: {c.display_phone||"بانتظار الاعتماد"} · {c.otp_sent_at?"آخر إرسال: "+new Date(c.otp_sent_at).toLocaleString():"لم يرسل رمز"}</div></div><button className="btn-primary" disabled={busy||!(ids[c.id]?.phone_number_id||c.phone_number_id)||!ids[c.id]?.access_token||!ids[c.id]?.verify_token} onClick={()=>void requestOtp(c)}><Send size={16}/>اعتماد بيانات Meta وإرسال رمز SMS</button></>:<><div><label className="label">عنوان المرسل المعتمد في Resend</label><input type="email" className="field mt-1" dir="ltr" value={(email[c.id]?.email_address??c.email_address)||""} onChange={e=>setEmail(v=>({...v,[c.id]:{email_address:e.target.value,api_key:v[c.id]?.api_key||"",webhook_secret:v[c.id]?.webhook_secret||""}}))}/></div><div><label className="label">Resend API Key</label><input type="password" className="field mt-1" dir="ltr" value={email[c.id]?.api_key||""} onChange={e=>setEmail(v=>({...v,[c.id]:{email_address:v[c.id]?.email_address??c.email_address??"",api_key:e.target.value,webhook_secret:v[c.id]?.webhook_secret||""}}))} placeholder="re_..."/></div><div><label className="label">Resend Webhook Signing Secret (whsec_...)</label><input type="password" className="field mt-1" dir="ltr" value={email[c.id]?.webhook_secret||""} onChange={e=>setEmail(v=>({...v,[c.id]:{email_address:v[c.id]?.email_address??c.email_address??"",api_key:v[c.id]?.api_key||"",webhook_secret:e.target.value}}))}/></div><button className="btn-primary" disabled={busy} onClick={()=>void saveEmail(c)}><Mail size={16}/>حفظ أسرار البريد وتفعيله</button></>}
  </section>)}
 </div>;
}