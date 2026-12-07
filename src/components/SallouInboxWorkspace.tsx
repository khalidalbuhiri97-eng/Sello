import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {getFunctionErrorMessage} from "../lib/functionError";
import {Mail,MessageCircle,Send,Settings,ArrowLeft,CheckCircle2,Clock3,ShieldCheck,Paperclip,RefreshCw,Menu,UserRound,Bot,Hand,Power,Save,AlertCircle,ExternalLink,UserPlus,X,Inbox,Trash2} from "lucide-react";

type ChannelPlatform="whatsapp"|"telegram"|"email";
type Platform="all"|ChannelPlatform;
type Channel=any;
type Conversation=any;
const channelMeta:Record<ChannelPlatform,{label:string;icon:any;color:string}>={
 whatsapp:{label:"واتساب",icon:MessageCircle,color:"text-emerald-700"},
 telegram:{label:"تيليجرام",icon:Send,color:"text-sky-600"},
 email:{label:"البريد الإلكتروني",icon:Mail,color:"text-violet-600"}
};
const SUPABASE_URL=String(import.meta.env.VITE_SUPABASE_URL||"").replace(/\/$/,"");

export function SallouInboxWorkspace({supabase,tenantId,tenantName}:{supabase:any;tenantId:string;tenantName:string}){
 const [platform,setPlatform]=useState<Platform>(()=>{try{return (localStorage.getItem("sello-inbox-filter:"+tenantId) as Platform)||"all";}catch{return "all";}});
 const [mode,setMode]=useState<"chat"|"setup">("chat");
 const [settingsOpen,setSettingsOpen]=useState(false);
 const [realtimeStatus,setRealtimeStatus]=useState("CONNECTING");
 const realtimeStatusRef=useRef(realtimeStatus);
 useEffect(()=>{realtimeStatusRef.current=realtimeStatus;},[realtimeStatus]);
 const messagesEndRef=useRef<HTMLDivElement|null>(null);
 const [channels,setChannels]=useState<Channel[]>([]);
 const [conversations,setConversations]=useState<Conversation[]>([]);
 const [selected,setSelected]=useState<Conversation|null>(null);
 const selectedIdRef=useRef<string|null>(null);
 selectedIdRef.current=selected?.id||null;
 const [messages,setMessages]=useState<any[]>([]);
 const [draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [code,setCode]=useState("");
 const [registrationPin,setRegistrationPin]=useState("");
 const [form,setForm]=useState({pending_phone:"",display_name:"",avatar_url:"",channel_bio:"",email_address:"",phone_number_id:"",waba_id:"",telegram_welcome_message:""});
 const [search,setSearch]=useState("");
 const [addLeadOpen,setAddLeadOpen]=useState(false);
 const [newLead,setNewLead]=useState({full_name:"",phone_e164:"",email:""});
 const channel=platform==="all"?null:channels.find(c=>c.platform===platform)||null;
 const platformMeta=platform==="all"?{label:"كل القنوات",icon:Inbox,color:"text-slate-700"}:channelMeta[platform];
 const selectedPlatform=((selected?.channel_type||selected?.channel||platform) as ChannelPlatform);
 const selectedMeta=channelMeta[selectedPlatform]||channelMeta.whatsapp;
 const inboxStorageKey="sello-inbox:"+tenantId+":"+platform;
 const telegramUsername=String(channel?.telegram_bot_username||channel?.bot_username||"").replace(/^@/,"");
 const telegramUrl=String(channel?.telegram_deep_link||(telegramUsername&&channel?.telegram_start_key?"https://t.me/"+telegramUsername+"?start="+channel.telegram_start_key:""));
 const reloadChannels=useCallback(async()=>{
  const ensured=await supabase.rpc("ensure_tenant_default_channels",{p_tenant_id:tenantId});
  if(ensured.error)throw ensured.error;
  const result=await supabase.from("tenant_channels").select("id,tenant_id,platform,display_name,pending_phone,display_phone,phone_number_id,waba_id,avatar_url,channel_bio,email_address,telegram_bot_username,telegram_start_key,telegram_deep_link,telegram_welcome_message,bot_username,onboarding_status,connection_status,is_active,otp_sent_at,verified_at").eq("tenant_id",tenantId).order("platform");
  if(result.error)throw result.error;
  setChannels(result.data||[]);
 },[supabase,tenantId]);
 const reloadConversations=useCallback(async()=>{
  const base=supabase.from("conversations").select("id,tenant_id,lead_id,channel_type,tenant_channel_id,customer_external_id,last_message_at,last_inbound_at,auto_reply_enabled,is_human_takeover,status,lead:leads(id,full_name,phone_e164,email,username,external_customer_id)").eq("tenant_id",tenantId);
  const scoped=platform==="all"?base:base.eq("channel_type",platform);
  const result=await scoped.eq("status","open").order("last_message_at",{ascending:false,nullsFirst:false});
  if(result.error)throw result.error;
  const rows=(result.data||[]).filter((row:any)=>row.tenant_id===tenantId);
  setConversations(rows);
  setSelected((current:Conversation|null)=>{
   if(current&&current.tenant_id===tenantId)return rows.find((x:any)=>x.id===current.id)||null;
   const savedId=localStorage.getItem(inboxStorageKey);
   return savedId?rows.find((x:any)=>x.id===savedId)||null:null;
  });
 },[supabase,tenantId,platform,inboxStorageKey]);
 const reloadMessages=useCallback(async(id:string)=>{
  const result=await supabase.from("messages").select("id,body,direction,sender_type,sender_mode,created_at,status,message_category,billed_cost,currency_code,media_url").eq("tenant_id",tenantId).eq("conversation_id",id).order("created_at",{ascending:true}).limit(250);
  if(result.error)throw result.error;
  setMessages(result.data||[]);
 },[supabase,tenantId]);
 useEffect(()=>{setError("");void reloadChannels().catch(e=>setError(e.message||"تعذر تحميل القنوات"));},[reloadChannels]);
 useEffect(()=>{setSelected(null);setMessages([]);void reloadConversations().catch(e=>setError(e.message||"تعذر تحميل المحادثات"));},[platform,tenantId]);
 useEffect(()=>{if(selected)void reloadMessages(selected.id).catch(e=>setError(e.message||"تعذر تحميل الرسائل"));},[selected?.id,reloadMessages]);
 useEffect(()=>{
  let alive=true;
  const realtime=supabase.channel("sello-inbox:"+tenantId+":"+platform)
   .on("postgres_changes",{event:"*",schema:"public",table:"messages",filter:"tenant_id=eq."+tenantId},(payload:any)=>{
    if(!alive)return;
    const row=payload.new||payload.old;
    if(row?.tenant_id!==tenantId)return;
    if(row?.conversation_id===selectedIdRef.current){
     if(payload.eventType==="DELETE")setMessages(current=>current.filter(m=>m.id!==row.id));
     else setMessages(current=>{
      const withoutPending=row.direction==="outbound"&&row.sender_mode==="manual"
       ?current.filter(m=>!(String(m.id).startsWith("pending-")&&m.body===row.body))
       :current;
      return withoutPending.some(m=>m.id===row.id)
       ?withoutPending.map(m=>m.id===row.id?{...m,...row}:m)
       :[...withoutPending,row].sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime());
     });
    }
    void reloadConversations().catch(e=>setError(e.message||"تعذر تحديث المحادثات"));
   })
   .on("postgres_changes",{event:"*",schema:"public",table:"conversations",filter:"tenant_id=eq."+tenantId},()=>{
    if(!alive)return;
    void reloadConversations().catch(e=>setError(e.message||"تعذر تحديث المحادثات"));
   })
   .on("postgres_changes",{event:"*",schema:"public",table:"tenant_channels",filter:"tenant_id=eq."+tenantId},()=>{
    if(!alive)return;
    void reloadChannels().catch(e=>setError(e.message||"تعذر تحديث القنوات"));
   })
   .on("postgres_changes",{event:"*",schema:"public",table:"leads",filter:"tenant_id=eq."+tenantId},()=>{
    if(!alive)return;
    void reloadConversations().catch(e=>setError(e.message||"تعذر مزامنة بيانات العملاء"));
   })
   .subscribe((status:string,err:any)=>{
    if(!alive)return;
    setRealtimeStatus(status);
    if(status==="SUBSCRIBED"){
     setError(current=>current==="تعذر الاتصال بالتحديثات الفورية"?"":current);
     void reloadConversations().catch(e=>setError(e.message||"تعذر تحديث المحادثات"));
     const activeId=selectedIdRef.current;
     if(activeId)void reloadMessages(activeId).catch(e=>setError(e.message||"تعذر تحميل الرسائل"));
     void reloadChannels().catch(e=>setError(e.message||"تعذر تحديث القنوات"));
    }else if(status==="CLOSED"||String(err?.message||"").includes("1006")){
     // Mobile networks and browser backgrounding can close Realtime sockets abnormally.
     // Do not surface the raw transport code; the polling fallback below keeps the inbox synchronized.
     setError(current=>/socket closed|1006|تعذر الاتصال بالتحديثات الفورية/i.test(current)?"":current);
    }else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"){
     setError("انقطع الاتصال الفوري مؤقتاً؛ سيستمر صندوق المحادثات بالتحديث تلقائياً.");
    }
   });
  return()=>{alive=false;void supabase.removeChannel(realtime);};
 },[supabase,tenantId,platform,reloadConversations,reloadMessages,reloadChannels]);
 // Keep the inbox usable when a mobile network drops the Realtime WebSocket (for example close code 1006).
 // Realtime reconnects itself; this lightweight fallback catches missed events and refreshes on resume.
 useEffect(()=>{
  let active=true;
  const syncVisible=async()=>{
   if(!active||document.visibilityState==="hidden")return;
   try{
    await Promise.all([
     reloadConversations(),
     selectedIdRef.current?reloadMessages(selectedIdRef.current):Promise.resolve(),
     reloadChannels()
    ]);
   }catch(e){
    if(active)setError(e instanceof Error?e.message:"تعذرت مزامنة صندوق المحادثات.");
   }
  };
  const onOnline=()=>{setRealtimeStatus("CONNECTING");void syncVisible();};
  const onVisibility=()=>{if(document.visibilityState==="visible")void syncVisible();};
  const fallback=window.setInterval(()=>{
   if(realtimeStatusRef.current!=="SUBSCRIBED")void syncVisible();
  },15000);
  window.addEventListener("online",onOnline);
  document.addEventListener("visibilitychange",onVisibility);
  return()=>{
   active=false;
   window.clearInterval(fallback);
   window.removeEventListener("online",onOnline);
   document.removeEventListener("visibilitychange",onVisibility);
  };
 },[reloadConversations,reloadMessages,reloadChannels]);
 useEffect(()=>{messagesEndRef.current?.scrollIntoView({behavior:"smooth",block:"end"});},[messages]);
 useEffect(()=>{
  if(!channel)return;
  setForm(v=>({...v,pending_phone:channel.pending_phone||"",display_name:channel.display_name||tenantName,avatar_url:channel.avatar_url||"",channel_bio:channel.channel_bio||"",email_address:channel.email_address||"",phone_number_id:channel.phone_number_id||"",waba_id:channel.waba_id||"",telegram_welcome_message:channel.telegram_welcome_message||""}));
 },[channel?.id]);
 const choosePlatform=(next:Platform)=>{
  setPlatform(next);setError("");setNotice("");setSelected(null);setMessages([]);
  localStorage.setItem("sello-inbox-filter:"+tenantId,next);
  if(next==="all"){setMode("chat");return;}
  // Channel configuration lives in the dedicated "قنوات شركتك" screen.
  setMode("chat");
 };
 const filtered=useMemo(()=>conversations.filter(c=>{
  const l=c.lead||{};const hay=[l.full_name,l.phone_e164,l.email,l.username,c.customer_external_id].join(" ").toLowerCase();
  return hay.includes(search.toLowerCase());
 }),[conversations,search]);
 const saveSetup=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(platform==="whatsapp"){
    const {data,error}=await supabase.rpc("submit_channel_setup_for_approval",{p_tenant_id:tenantId,p_platform:"whatsapp",p_pending_phone:form.pending_phone,p_display_name:form.display_name,p_avatar_url:form.avatar_url,p_channel_bio:form.channel_bio,p_email_address:null});
    if(error)throw error;
    setNotice("تم إرسال بيانات واتساب إلى لوحة مدير النظام. ستظهر حالة الاعتماد هنا بعد إرسال رمز Meta.");
   }else if(platform==="telegram"){
    const {error}=await supabase.rpc("upsert_tenant_telegram_channel",{p_tenant_id:tenantId,p_display_name:form.display_name,p_welcome_message:form.telegram_welcome_message,p_avatar_url:form.avatar_url});
    if(error)throw error;
    setNotice("تم إنشاء قناة الشركة وحفظ مفتاح التعرف ورابط Telegram في سجل الشركة. سيكتمل الرابط تلقائياً عند ربط البوت المركزي إذا لم يكن مربوطاً بعد.");
   }else{
    const {error}=await supabase.rpc("submit_channel_setup_for_approval",{p_tenant_id:tenantId,p_platform:"email",p_pending_phone:null,p_display_name:form.display_name,p_avatar_url:form.avatar_url,p_channel_bio:form.channel_bio,p_email_address:form.email_address});
    if(error)throw error;
    setNotice("تم حفظ عنوان البريد. يحتاج تفعيل مزود الإرسال من مدير المنصة قبل استقبال الرسائل وإرسالها.");
   }
   await reloadChannels();
   setMode("chat");
  }catch(e){setError(e instanceof Error?e.message:"تعذر حفظ إعدادات القناة.");}
  finally{setBusy(false);}
 };
 const verifyWhatsApp=async(e:React.FormEvent)=>{
  e.preventDefault();if(!channel)return;setBusy(true);setError("");setNotice("");
  try{
   const {data,error}=await supabase.functions.invoke("admin-meta-otp",{body:{action:"verify_otp",tenant_id:tenantId,channel_id:channel.id,code,registration_pin:registrationPin}});
   if(error)throw new Error(await getFunctionErrorMessage(error,"فشل التحقق من رقم واتساب."));
   if(data?.error)throw new Error(data.error);
   setCode("");setRegistrationPin("");setNotice(data.message||"تم اعتماد واتساب.");await reloadChannels();setMode("chat");
  }catch(e){setError(e instanceof Error?e.message:"تعذر التحقق من الرقم.");}
  finally{setBusy(false);}
 };
 const send=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(!selected||selected.tenant_id!==tenantId||!draft.trim())return;
  const body=draft.trim();
  const optimisticId="pending-"+(crypto.randomUUID?.()||Date.now().toString(36));
  setBusy(true);setError("");setDraft("");
  setMessages(current=>[...current,{id:optimisticId,body,direction:"outbound",sender_type:"human",sender_mode:"manual",created_at:new Date().toISOString(),status:"sending",billed_cost:0,currency_code:""}]);
  try{
   const {data,error}=await supabase.functions.invoke("send-manual-reply",{body:{tenant_id:tenantId,conversation_id:selected.id,message:body}});
   if(error)throw new Error(await getFunctionErrorMessage(error,"تعذر إرسال الرسالة."));
   if(data?.error)throw new Error(data.error);
   setMessages(current=>current.filter(m=>m.id!==optimisticId));
   await Promise.all([reloadMessages(selected.id),reloadConversations()]);
  }catch(e){
   setMessages(current=>current.filter(m=>m.id!==optimisticId));
   setDraft(body);
   setError(e instanceof Error?e.message:"تعذر إرسال الرد.");
  }finally{setBusy(false);}
 };
 const createLead=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   const {error}=await supabase.from("leads").insert({tenant_id:tenantId,full_name:newLead.full_name.trim()||null,phone_e164:newLead.phone_e164.trim(),email:newLead.email.trim()||null,source:"manual"});
   if(error)throw error;
   setNewLead({full_name:"",phone_e164:"",email:""});setAddLeadOpen(false);setNotice("تمت إضافة العميل إلى سجل الشركة. يمكنه بدء محادثة Telegram من رابط البوت الخاص بالشركة.");
  }catch(e){setError(e instanceof Error?e.message:"تعذرت إضافة العميل.");}
  finally{setBusy(false);}
 };
 const toggleAuto=async()=>{
  if(!selected)return;setBusy(true);setError("");
  const next=selected.auto_reply_enabled===false;
  const {error}=await supabase.from("conversations").update({auto_reply_enabled:next}).eq("id",selected.id).eq("tenant_id",tenantId);
  if(error)setError(error.message);else{setNotice(next?"تم تشغيل الرد الذكي؛ وسيظل وضع الموظف كما هو.":"تم إيقاف الرد الذكي؛ ويمكن للموظف متابعة المحادثة.");setSettingsOpen(false);await reloadConversations();}
  setBusy(false);
 };
 const toggleConversationParticipation=async()=>{
  if(!selected)return;setBusy(true);setError("");setNotice("");
  const entering=!selected.is_human_takeover;
  const user=await supabase.auth.getUser();
  if(user.error){setError(user.error.message);setBusy(false);return;}
  const {error}=await supabase.from("conversations").update({
   is_human_takeover:entering,
   takeover_by:entering?user.data.user?.id||null:null,
   takeover_at:entering?new Date().toISOString():null
  }).eq("id",selected.id).eq("tenant_id",tenantId);
  if(error)setError(error.message);
  else{
   setNotice(entering?"أنت الآن مشارك في المحادثة. سيواصل Gemini قراءة السياق والرد معك دون توقف.":"أنهيت مشاركة الموظف؛ وسيواصل Gemini الرد تلقائياً ما دام مفعلاً.");
   await reloadConversations();
  }
  setBusy(false);
 };
 const closeConversation=async()=>{
  if(!selected)return;setBusy(true);setError("");
  const {error}=await supabase.from("conversations").update({status:"closed"}).eq("id",selected.id).eq("tenant_id",tenantId);
  if(error)setError(error.message);else{setNotice("تم إغلاق المحادثة وحفظ سجلها.");setSelected(null);setMessages([]);setSettingsOpen(false);localStorage.removeItem(inboxStorageKey);await reloadConversations();}
  setBusy(false);
 };
 const deleteConversation=async()=>{
  if(!selected||selected.tenant_id!==tenantId)return;
  if(!window.confirm("هل تريد حذف هذه المحادثة نهائياً؟ سيتم حذف جميع رسائلها، مع الاحتفاظ ببيانات العميل."))return;
  setBusy(true);setError("");setNotice("");
  const conversationId=selected.id;
  const {error}=await supabase.from("conversations").delete().eq("id",conversationId).eq("tenant_id",tenantId);
  if(error)setError(error.message);
  else{
   setNotice("تم حذف المحادثة ورسائلها نهائياً، مع الاحتفاظ ببيانات العميل.");
   setSelected(null);setMessages([]);setSettingsOpen(false);localStorage.removeItem(inboxStorageKey);
   await reloadConversations();
  }
  setBusy(false);
 };
 const deleteCustomer=async()=>{
  if(!selected||selected.tenant_id!==tenantId||!selected.lead?.id)return;
  if(!window.confirm("تحذير: حذف العميل نهائياً سيحذف جميع محادثاته ورسائله وعروض الأسعار المرتبطة به من هذه الشركة. لا يمكن التراجع. هل تريد المتابعة؟"))return;
  setBusy(true);setError("");setNotice("");
  const leadId=selected.lead.id;
  const {error}=await supabase.from("leads").delete().eq("id",leadId).eq("tenant_id",tenantId);
  if(error)setError(error.message);
  else{
   setNotice("تم حذف العميل وجميع محادثاته ورسائله وعروض الأسعار المرتبطة به.");
   setSelected(null);setMessages([]);setSettingsOpen(false);localStorage.removeItem(inboxStorageKey);
   await reloadConversations();
  }
  setBusy(false);
 };
 const windowOpen=selected?.last_inbound_at?Date.now()-new Date(selected.last_inbound_at).getTime()<24*60*60*1000:false;
 useEffect(()=>{if(selected?.id)localStorage.setItem(inboxStorageKey,selected.id);},[selected?.id,inboxStorageKey]);
 return <div className={selected?"flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white":"space-y-4"} dir="rtl">
  {!selected&&<div className="rounded-2xl border border-slate-200 bg-white p-2 sm:p-3 shadow-sm">
   <div className="flex items-center justify-between gap-3 mb-2">
    <div><div className="text-xs text-slate-400">صندوق الوارد الموحد</div><h2 className="font-black text-lg">{tenantName}</h2></div>
   </div>
   <div className="grid grid-cols-4 gap-1">{(["all","whatsapp","telegram","email"] as Platform[]).map(p=>{const m=p==="all"?{label:"الكل",icon:Inbox,color:"text-slate-700"}:channelMeta[p],Icon=m.icon,c=p==="all"?null:channels.find(x=>x.platform===p);return <button key={p} onClick={()=>choosePlatform(p)} aria-label={m.label} title={m.label} className={"relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition "+(platform===p?"border-emerald-300 bg-emerald-50 shadow-sm":"border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50")}><Icon size={21} strokeWidth={2.2} className={m.color}/>{p!=="all"&&<span className={"absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white "+(c?.is_active?"bg-emerald-500":"bg-slate-300")}/>}<span className="sr-only">{m.label}</span></button>;})}</div>
   <div className="mt-2 flex items-center justify-between gap-2">
    <span className="text-[11px] text-slate-500">الاتصال الفوري: <b className={realtimeStatus==="SUBSCRIBED"?"text-emerald-700":"text-amber-700"}>{realtimeStatus==="SUBSCRIBED"?"متصل":"جارٍ الاتصال"}</b></span>

   </div>
  </div>}
  {notice&&<div className={"rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-800 p-3 text-sm flex gap-2 "+(selected?"mx-3 mt-2":"")}><CheckCircle2 size={17}/>{notice}</div>}
  {error&&<div className={"rounded-xl bg-red-50 border border-red-100 text-red-700 p-3 text-sm flex gap-2 "+(selected?"mx-3 mt-2":"")}><AlertCircle size={17}/>{error}</div>}
  {mode==="setup"?<section className="panel p-4 sm:p-6 space-y-4">
   <div className="flex items-center justify-between"><div><h3 className="font-black text-lg">إعداد {platformMeta.label}</h3><p className="text-xs text-slate-500 mt-1">تُحفظ بيانات الاعتماد الحساسة على الخادم ولا تُعرض مرة أخرى في الواجهة.</p></div><span className="pill">{channel?.onboarding_status||"draft"}</span></div>
   <form onSubmit={saveSetup} className="grid sm:grid-cols-2 gap-4">
    <div><label className="label">اسم العرض</label><input className="field mt-1" value={form.display_name} onChange={e=>setForm({...form,display_name:e.target.value})} placeholder={tenantName}/></div>
    <div><label className="label">{platform==="telegram"?"رابط شعار الشركة":"رابط الأيقونة أو الشعار"}</label><input className="field mt-1" dir="ltr" type="url" value={form.avatar_url} onChange={e=>setForm({...form,avatar_url:e.target.value})} placeholder="https://..."/></div>
    {platform==="telegram"?<div className="sm:col-span-2"><label className="label">رسالة الترحيب الخاصة بالشركة</label><textarea className="field mt-1 min-h-24" maxLength={1200} value={form.telegram_welcome_message} onChange={e=>setForm({...form,telegram_welcome_message:e.target.value})} placeholder="مرحباً بك في شركتنا، كيف يمكننا مساعدتك؟"/></div>:<div className="sm:col-span-2"><label className="label">نبذة القناة</label><textarea className="field mt-1 min-h-20" value={form.channel_bio} onChange={e=>setForm({...form,channel_bio:e.target.value})}/></div>}
    {platform==="whatsapp"&&<div className="sm:col-span-2"><label className="label">رقم الهاتف المراد اعتماده</label><input required className="field mt-1" dir="ltr" value={form.pending_phone} onChange={e=>setForm({...form,pending_phone:e.target.value})} placeholder="+967..."/></div>}
    {platform==="telegram"&&<div className="sm:col-span-2 rounded-xl border border-sky-100 bg-sky-50 p-3 text-sm text-sky-900 space-y-1"><b>البوت المركزي لمنصة Sello</b><p>لا تحتاج إلى إنشاء بوت أو إدخال اسم مستخدم أو Token أو Webhook Secret. مدير المنصة يربط بوتاً واحداً لجميع الشركات، ويُنشأ رابط مستقل لشركتك.</p><p className="text-xs text-sky-800">تظهر هوية شركتك في رسالة الترحيب ومحتوى المحادثة، بينما يظل مرسل Telegram هو البوت المركزي.</p></div>}
    {platform==="email"&&<div className="sm:col-span-2"><label className="label">عنوان البريد المراد ربطه</label><input required type="email" className="field mt-1" dir="ltr" value={form.email_address} onChange={e=>setForm({...form,email_address:e.target.value})} placeholder="support@example.com"/></div>}
    <button disabled={busy} className="btn-primary sm:col-span-2"><Save size={16}/>{busy?"جارٍ الحفظ...":"حفظ بيانات القناة"}</button>
   </form>
   {platform==="telegram"&&<div className="rounded-xl border border-slate-200 p-4 space-y-2"><div className="font-bold">رابط Telegram الخاص بشركتك</div>{telegramUrl?<><p className="text-sm text-slate-500">شارك هذا الرابط مع عملائك؛ يفتح البوت المركزي ويوجه المحادثة إلى صندوق وارد شركتك.</p><a className="block rounded-xl bg-slate-900 p-3 text-xs text-emerald-100 break-all" dir="ltr" href={telegramUrl} target="_blank" rel="noreferrer">{telegramUrl}</a></>:<p className="text-sm text-amber-700">سيظهر الرابط بعد إعداد البوت المركزي من مدير المنصة وحفظ إعدادات الشركة.</p>}</div>}
   {platform==="whatsapp"&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2"><div className="font-bold flex items-center gap-2"><Clock3 size={16}/>مسار الاعتماد</div><p className="text-sm text-slate-600">1. احفظ رقم الهاتف. 2. يراجع مدير المنصة الطلب ويربط معرّف Meta وWABA. 3. يرسل Meta رمز التحقق. 4. أدخل الرمز ورمز PIN الخاص بتسجيل Cloud API هنا.</p><div className="text-xs text-slate-500">الرقم المعتمد: <b dir="ltr">{channel?.display_phone||"لم يعتمد بعد"}</b></div>
    {channel?.onboarding_status==="admin_approved_otp_sent"&&<form onSubmit={verifyWhatsApp} className="grid sm:grid-cols-2 gap-3 pt-2"><div><label className="label">رمز Meta المرسل للهاتف</label><input required inputMode="numeric" maxLength={6} className="field mt-1" dir="ltr" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))}/></div><div><label className="label">PIN تسجيل واتساب (6 أرقام)</label><input required inputMode="numeric" maxLength={6} className="field mt-1" dir="ltr" value={registrationPin} onChange={e=>setRegistrationPin(e.target.value.replace(/\D/g,"").slice(0,6))}/></div><button disabled={busy} className="btn-primary sm:col-span-2"><ShieldCheck size={16}/>تحقق وتفعيل القناة</button></form>}
   </div>}
   {platform==="email"&&<div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-2"><p>بعد حفظ العنوان، يضيف مدير المنصة مفتاح Resend وسر توقيع Webhook من لوحة الإدارة.</p><div className="font-bold">Inbound Webhook URL</div><code dir="ltr" className="block break-all">{SUPABASE_URL+"/functions/v1/email-webhook"}</code><p>في Resend اربط حدث <b>email.received</b> بهذا الرابط واحفظ سر التوقيع الذي يبدأ بـ <b dir="ltr">whsec_</b> لدى مدير المنصة.</p></div>}
  </section>:<div className={selected?"grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-3 flex-1 min-h-0 h-full overflow-hidden":"grid lg:grid-cols-[320px_minmax(0,1fr)] gap-4 min-h-[min(72vh,720px)]"}>
   <section className={selected?"hidden lg:flex lg:flex-col panel overflow-hidden min-h-0":"panel overflow-hidden min-h-0"}>
    <div className="p-3 border-b border-slate-100"><div className="font-bold">{platformMeta.label} · المحادثات</div><input className="field mt-2" placeholder="ابحث عن عميل..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
    <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
     {filtered.map(c=>{const lead=c.lead||{};const rowPlatform=(c.channel_type||c.channel) as ChannelPlatform;const rowMeta=channelMeta[rowPlatform]||channelMeta.whatsapp;const RowIcon=rowMeta.icon;return <button key={c.id} onClick={()=>setSelected(c)} className={"w-full p-3 text-right flex gap-3 hover:bg-slate-50 "+(selected?.id===c.id?"bg-emerald-50":"")}><div className="w-10 h-10 rounded-full bg-slate-100 grid place-items-center shrink-0"><RowIcon size={18} className={rowMeta.color}/></div><div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><b className="text-sm truncate">{lead.full_name||lead.email||lead.phone_e164||c.customer_external_id}</b><span className="text-[10px] text-slate-400">{c.last_message_at?new Date(c.last_message_at).toLocaleDateString():""}</span></div><div className="text-xs text-slate-500 truncate" dir="ltr">{lead.username?"@"+lead.username:lead.email||lead.phone_e164||c.customer_external_id}</div><div className="text-[10px] mt-1 text-slate-400 flex items-center gap-2"><span>{rowMeta.label}</span><span>·</span><span>{c.auto_reply_enabled===false?"رد يدوي":"رد آلي"}</span></div></div></button>;})}
     {!filtered.length&&<div className="p-8 text-center text-sm text-slate-400">لا توجد محادثات بعد في هذه القناة.</div>}
    </div>
   </section>
   <section className={"panel flex flex-col overflow-hidden min-w-0 "+(selected?"h-full min-h-0 rounded-2xl":"min-h-[540px]")}>
    {!selected?<div className="flex-1 grid place-items-center p-8 text-center text-slate-400"><div><MessageCircle size={38} className="mx-auto mb-3 opacity-40"/><b className="text-slate-600 block">اختر محادثة للبدء</b><p className="text-xs mt-1">ستظهر رسائل العملاء والردود هنا.</p></div></div>:<>
     <div className="shrink-0 p-3 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
      <div className="flex min-w-0 items-center gap-2">
       <button onClick={()=>{setSelected(null);setMessages([]);setSettingsOpen(false);localStorage.removeItem(inboxStorageKey);}} className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-slate-100 text-slate-700" aria-label="رجوع إلى المحادثات"><ArrowLeft size={21}/></button>
       <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700"><UserRound size={19}/></div>
       <div className="min-w-0"><b className="block truncate">{selected.lead?.full_name||selected.lead?.email||selected.customer_external_id}</b><span className="text-xs text-slate-400" dir="ltr">{selected.lead?.email||selected.lead?.phone_e164||selected.customer_external_id}</span></div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
       <span className={"hidden sm:inline-flex text-[10px] rounded-full px-2 py-1 "+(selectedPlatform!=="whatsapp"?"bg-slate-100 text-slate-600":windowOpen?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}>{selectedPlatform==="whatsapp"?(windowOpen?"نافذة 24 ساعة نشطة":"انتهت نافذة 24 ساعة"):selectedMeta.label}</span>
       <span className={"hidden sm:inline-flex items-center gap-1 text-[10px] rounded-full px-2 py-1 "+(realtimeStatus==="SUBSCRIBED"?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}><span className={"h-1.5 w-1.5 rounded-full "+(realtimeStatus==="SUBSCRIBED"?"bg-emerald-500":"bg-amber-500")}/>{realtimeStatus==="SUBSCRIBED"?"مباشر":"غير متصل"}</span>
       <button onClick={()=>void toggleConversationParticipation()} disabled={busy} className={"inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition disabled:opacity-50 "+(selected.is_human_takeover?"bg-emerald-700 text-white hover:bg-emerald-800":"bg-slate-900 text-white hover:bg-slate-800")} aria-label={selected.is_human_takeover?"إنهاء مشاركة الموظف":"دخول الموظف للمشاركة مع Gemini"}>
        {selected.is_human_takeover?<Bot size={16}/>:<Hand size={16}/>}
        <span>{selected.is_human_takeover?"إنهاء المشاركة":"مشاركة الموظف"}</span>
       </button>
       <button onClick={()=>setSettingsOpen(v=>!v)} className={"grid h-10 w-10 place-items-center rounded-full "+(settingsOpen?"bg-emerald-50 text-emerald-700":"hover:bg-slate-100 text-slate-600")} aria-label="إعدادات المحادثة"><Settings size={19}/></button>
      </div>
     </div>
     {settingsOpen&&<div className="shrink-0 border-b border-slate-100 bg-slate-50 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3"><div><b className="text-sm">إعدادات المحادثة</b><p className="text-xs text-slate-500 mt-1">Gemini يقرأ رسائل العميل وردود الموظف ويواصل المحادثة تلقائياً. مشاركة الموظف لا توقف الذكاء الاصطناعي.</p></div><button onClick={()=>setSettingsOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-slate-200" aria-label="إخفاء الإعدادات"><X size={17}/></button></div>
      <div className="flex flex-wrap gap-2">
       <button onClick={()=>void toggleAuto()} className="btn-secondary" disabled={busy}><Power size={15}/>{selected.auto_reply_enabled===false?"تشغيل Gemini":"إيقاف Gemini"}</button>
       <button onClick={()=>void closeConversation()} className="btn-secondary" disabled={busy}><X size={15}/>إغلاق المحادثة</button>
       <button onClick={()=>void deleteConversation()} className="btn-secondary text-red-700 border-red-200" disabled={busy}><Trash2 size={15}/>حذف المحادثة</button>
       {selected.lead?.id&&<button onClick={()=>void deleteCustomer()} className="btn-secondary text-red-700 border-red-300" disabled={busy}><UserRound size={15}/>حذف العميل نهائياً</button>}
      </div>
     </div>}
     <div className={"flex-1 min-h-0 overflow-y-auto p-4 space-y-3 "+(selectedPlatform==="whatsapp"?"bg-[#efeae2]":"bg-slate-50/70")}>
      {messages.map(m=><div key={m.id} className={"flex "+(m.direction==="outbound"?"justify-start":"justify-end")}><div className={"max-w-[88%] rounded-2xl p-3 shadow-sm "+(selectedPlatform==="whatsapp"?(m.direction==="outbound"?"bg-[#d9fdd3] text-slate-900 rounded-tr-md":"bg-white border border-slate-100 text-slate-900 rounded-tl-md"):(m.direction==="outbound"?"bg-white border border-slate-100":"bg-emerald-100 text-slate-900"))}><div className="flex items-center gap-2 text-[10px] opacity-60 mb-1">{m.direction==="outbound"?(m.sender_mode==="manual"?<Hand size={12}/>:<Bot size={12}/>):<UserRound size={12}/>}<span>{m.direction==="outbound"?(m.sender_mode==="manual"?"رد الموظف":m.sender_type==="ai"?"رد Gemini":"رد آلي"):"العميل"}</span><span>{m.status==="sending"?"جارٍ الإرسال":new Date(m.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</span></div><p className="text-sm whitespace-pre-wrap break-words">{m.body}</p>{m.direction==="outbound"&&Number(m.billed_cost)>0&&<div className="text-[10px] mt-2 opacity-60">التكلفة: {Number(m.billed_cost).toFixed(4)} {m.currency_code}</div>}</div></div>)}
      {!messages.length&&<div className="text-center text-xs text-slate-400 pt-10">لا توجد رسائل في هذه المحادثة.</div>}
      <div ref={messagesEndRef}/>
     </div>
     <form onSubmit={send} className="relative z-10 shrink-0 p-3 border-t border-slate-100 flex gap-2 bg-white pb-3"><input className="field flex-1" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="اكتب ردك للعميل..." maxLength={4000}/><button className="btn-primary" disabled={busy||!draft.trim()}><Send size={16}/><span className="hidden sm:inline">إرسال</span></button></form>
    </>}
   </section>
  </div>}
  {!selected&&<button type="button" onClick={()=>setAddLeadOpen(true)} className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-emerald-700 text-white shadow-xl shadow-emerald-900/20 transition hover:scale-105 hover:bg-emerald-800" title="إضافة عميل" aria-label="إضافة عميل"><UserPlus size={22}/></button>}
  {addLeadOpen && (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <form onSubmit={createLead} className="w-full max-w-md space-y-4 rounded-3xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-emerald-700">جهات الاتصال</p>
            <h3 className="mt-1 text-lg font-black">إضافة عميل جديد</h3>
          </div>
          <button
            type="button"
            onClick={() => setAddLeadOpen(false)}
            className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600"
            aria-label="إغلاق"
          >
            <X size={17} />
          </button>
        </div>
        <div>
          <label className="label">اسم العميل</label>
          <input
            className="field mt-1"
            value={newLead.full_name}
            onChange={(e) => setNewLead({ ...newLead, full_name: e.target.value })}
            placeholder="الاسم الكامل"
          />
        </div>
        <div>
          <label className="label">رقم الهاتف بصيغة دولية</label>
          <input
            required
            className="field mt-1"
            dir="ltr"
            value={newLead.phone_e164}
            onChange={(e) => setNewLead({ ...newLead, phone_e164: e.target.value })}
            placeholder="+967..."
          />
        </div>
        <div>
          <label className="label">البريد الإلكتروني (اختياري)</label>
          <input
            type="email"
            className="field mt-1"
            dir="ltr"
            value={newLead.email}
            onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
            placeholder="customer@example.com"
          />
        </div>
        <p className="text-xs leading-5 text-slate-500">
          تُضاف بيانات العميل إلى سجل الشركة. لا يبدأ البوت محادثة Telegram تلقائياً مع عميل لم يضغط Start.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setAddLeadOpen(false)} className="btn-secondary flex-1">
            إلغاء
          </button>
          <button disabled={busy || !newLead.phone_e164.trim()} className="btn-primary flex-1">
            <UserPlus size={16} />
            {busy ? "جارٍ الحفظ..." : "إضافة العميل"}
          </button>
        </div>
      </form>
    </div>
  )}
 </div>;
}
