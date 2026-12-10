import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Send, Plus, MessageCircle, Settings2, Link2, Loader2, Sparkles, Menu, X, ShieldCheck } from 'lucide-react';

type Props = { supabase: any; userId: string; email?: string; onSignOut: () => void };
type Profile = { user_id: string; display_name: string; assistant_name: string; public_handle: string | null; telegram_link_code: string; telegram_chat_id: string | null; telegram_private_bot_username?: string | null; telegram_private_deep_link?: string | null; telegram_private_is_active?: boolean; language: string; tone: string; memory_enabled: boolean; personal_instructions: string | null };
type Conversation = { id: string; title: string; channel: string; last_message_at: string | null };
type Message = { id: string; role: string; content: string; created_at: string };

export function PersonalAssistantWorkspace({ supabase, userId, email, onSignOut }: Props) {
  const [profile,setProfile]=useState<Profile|null>(null);
  const [conversations,setConversations]=useState<Conversation[]>([]);
  const [activeId,setActiveId]=useState<string|null>(null);
  const [messages,setMessages]=useState<Message[]>([]);
  const [draft,setDraft]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [notice,setNotice]=useState('');
  const [mobileHistoryOpen,setMobileHistoryOpen]=useState(false);
  const [telegramToken,setTelegramToken]=useState('');
  const [telegramBotLink,setTelegramBotLink]=useState('');
  const [telegramBusy,setTelegramBusy]=useState(false);
  const endRef=useRef<HTMLDivElement>(null);

  const load=useCallback(async()=>{
    setLoading(true);
    const [p,c]=await Promise.all([
      supabase.from('personal_assistant_profiles').select('*').eq('user_id',userId).maybeSingle(),
      supabase.from('personal_assistant_conversations').select('id,title,channel,last_message_at').eq('user_id',userId).order('last_message_at',{ascending:false})
    ]);
    if(p.error||c.error){setNotice(p.error?.message||c.error?.message||'تعذر تحميل المساعد الشخصي');setLoading(false);return;}
    setProfile(p.data);setConversations(c.data||[]);
    if(!activeId&&c.data?.[0])setActiveId(c.data[0].id);
    setLoading(false);
  },[supabase,userId,activeId]);

  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    if(!activeId){setMessages([]);return;}
    let alive=true;
    supabase.from('personal_assistant_messages').select('id,role,content,created_at').eq('user_id',userId).eq('conversation_id',activeId).order('created_at',{ascending:true})
      .then(({data,error}:any)=>{if(alive){if(error)setNotice(error.message);else setMessages(data||[]);}});
    const channel=supabase.channel('personal-chat-'+activeId).on('postgres_changes',{event:'INSERT',schema:'public',table:'personal_assistant_messages',filter:'conversation_id=eq.'+activeId},(payload:any)=>{
      if(alive)setMessages(prev=>prev.some(m=>m.id===payload.new.id)?prev:[...prev,payload.new as Message]);
    }).subscribe();
    return()=>{alive=false;supabase.removeChannel(channel);};
  },[supabase,userId,activeId]);
  useEffect(()=>{endRef.current?.scrollIntoView({behavior:'smooth'});},[messages]);

  const newConversation=async()=>{
    const {data,error}=await supabase.from('personal_assistant_conversations').insert({user_id:userId,title:'محادثة جديدة',channel:'web'}).select('id,title,channel,last_message_at').single();
    if(error){setNotice(error.message);return;}
    setConversations(prev=>[data,...prev]);setActiveId(data.id);setMessages([]);setMobileHistoryOpen(false);
  };
  const send=async(e?:React.FormEvent)=>{
    e?.preventDefault();const text=draft.trim();if(!text||busy)return;
    setBusy(true);setDraft('');setNotice('');
    try{
      let conversationId=activeId;
      if(!conversationId){
        const {data,error}=await supabase.from('personal_assistant_conversations').insert({user_id:userId,title:text.slice(0,60),channel:'web'}).select('id').single();
        if(error)throw error;conversationId=data.id;setActiveId(conversationId);
      }
      const {data,error}=await supabase.functions.invoke('personal-assistant-chat',{body:{conversation_id:conversationId,message:text}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      const {data:latestMessages,error:messagesError}=await supabase.from('personal_assistant_messages').select('id,role,content,created_at').eq('user_id',userId).eq('conversation_id',conversationId).order('created_at',{ascending:true});
      if(messagesError)throw messagesError;
      setMessages(latestMessages||[]);
      await load();
    }catch(err){setDraft(text);setNotice(err instanceof Error?err.message:'تعذر إرسال الرسالة.');}
    finally{setBusy(false);}
  };
  const activatePrivateTelegram=async()=>{
    if(!telegramToken.trim()||!telegramBotLink.trim()){setNotice('أدخل توكن البوت ورابطه معاً.');return;}
    setTelegramBusy(true);setNotice('');
    try{
      const {data,error}=await supabase.functions.invoke('personal-assistant-telegram',{body:{bot_token:telegramToken.trim(),bot_url:telegramBotLink.trim()}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      setTelegramToken('');setTelegramBotLink('');
      setProfile(prev=>prev?{...prev,telegram_private_bot_username:data.bot_username,telegram_private_deep_link:data.deep_link,telegram_private_is_active:true}:prev);
      setNotice(data.message||'تم تفعيل بوتك الشخصي تلقائياً.');
    }catch(e){setNotice(e instanceof Error?e.message:'تعذر تفعيل بوت Telegram الخاص.');}
    finally{setTelegramBusy(false);}
  };
  const checkPrivateTelegram=async()=>{
    setTelegramBusy(true);setNotice('');
    try{
      const {data,error}=await supabase.functions.invoke('personal-assistant-telegram',{body:{action:'sync'}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      const details=[data?.message,data?.pending_update_count?('رسائل معلقة: '+data.pending_update_count):'',data?.last_error_message?('آخر خطأ: '+data.last_error_message):''].filter(Boolean).join(' · ');
      setNotice(details||'تم فحص اتصال البوت بنجاح.');
    }catch(e){setNotice(e instanceof Error?e.message:'تعذر فحص اتصال بوت Telegram.');}
    finally{setTelegramBusy(false);}
  };
  const saveProfile=async(e:React.FormEvent)=>{
    e.preventDefault();if(!profile)return;
    const {error}=await supabase.from('personal_assistant_profiles').update({
      display_name:profile.display_name,assistant_name:profile.assistant_name,language:profile.language,tone:profile.tone,
      memory_enabled:profile.memory_enabled,personal_instructions:profile.personal_instructions
    }).eq('user_id',userId);
    setNotice(error?.message||'تم حفظ إعدادات المساعد الشخصي.');
  };

  if(loading)return <div className="min-h-[100dvh] grid place-items-center bg-slate-50"><Loader2 className="animate-spin text-blue-600"/></div>;
  if(!profile)return <div className="min-h-screen grid place-items-center p-6" dir="rtl"><div className="max-w-md panel p-6"><h2 className="text-xl font-bold">إعداد المساعد الشخصي</h2><p className="text-sm text-slate-500 mt-2">لم يكتمل ملف المساعد لهذا الحساب بعد. سجّل الخروج ثم الدخول مرة أخرى، أو تواصل مع الدعم.</p><button onClick={onSignOut} className="btn-primary mt-4">تسجيل الخروج</button></div></div>;

  const telegramUrl='https://t.me/CoS00bot?start='+profile.telegram_link_code;
  const conversationList=()=><div className="flex-1 overflow-y-auto px-2 py-2">{conversations.map(c=><button key={c.id} onClick={()=>{setActiveId(c.id);setMobileHistoryOpen(false);}} className={'w-full text-right p-3 rounded-xl mb-1 text-sm transition '+(activeId===c.id?'bg-blue-50 text-blue-800':'text-slate-600 hover:bg-slate-50')}><MessageCircle size={15} className="inline ml-2"/><span className="align-middle">{c.title||'محادثة جديدة'}</span></button>)}{!conversations.length&&<p className="px-3 py-6 text-center text-xs text-slate-400">لا توجد محادثات بعد. ابدأ محادثة جديدة.</p>}</div>;
  return <div className="h-[100dvh] min-h-[100dvh] bg-slate-50 flex overflow-hidden" dir="rtl">
    <aside className="hidden md:flex w-72 shrink-0 bg-white border-l border-slate-200 flex-col">
      <div className="p-5 border-b border-slate-100"><div className="flex items-center gap-3"><div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-700 grid place-items-center"><Bot/></div><div><div className="font-black">Sello Personal</div><div className="text-xs text-slate-400">مساعدك الشخصي</div></div></div></div>
      <button onClick={newConversation} className="m-4 btn-primary"><Plus size={17}/>محادثة جديدة</button>
      <div className="px-3 pb-1 text-xs font-bold text-slate-400">محادثاتك</div>
      {conversationList()}
      <div className="p-4 border-t border-slate-100"><div className="text-xs text-slate-400 mb-2 truncate">{email}</div><button onClick={onSignOut} className="text-sm text-rose-600 font-semibold">تسجيل الخروج</button></div>
    </aside>
    <main className="flex-1 min-w-0 flex flex-col h-screen">
      <header className="bg-white border-b border-slate-200 px-3 sm:px-5 py-3 flex items-center justify-between gap-2 shrink-0"><div className="flex items-center gap-2 min-w-0"><button type="button" onClick={()=>setMobileHistoryOpen(true)} className="btn-secondary !p-2 md:hidden" aria-label="فتح سجل المحادثات"><Menu size={18}/></button><div className="w-10 h-10 shrink-0 rounded-xl bg-blue-50 text-blue-700 grid place-items-center"><Sparkles/></div><div className="min-w-0"><div className="font-bold truncate">{profile.assistant_name||'مساعدي الشخصي'}</div><div className="text-xs text-slate-400 flex items-center gap-1"><ShieldCheck size={12}/> مساحة شخصية خاصة</div></div></div><div className="flex gap-2 shrink-0"><button onClick={()=>setSettingsOpen(v=>!v)} className="btn-secondary !px-3"><Settings2 size={17}/><span className="hidden sm:inline">الإعدادات</span></button><button onClick={newConversation} className="btn-primary !px-3"><Plus size={17}/><span className="hidden sm:inline">محادثة جديدة</span></button></div></header>
      {settingsOpen&&<form onSubmit={saveProfile} className="bg-white border-b border-slate-200 p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[55dvh] overflow-y-auto shrink-0">
        <label className="text-sm">اسمك<input className="field mt-1" value={profile.display_name||''} onChange={e=>setProfile({...profile,display_name:e.target.value})}/></label>
        <label className="text-sm">اسم المساعد<input className="field mt-1" value={profile.assistant_name||''} onChange={e=>setProfile({...profile,assistant_name:e.target.value})}/></label>
        <label className="text-sm">اللغة<select className="field mt-1" value={profile.language} onChange={e=>setProfile({...profile,language:e.target.value})}><option value="ar">العربية</option><option value="en">English</option><option value="auto">تلقائي</option></select></label>
        <label className="text-sm">أسلوب الحديث<select className="field mt-1" value={profile.tone} onChange={e=>setProfile({...profile,tone:e.target.value})}><option value="friendly">ودود</option><option value="professional">احترافي</option><option value="concise">مختصر</option><option value="formal">رسمي</option></select></label>
        <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={profile.memory_enabled} onChange={e=>setProfile({...profile,memory_enabled:e.target.checked})}/> تفعيل الذاكرة الشخصية</label>
        <label className="text-sm sm:col-span-2">تعليمات خاصة<textarea className="field mt-1" value={profile.personal_instructions||''} onChange={e=>setProfile({...profile,personal_instructions:e.target.value})} placeholder="كيف تفضل أن يساعدك؟"/></label>
        <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3"><button className="btn-primary">حفظ الإعدادات</button><a href={telegramUrl} target="_blank" rel="noreferrer" className="btn-secondary"><Link2 size={16}/>ربط عبر بوت Sello المركزي</a></div>
        <div className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 space-y-3">
          <div><div className="font-bold text-slate-900">تفعيل بوت Telegram خاص بك</div><p className="mt-1 text-xs leading-5 text-slate-600">أدخل توكن BotFather ورابط البوت المطابق. سيتحقق Sello منهما ويسجل Webhook تلقائياً دون تدخل مدير النظام.</p></div>
          <label className="block text-sm">توكن البوت<input type="password" autoComplete="new-password" dir="ltr" className="field mt-1" value={telegramToken} onChange={e=>setTelegramToken(e.target.value)} placeholder="123456:ABC..."/></label>
          <label className="block text-sm">رابط البوت<input dir="ltr" className="field mt-1" value={telegramBotLink} onChange={e=>setTelegramBotLink(e.target.value)} placeholder="https://t.me/YourAssistantBot أو @YourAssistantBot"/></label>
          <button type="button" disabled={telegramBusy||!telegramToken.trim()||!telegramBotLink.trim()} onClick={()=>void activatePrivateTelegram()} className="btn-primary">{telegramBusy?'جارٍ التحقق وتفعيل البوت…':'تحقق وفعّل بوتي تلقائياً'}</button>
          {profile.telegram_private_is_active&&profile.telegram_private_deep_link&&<div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-3"><div><div className="text-sm font-bold text-emerald-800">البوت الشخصي متصل</div><a dir="ltr" className="mt-1 block break-all text-sm text-sky-700 underline" href={profile.telegram_private_deep_link} target="_blank" rel="noreferrer">{profile.telegram_private_deep_link}</a></div><button type="button" disabled={telegramBusy} onClick={()=>void checkPrivateTelegram()} className="btn-secondary w-full justify-center"><Loader2 size={15} className={telegramBusy?'animate-spin':''}/>{telegramBusy?'جارٍ فحص البوت وإصلاح الاتصال…':'فحص الاتصال وإصلاح Webhook'}</button></div>}
        </div>
      </form>}
      <section className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-7"><div className="max-w-3xl mx-auto space-y-4">
        {!messages.length&&<div className="text-center py-16"><div className="w-16 h-16 rounded-3xl bg-blue-50 text-blue-700 grid place-items-center mx-auto"><Bot size={30}/></div><h1 className="text-2xl font-black mt-5">مرحباً {profile.display_name||'بك'} 👋</h1><p className="text-slate-500 mt-2">أنا {profile.assistant_name||'مساعدك الشخصي'}، كيف أستطيع مساعدتك اليوم؟</p></div>}
        {messages.map(m=><div key={m.id} className={'flex '+(m.role==='user'?'justify-start':'justify-end')}><div className={'max-w-[88%] rounded-2xl px-4 py-3 whitespace-pre-wrap leading-7 '+(m.role==='user'?'bg-blue-600 text-white':'bg-white border border-slate-200 text-slate-800')}><div className="text-[10px] opacity-60 mb-1">{m.role==='user'?'أنت':profile.assistant_name}</div>{m.content}</div></div>)}
        {busy&&<div className="text-sm text-slate-400 flex items-center gap-2"><Loader2 size={15} className="animate-spin"/>يفكر ويرتب لك الإجابة...</div>}<div ref={endRef}/>
      </div></section>
      <form onSubmit={send} className="bg-white border-t border-slate-200 p-3 sm:p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shrink-0"><div className="max-w-3xl mx-auto flex items-end gap-2"><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}} rows={1} className="field flex-1 resize-none min-h-12 max-h-32" placeholder="اكتب ما تريد من مساعدك الشخصي..."/><button disabled={busy||!draft.trim()} className="btn-primary h-12 w-12 !p-0 justify-center"><Send size={18}/></button></div>{notice&&<p className="max-w-3xl mx-auto text-xs text-rose-600 mt-2">{notice}</p>}</form>
    </main>
    {mobileHistoryOpen&&<div className="fixed inset-0 z-50 flex md:hidden"><button className="absolute inset-0 bg-slate-950/40" onClick={()=>setMobileHistoryOpen(false)} aria-label="إغلاق سجل المحادثات"/><aside className="relative z-10 flex h-full w-[min(88vw,340px)] flex-col border-l border-slate-200 bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-slate-100 p-4"><div className="font-black">محادثات المساعد</div><button onClick={()=>setMobileHistoryOpen(false)} className="icon-btn" aria-label="إغلاق"><X size={18}/></button></div><button onClick={newConversation} className="btn-primary mx-4 mt-4"><Plus size={17}/>محادثة جديدة</button><div className="px-4 pt-4 text-xs font-bold text-slate-400">سجل المحادثات</div>{conversationList()}<div className="border-t border-slate-100 p-4"><div className="mb-2 truncate text-xs text-slate-400">{email}</div><button onClick={onSignOut} className="text-sm font-semibold text-rose-600">تسجيل الخروج</button></div></aside></div>}
  </div>;
}
