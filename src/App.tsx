import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownLeft, ArrowUpRight, Bot, Boxes, Building2, Check,
  ChevronDown, CircleDollarSign, CreditCard, FileSpreadsheet, FileText, BookOpen, Globe2, LayoutDashboard,
  Loader2, LogOut, Mail, MessageCircle, Package, Plus, RefreshCw, Search, Home, Menu,
  Send, Settings, ShieldCheck, Sparkles, Users, Wallet, X, Moon, Sun, PanelRightClose, PanelRightOpen, Store
} from 'lucide-react';
import { getSupabaseClient, supabaseEnvStatus } from './lib/supabase';
import { InvoiceAuditAndExportView } from './components/InvoiceAuditAndExportView';
import { QuotesScreen } from './components/QuotesScreen';
import { KnowledgeBaseScreen } from './components/KnowledgeBaseScreen';
import { SallouInboxWorkspace } from './components/SallouInboxWorkspace';
import { PlatformAdminPanel } from './components/PlatformAdminPanel';
import { DeveloperPortal } from './components/DeveloperPortal';
import { TenantChannelsHub } from './components/TenantChannelsHub';
import { CatalogAndDynamicFieldsManager } from './components/CatalogAndDynamicFieldsManager';
import { TeamMembersPanel } from './components/TeamMembersPanel';
import { CompanyIdentityPanel } from './components/CompanyIdentityPanel';
import { TelegramBotStudio } from './components/TelegramBotStudio';
import { TelegramMiniApp } from './components/TelegramMiniApp';
import { LegalPage } from './components/LegalPages';
import { PersonalAssistantWorkspace } from './components/PersonalAssistantWorkspace';
import { StoreHubPanel } from './components/StoreHubPanel';
import { StoreAssistantPanel } from './components/StoreAssistantPanel';
import { StoreManagementWorkspace } from './components/StoreManagementWorkspace';

type Tenant = { id:string; name:string; slug:string; currency_code:string; max_discount_percent:number; reply_style:string; custom_reply_instructions:string|null; is_active:boolean; industry?:string; tone?:string; payment_terms?:string; delivery_terms?:string; default_tax_percent?:number };
type Product = { id:string; tenant_id:string; name:string; sku:string|null; description:string|null; item_type:string; unit:string; unit_price:number; currency_code:string; is_available:boolean };
type Lead = { id:string; tenant_id:string; full_name:string|null; phone_e164:string; email:string|null; source:string; stage:string; notes:string|null; created_at:string };
type Conversation = { id:string; tenant_id:string; lead_id:string; status:string; is_human_takeover:boolean; last_message_at:string|null };
type Message = { id:string; body:string|null; direction:string; sender_type:string; created_at:string; status:string };
type Plan = { code:string; name_en:string; name_ar:string; monthly_price:number; currency_code:string; max_members:number; max_channels:number; monthly_ai_messages:number; features:Record<string,unknown> };
type Tab = 'store-dashboard'|'overview'|'conversations'|'whatsapp'|'telegram'|'email'|'bot-customize'|'channels'|'catalog'|'leads'|'settings'|'billing'|'invoices'|'quotes'|'knowledge'|'team'|'platform-admin'|'integrations'|'stores'|'store-assistant'|'privacy'|'terms'|'data-deletion';

const supabase = supabaseEnvStatus.isConfigured ? getSupabaseClient() : null;
const money = (n:number,c='SAR') => new Intl.NumberFormat(undefined,{style:'currency',currency:c,maximumFractionDigits:2}).format(Number(n||0));
const initials = (s:string) => s.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const slugify = (s:string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48) || 'workspace';

function AuthScreen() {
  const [mode,setMode]=useState<'signin'|'signup'|'reset'>('signin');
  const [accountType,setAccountType]=useState<'company'|'personal'>('company');
  const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [name,setName]=useState(''); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState('');
  const chooseMode=(next:'signin'|'signup'|'reset')=>{setMode(next);setNotice('');};
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault(); if(!supabase)return; setBusy(true);setNotice('');
    try {
      if(mode==='signup'){
        const {data,error}=await supabase.auth.signUp({email,password,options:{data:{full_name:name,account_type:accountType}}});
        if(error)throw error;
        setNotice(data.session?'تم إنشاء الحساب بنجاح.':'تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده ثم سجّل الدخول.');
      } else if(mode==='signin'){
        const {data,error}=await supabase.auth.signInWithPassword({email,password});
        if(error)throw error;
        const user=data.user;
        const metadataType=user?.app_metadata?.account_type||user?.user_metadata?.account_type;
        let hasPersonalProfile=false;
        if(user){
          const {data:profile}=await supabase.from('personal_assistant_profiles').select('user_id').eq('user_id',user.id).maybeSingle();
          hasPersonalProfile=!!profile;
        }
        const actualType=hasPersonalProfile||metadataType==='personal'?'personal':'company';
        if(actualType!==accountType){
          await supabase.auth.signOut();
          setNotice(actualType==='personal'?'هذا الحساب مسجل كمساعد شخصي. اختر «مساعد شخصي» لتسجيل الدخول.':'هذا الحساب تابع لنظام الشركات. اختر «نظام الشركات» لتسجيل الدخول.');
        }
      } else {
        const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin}); if(error)throw error;
        setNotice('أرسلنا رابط استعادة كلمة المرور إلى بريدك إذا كان الحساب موجوداً.');
      }
    } catch(err){setNotice(err instanceof Error?err.message:'تعذر إكمال العملية.');}
    finally{setBusy(false);}
  };
  const accountChoice=(type:'company'|'personal')=>{
    const selected=accountType===type;
    return <button type="button" onClick={()=>setAccountType(type)} aria-pressed={selected}
      className={'group rounded-2xl border p-4 text-right transition-all '+(selected?(type==='company'?'border-emerald-500 bg-emerald-50 shadow-sm ring-2 ring-emerald-100':'border-blue-500 bg-blue-50 shadow-sm ring-2 ring-blue-100'):'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50')}>
      <span className={'mb-3 grid h-10 w-10 place-items-center rounded-xl '+(type==='company'?'bg-emerald-100 text-emerald-700':'bg-blue-100 text-blue-700')}>{type==='company'?<Building2 size={21}/>:<Bot size={21}/>}</span>
      <span className="block font-bold text-slate-900">{type==='company'?'نظام الشركات':'مساعد شخصي'}</span>
      <span className="mt-1 block text-xs leading-5 text-slate-500">{type==='company'?'إدارة العملاء والمحادثات والفِرق':'مساعد ذكي خاص بك داخل Sello وTelegram'}</span>
      <span className={'mt-3 inline-flex items-center gap-1 text-[11px] font-bold '+(selected?(type==='company'?'text-emerald-700':'text-blue-700'):'text-slate-400')}>{selected?'✓ تم الاختيار':'اختيار هذا النظام'}</span>
    </button>;
  };
  return <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e8f5ef_0%,_#f6f8fb_45%,_#f8fafc_100%)] flex items-center justify-center p-4 sm:p-6" dir="rtl">
    <div className="w-full max-w-md">
      <div className="overflow-hidden rounded-3xl border border-white bg-white/95 shadow-xl shadow-slate-200/60">
        <div className="border-b border-slate-100 px-6 pb-5 pt-6 sm:px-8">
          <div className="mb-2 inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">منصة واحدة، تجربتان مستقلتان</div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900">{mode==='signin'?'مرحباً بعودتك':mode==='signup'?'ابدأ رحلتك مع Sello':'استعادة كلمة المرور'}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">{mode==='signin'?'اختر نوع حسابك ثم أدخل بيانات الدخول.':mode==='signup'?'حدد النظام الذي يناسب استخدامك لإنشاء حساب جديد.':'أدخل بريدك الإلكتروني لإرسال رابط الاستعادة.'}</p>
        </div>
        <form onSubmit={submit} className="space-y-4 px-6 py-6 sm:px-8">
          {mode!=='reset'&&<section>
            <div className="mb-2 flex items-center justify-between"><label className="text-sm font-bold text-slate-800">{mode==='signin'?'الدخول إلى':'نوع الحساب'}</label><span className="text-[11px] text-slate-400">يمكنك اختيار أحد النظامين</span></div>
            <div className="grid grid-cols-2 gap-3">{accountChoice('company')}{accountChoice('personal')}</div>
          </section>}
          {mode==='signup'&&<div><label className="text-sm font-semibold text-slate-700">الاسم الكامل</label><input required value={name} onChange={e=>setName(e.target.value)} className="field mt-1.5" placeholder="اكتب اسمك الكامل"/></div>}
          <div><label className="text-sm font-semibold text-slate-700">البريد الإلكتروني</label><input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="field mt-1.5" placeholder="name@example.com" dir="ltr"/></div>
          {mode!=='reset'&&<div><label className="text-sm font-semibold text-slate-700">كلمة المرور</label><input required minLength={8} autoComplete={mode==='signin'?'current-password':'new-password'} type="password" value={password} onChange={e=>setPassword(e.target.value)} className="field mt-1.5" placeholder="8 أحرف على الأقل" dir="ltr"/></div>}
          {notice&&<div role="status" className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-sm leading-6 text-sky-900">{notice}</div>}
          <button disabled={busy} className="btn-primary w-full !min-h-12">{busy?<Loader2 className="animate-spin"/>:null}{mode==='signin'?'تسجيل الدخول':mode==='signup'?'إنشاء الحساب':'إرسال رابط الاستعادة'}</button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 text-sm sm:px-8">
          <button className="font-bold text-emerald-700" onClick={()=>chooseMode(mode==='signin'?'signup':'signin')}>{mode==='signin'?'إنشاء حساب جديد':'لديك حساب؟ سجّل الدخول'}</button>
          {mode==='signin'&&<button className="text-slate-500 hover:text-slate-800" onClick={()=>chooseMode('reset')}>نسيت كلمة المرور؟</button>}
          {mode==='reset'&&<button className="text-slate-500" onClick={()=>chooseMode('signin')}>العودة للدخول</button>}
        </div>
      </div>
      <p className="mt-5 text-center text-xs leading-6 text-slate-400">بتسجيل الدخول أنت توافق على <a href="/terms" className="font-semibold text-emerald-700 hover:underline">شروط الخدمة</a> و<a href="/privacy" className="font-semibold text-emerald-700 hover:underline">سياسة الخصوصية</a>. <a href="/data-deletion" className="mt-1 block font-semibold text-emerald-700 hover:underline">طلب حذف بيانات المستخدم</a></p>
    </div>
  </div>;
}
function Onboarding({onCreated}:{onCreated:()=>void}) {
  const [name,setName]=useState('');const [currency,setCurrency]=useState('SAR');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const create=async(e:React.FormEvent)=>{e.preventDefault();if(!supabase)return;setBusy(true);setError('');
    try{const base=slugify(name);const slug=base+'-'+Math.random().toString(36).slice(2,7);const {error}=await supabase.rpc('create_tenant_with_owner',{p_name:name.trim(),p_slug:slug,p_currency_code:currency});if(error)throw error;onCreated();}
    catch(err){setError(err instanceof Error?err.message:'تعذر إنشاء مساحة العمل.');}finally{setBusy(false);}
  };
  return <div className="min-h-screen bg-[#f6f8f7] flex items-center justify-center p-4" dir="rtl"><div className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 p-8 shadow-sm"><div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 grid place-items-center mb-5"><Building2/></div><h1 className="text-2xl font-black">أنشئ مساحة عملك الأولى</h1><p className="text-slate-500 mt-2">سننشئ شركتك ونربط حسابك بها كمالك. يمكنك إضافة أعضاء الفريق لاحقاً.</p><form onSubmit={create} className="mt-7 space-y-4"><div><label className="text-sm font-semibold">اسم الشركة أو المتجر</label><input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)} className="field mt-1" placeholder="مثال: متجر النخبة"/></div><div><label className="text-sm font-semibold">العملة الأساسية</label><select value={currency} onChange={e=>setCurrency(e.target.value)} className="field mt-1"><option value="SAR">SAR — ريال سعودي</option><option value="USD">USD — دولار أمريكي</option><option value="YER">YER — ريال يمني</option><option value="AED">AED — درهم إماراتي</option><option value="EGP">EGP — جنيه مصري</option><option value="EUR">EUR — يورو</option></select></div>{error&&<p className="text-sm text-red-600">{error}</p>}<button disabled={busy} className="btn-primary w-full">{busy?<Loader2 className="animate-spin"/>:<Plus size={18}/>}إنشاء مساحة العمل</button></form></div></div>;
}

function DashboardApp() {
  const [session,setSession]=useState<any>(null);const [authLoading,setAuthLoading]=useState(true);
  const [tenant,setTenant]=useState<Tenant|null>(null);const [tenantRole,setTenantRole]=useState<string|null>(null);const [tenantLoading,setTenantLoading]=useState(true);const [isPersonalAccount,setIsPersonalAccount]=useState(false);
  const [tab,setTab]=useState<Tab>('store-dashboard');const tabRestoredForUser=useRef<string|null>(null);const [mobileMoreOpen,setMobileMoreOpen]=useState(false);const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>localStorage.getItem('sello-sidebar-collapsed')==='true');const [isPlatformAdmin,setIsPlatformAdmin]=useState(false);const [isSuperAdmin,setIsSuperAdmin]=useState(false);const [platformPermissions,setPlatformPermissions]=useState<string[]>([]);const [language,setLanguage]=useState<'ar'|'en'>('ar');
  const [products,setProducts]=useState<Product[]>([]);const [leads,setLeads]=useState<Lead[]>([]);const [conversations,setConversations]=useState<Conversation[]>([]);
  const [plans,setPlans]=useState<Plan[]>([]);const [subscription,setSubscription]=useState<any>(null);
  const [messages,setMessages]=useState<Message[]>([]);const [activeLead,setActiveLead]=useState<Lead|null>(null);
  const [loading,setLoading]=useState(false);const [notice,setNotice]=useState('');const [query,setQuery]=useState('');
  const [productOpen,setProductOpen]=useState(false);const [productForm,setProductForm]=useState({name:'',sku:'',description:'',unit_price:'',item_type:'product',unit:'unit'});
  const [leadOpen,setLeadOpen]=useState(false);const [leadForm,setLeadForm]=useState({full_name:'',phone_e164:'',email:''});
  const [reply,setReply]=useState('');const [replyBusy,setReplyBusy]=useState(false);
  const [tenantForm,setTenantForm]=useState({name:'',currency_code:'SAR',max_discount_percent:'0',reply_style:'professional',custom_reply_instructions:'',industry:'general',tone:'professional',payment_terms:'',delivery_terms:'',default_tax_percent:'0'});
  const [waForm,setWaForm]=useState({whatsapp_phone_id:'',display_phone_number:'',access_token:''});
  const [profileName,setProfileName]=useState('');
  const isAr=language==='ar';
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sello-theme')==='dark'?'dark':'light');
  useEffect(()=>{document.documentElement.classList.toggle('dark',theme==='dark');localStorage.setItem('sello-theme',theme);},[theme]);

  useEffect(()=>{if(!supabase){setAuthLoading(false);return;}let mounted=true;let authEventReceived=false;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,nextSession)=>{
      // Keep the in-memory session aligned with Supabase after refresh.
      // Workspace bootstrap is keyed by user id, so token rotation does not
      // remount the dashboard or reset the active workspace tab.
      authEventReceived=true;
      setSession(nextSession);
      setAuthLoading(false);
    });
    supabase.auth.getSession().then(({data,error})=>{
      if(!mounted||authEventReceived)return;
      setSession(data.session);
      setAuthLoading(false);
      if(error)setNotice('تعذر استعادة جلسة الدخول. حاول تحديث الصفحة مرة واحدة.');
    }).catch(()=>{
      if(mounted&&!authEventReceived){setSession(null);setAuthLoading(false);}
    });
    return()=>{mounted=false;subscription.unsubscribe();};
  },[]);

  const loadTenant=useCallback(async()=>{
    if(!supabase||!session?.user){setTenantLoading(false);return;}setTenantLoading(true);
    try{
      const [{data:adminFlag,error:adminError},{data:delegateFlag,error:delegateError},{data:permissionList,error:permissionError}]=await Promise.all([
        supabase.rpc('current_user_is_platform_admin'),
        supabase.rpc('current_user_is_platform_delegate'),
        supabase.rpc('current_user_platform_permissions')
      ]);
      const rootAdmin=!adminError&&adminFlag===true;
      const delegateAdmin=!delegateError&&delegateFlag===true;
      const platformAdmin=rootAdmin||delegateAdmin;
      setIsSuperAdmin(rootAdmin);
      setPlatformPermissions(!permissionError&&Array.isArray(permissionList)?permissionList:[]);
      setIsPlatformAdmin(platformAdmin);
      if(platformAdmin){setTenant(null);setTenantRole(null);setIsPersonalAccount(false);return;}
      setIsPersonalAccount(false);
      let {data:personalProfile,error:personalProfileError}=await supabase.from('personal_assistant_profiles').select('user_id').eq('user_id',session.user.id).maybeSingle();
      if(personalProfileError)throw personalProfileError;
      if(!personalProfile && (session.user.app_metadata?.account_type==='personal'||session.user.user_metadata?.account_type==='personal')){
        const {error:createPersonalError}=await supabase.from('personal_assistant_profiles').insert({user_id:session.user.id,display_name:String(session.user.user_metadata?.full_name||'')});
        if(createPersonalError)throw createPersonalError;
        personalProfile={user_id:session.user.id} as any;
      }
      if(personalProfile){setIsPersonalAccount(true);setTenant(null);setTenantRole(null);return;}
      const {data:members,error}=await supabase.from('tenant_members').select('tenant_id,role').eq('user_id',session.user.id).order('created_at',{ascending:true});
      if(error)throw error;
      if(!members?.length){setTenant(null);setTenantRole(null);return;}
      const ids=members.map((m:any)=>m.tenant_id);
      const {data,error:te}=await supabase.from('tenants').select('*').in('id',ids).order('created_at',{ascending:true});
      if(te)throw te;
      const selected=(data||[])[0] as Tenant|undefined;setTenant(selected||null);setTenantRole((members||[]).find((m:any)=>m.tenant_id===selected?.id)?.role||null);
      if(selected)setTenantForm({name:selected.name,currency_code:selected.currency_code,max_discount_percent:String(selected.max_discount_percent),reply_style:selected.reply_style,custom_reply_instructions:selected.custom_reply_instructions||'',industry:selected.industry||'general',tone:selected.tone||selected.reply_style||'professional',payment_terms:selected.payment_terms||'',delivery_terms:selected.delivery_terms||'',default_tax_percent:String(selected.default_tax_percent??0)});
    }catch(e){setNotice(e instanceof Error?e.message:'تعذر تحميل مساحة العمل.');setTenant(null);}
    finally{setTenantLoading(false);}
  },[session?.user?.id]);
  const authenticatedUserId=session?.user?.id??null;
  useEffect(()=>{
    if(!authenticatedUserId){tabRestoredForUser.current=null;setTab('store-dashboard');return;}
    const key='sello:last-tab:'+authenticatedUserId;
    if(tabRestoredForUser.current!==authenticatedUserId){
      tabRestoredForUser.current=authenticatedUserId;
      const saved=sessionStorage.getItem(key) as Tab|null;
      const allowed:Tab[]=['store-dashboard','overview','conversations','whatsapp','telegram','bot-customize','channels','catalog','leads','settings','billing','invoices','quotes','knowledge','team','platform-admin','integrations','privacy','terms','data-deletion'];
      const restored=saved==='overview'?'store-dashboard':saved;
      if(restored&&allowed.includes(restored)&&restored!==tab){setTab(restored);return;}
    }
    sessionStorage.setItem(key,tab);
  },[authenticatedUserId,tab]);

  useEffect(()=>{
    if(authenticatedUserId){void loadTenant();}
    else{setTenant(null);setTenantRole(null);setTenantLoading(false);}
  },[authenticatedUserId,loadTenant]);

  const refresh=useCallback(async()=>{
    if(!supabase||!tenant)return;setLoading(true);
    try{
      const [p,l,c,pl,s]=await Promise.all([
        supabase.from('catalog_items').select('*').eq('tenant_id',tenant.id).order('created_at',{ascending:false}),
        supabase.from('leads').select('*').eq('tenant_id',tenant.id).order('created_at',{ascending:false}),
        supabase.from('conversations').select('*').eq('tenant_id',tenant.id).order('last_message_at',{ascending:false}),
        supabase.from('subscription_plans').select('*').eq('is_public',true).order('monthly_price'),
        supabase.from('tenant_subscriptions').select('*').eq('tenant_id',tenant.id).order('created_at',{ascending:false}).limit(1).maybeSingle()
      ]);
      for(const r of [p,l,c,pl,s])if(r.error)throw r.error;
      setProducts((p.data||[]) as Product[]);setLeads((l.data||[]) as Lead[]);setConversations((c.data||[]) as Conversation[]);setPlans((pl.data||[]) as Plan[]);setSubscription(s.data);
    }catch(e){setNotice(e instanceof Error?e.message:'تعذر تحديث البيانات.');}
    finally{setLoading(false);}
  },[tenant?.id]);
  useEffect(()=>{setProducts([]);setLeads([]);setConversations([]);setMessages([]);setActiveLead(null);},[tenant?.id]);
  useEffect(()=>{if(tenant)refresh();},[tenant?.id,refresh]);
  const loadMessages=async(lead:Lead)=>{
    if(!supabase||!tenant)return;setActiveLead(lead);
    const cv=conversations.find(x=>x.lead_id===lead.id);
    if(!cv){setMessages([]);return;}
    const {data,error}=await supabase.from('messages').select('*').eq('tenant_id',tenant.id).eq('conversation_id',cv.id).order('created_at',{ascending:true});
    if(error){setNotice(error.message);return;}setMessages((data||[]) as Message[]);
  };
  const createProduct=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!tenant)return;
    const {error}=await supabase.from('catalog_items').insert({tenant_id:tenant.id,name:productForm.name.trim(),sku:productForm.sku||null,description:productForm.description||null,item_type:productForm.item_type,unit:productForm.unit||'unit',unit_price:Number(productForm.unit_price),currency_code:tenant.currency_code});
    if(error){setNotice(error.message);return;}setProductOpen(false);setProductForm({name:'',sku:'',description:'',unit_price:'',item_type:'product',unit:'unit'});refresh();
  };
  const toggleProduct=async(p:Product)=>{if(!supabase||!tenant)return;const {error}=await supabase.from('catalog_items').update({is_available:!p.is_available}).eq('id',p.id).eq('tenant_id',tenant.id);if(error)setNotice(error.message);else refresh();};
  const createLead=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!tenant)return;
    const {data,error}=await supabase.from('leads').insert({tenant_id:tenant.id,full_name:leadForm.full_name||null,phone_e164:leadForm.phone_e164,email:leadForm.email||null,source:'manual'}).select('*').single();
    if(error){setNotice(error.message);return;}
    const {error:ce}=await supabase.from('conversations').insert({tenant_id:tenant.id,lead_id:data.id});
    if(ce){setNotice(ce.message);return;}setLeadOpen(false);setLeadForm({full_name:'',phone_e164:'',email:''});refresh();
  };
  const saveTenant=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!tenant)return;
    const {error}=await supabase.from('tenants').update({name:tenantForm.name,currency_code:tenantForm.currency_code,max_discount_percent:Number(tenantForm.max_discount_percent),reply_style:tenantForm.reply_style,custom_reply_instructions:tenantForm.custom_reply_instructions||null,industry:tenantForm.industry,tone:tenantForm.tone,payment_terms:tenantForm.payment_terms,delivery_terms:tenantForm.delivery_terms,default_tax_percent:Number(tenantForm.default_tax_percent)}).eq('id',tenant.id);
    if(error){setNotice(error.message);return;}setNotice('تم حفظ إعدادات الشركة.');loadTenant();
  };
  const saveWhatsApp=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!tenant)return;
    const {data:{session:current}}=await supabase.auth.getSession();if(!current)return;
    const response=await fetch(import.meta.env.VITE_SUPABASE_URL+'/functions/v1/tenant-whatsapp-config',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+current.access_token,'apikey':import.meta.env.VITE_SUPABASE_ANON_KEY||import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify({tenant_id:tenant.id,...waForm})});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'تعذر حفظ إعدادات واتساب');setNotice('تم حفظ بيانات قناة واتساب بأمان.');setWaForm({whatsapp_phone_id:'',display_phone_number:'',access_token:''});
  };
  const sendReply=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!tenant||!activeLead||!reply.trim())return;setReplyBusy(true);
    try{
      const {data:{session:current}}=await supabase.auth.getSession();
      if(!current)throw new Error('انتهت جلسة الدخول.');
      const response=await fetch(import.meta.env.VITE_SUPABASE_URL+'/functions/v1/sello-send-whatsapp',{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+current.access_token,'apikey':import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||import.meta.env.VITE_SUPABASE_ANON_KEY},
        body:JSON.stringify({tenant_id:tenant.id,lead_id:activeLead.id,body:reply.trim()})
      });
      const result=await response.json();if(!response.ok)throw new Error(result.error||'تعذر إرسال رسالة WhatsApp');
      setReply('');await loadMessages(activeLead);setNotice('تم إرسال الرسالة عبر WhatsApp.');
    }catch(e){setNotice(e instanceof Error?e.message:'تعذر إرسال الرسالة.');}finally{setReplyBusy(false);}
  };
  const askAi=async()=>{
    if(!supabase||!tenant||!activeLead)return;
    setReplyBusy(true);
    setNotice('');
    try{
      const {data:{session:current},error:sessionError}=await supabase.auth.getSession();
      if(sessionError)throw sessionError;
      if(!current?.access_token)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً ثم أعد المحاولة.');
      const response=await fetch(import.meta.env.VITE_SUPABASE_URL+'/functions/v1/ai-sales-agent',{
        method:'POST',
        headers:{
          'Content-Type':'application/json',
          'Authorization':'Bearer '+current.access_token,
          'apikey':import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||import.meta.env.VITE_SUPABASE_ANON_KEY
        },
        body:JSON.stringify({
          tenant_id:tenant.id,
          lead_id:activeLead.id,
          conversation_id:conversations.find(x=>x.lead_id===activeLead.id)?.id,
          idempotency_key:'draft:'+crypto.randomUUID()
        })
      });
      const raw=await response.text();
      let result:any={};
      try{result=raw?JSON.parse(raw):{};}catch{result={error:raw||'استجابة غير صالحة من خدمة الذكاء الاصطناعي.'};}
      if(!response.ok)throw new Error(result.error||('تعذر توليد الرد (HTTP '+response.status+').'));
      if(result?.error)throw new Error(result.error);
      setReply(result.reply||'');
    }catch(e){setNotice(e instanceof Error?e.message:'تعذر تشغيل مساعد الذكاء الاصطناعي.');}
    finally{setReplyBusy(false);}
  };
  const signOut=async()=>{await supabase?.auth.signOut();setSession(null);setTenant(null);};
  const filteredLeads=useMemo(()=>leads.filter(l=>[l.full_name,l.phone_e164,l.email].some(x=>(x||'').toLowerCase().includes(query.toLowerCase()))),[leads,query]);
  const canViewCompanyPrivateData=!!tenantRole&&['owner','admin','manager'].includes(tenantRole);
  const nav: {id:Tab;label:string;en:string;icon:any}[]=[
    {id:'store-dashboard',label:'إدارة المتجر',en:'Store dashboard',icon:Store},
    {id:'overview',label:'الرئيسية',en:'Home',icon:Home},
    ...(canViewCompanyPrivateData?[{id:'conversations' as Tab,label:'المحادثات',en:'Inbox',icon:MessageCircle},{id:'leads' as Tab,label:'العملاء',en:'Customers',icon:Users}]:[]),
    {id:'catalog',label:'المنتجات',en:'Catalog',icon:Package},
    ...(canViewCompanyPrivateData?[{id:'stores' as Tab,label:'المتاجر والتكاملات',en:'Stores & integrations',icon:Store},{id:'store-assistant' as Tab,label:'مساعد التاجر الذكي',en:'AI store assistant',icon:Sparkles}]:[]),
    {id:'whatsapp',label:'إضافة قناة WhatsApp',en:'Connect WhatsApp',icon:MessageCircle},
    {id:'telegram',label:'إضافة قناة Telegram',en:'Connect Telegram',icon:Send},
    {id:'email',label:'إضافة قناة البريد الإلكتروني',en:'Connect Email',icon:Mail},
    {id:'bot-customize',label:'تخصيص البوت',en:'Bot customization',icon:Bot},
    ...(canViewCompanyPrivateData?[{id:'invoices' as Tab,label:'الفواتير',en:'Invoices',icon:FileSpreadsheet},{id:'quotes' as Tab,label:'عروض الأسعار',en:'Quotes',icon:FileText}]:[]),
    {id:'knowledge',label:'قاعدة المعرفة',en:'Knowledge',icon:BookOpen},
    ...(canViewCompanyPrivateData?[{id:'team' as Tab,label:'إدارة الموظفين',en:'Team members',icon:Users}]:[]),
    {id:'settings',label:'إعدادات الشركة',en:'Workspace',icon:Settings},
    {id:'billing',label:'الاشتراك والفوترة',en:'Billing',icon:CreditCard},
  ];
  useEffect(()=>{
    if(!canViewCompanyPrivateData&&['conversations','leads','invoices','quotes','integrations','stores','store-assistant'].includes(tab))setTab('overview');
  },[canViewCompanyPrivateData,tab]);
  const activeConv=activeLead?conversations.find(c=>c.lead_id===activeLead.id):null;
  if(!supabaseEnvStatus.isConfigured)return <div className="min-h-screen grid place-items-center p-8 text-center" dir="rtl"><div><ShieldCheck className="mx-auto text-amber-600" size={42}/><h1 className="text-xl font-bold mt-3">إعداد الاتصال مطلوب</h1><p className="text-slate-500 mt-2">أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY إلى بيئة النشر.</p></div></div>;
  if(authLoading||tenantLoading)return <div className="min-h-screen grid place-items-center"><Loader2 className="animate-spin text-emerald-700" size={32}/></div>;
  if(!session)return <AuthScreen/>;
  if(session.user?.app_metadata?.sello_role==="integration_developer")return <DeveloperPortal/>;
  if(isPlatformAdmin)return <div className="min-h-screen bg-[#f4f7fb] text-slate-900" dir={isAr?'rtl':'ltr'}>
    <header className="sticky top-0 z-40 flex h-[68px] items-center justify-between border-b border-slate-200 bg-white/95 px-3 shadow-sm backdrop-blur sm:px-6">
      <div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-slate-950 text-white"><ShieldCheck size={21}/></div><div className="min-w-0"><div className="truncate text-base font-black tracking-tight sm:text-lg">Sello Control</div><div className="text-[10px] font-semibold tracking-wider text-slate-400">PLATFORM ADMINISTRATION</div></div><span className="hidden rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 text-[10px] font-bold text-emerald-700 md:inline-flex">{isSuperAdmin?'المدير الأعلى':'مدير مفوض'}</span></div>
      <div className="flex shrink-0 items-center gap-2"><span className="hidden max-w-[240px] truncate text-xs text-slate-500 xl:inline" dir="ltr">{session.user.email}</span><button onClick={signOut} className="btn-secondary"><LogOut size={16}/><span className="hidden sm:inline">تسجيل الخروج</span></button></div>
    </header>
    <main className="mx-auto w-full max-w-[1800px] px-3 py-4 sm:px-6 sm:py-6"><PlatformAdminPanel supabase={supabase!} permissions={platformPermissions} isSuperAdmin={isSuperAdmin}/></main>
  </div>;
  if(isPersonalAccount)return <PersonalAssistantWorkspace supabase={supabase!} userId={session.user.id} email={session.user.email} onSignOut={signOut}/>;
  if(!tenant)return <Onboarding onCreated={loadTenant}/>
  const title=nav.find(n=>n.id===tab)?.[isAr?'label':'en'];
  const Stat=({label,value,icon:Icon,sub}:{label:string;value:string|number;icon:any;sub:string})=><div className="bg-white rounded-2xl border border-slate-200 p-5"><div className="flex items-center justify-between"><span className="text-sm text-slate-500">{label}</span><span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 grid place-items-center"><Icon size={19}/></span></div><div className="text-2xl font-black mt-3 tabular-nums">{value}</div><div className="text-xs text-slate-400 mt-1">{sub}</div></div>;
  return <div className="h-[100dvh] overflow-hidden bg-[#f6f8f7] text-slate-900 flex" dir={isAr?'rtl':'ltr'}>
    <aside className={'relative hidden lg:flex shrink-0 bg-white border-l border-slate-200 flex-col h-full transition-[width] duration-200 '+(sidebarCollapsed?'w-[76px]':'w-64')}>
      <div className="h-20 px-3 flex items-center justify-center border-b border-slate-100"><img src="/sello-logo.png" alt="Sello" className="w-14 h-14 object-contain" /></div>
      <div className={'h-20 px-3 flex items-center justify-center border-b border-slate-100 '+(sidebarCollapsed?'':'px-4')}>{!sidebarCollapsed&&<div className="min-w-0 flex-1 text-center"><div className="font-black text-xl">Sello</div><div className="text-[11px] text-slate-400">SMART SALES PLATFORM</div></div>}</div><button type="button" onClick={()=>setSidebarCollapsed(v=>{localStorage.setItem('sello-sidebar-collapsed',String(!v));return !v;})} className="absolute -left-3 top-24 z-40 grid h-8 w-8 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md hover:bg-emerald-50 hover:text-emerald-700" title={sidebarCollapsed?'توسيع القائمة':'طي القائمة'} aria-label={sidebarCollapsed?'توسيع القائمة':'طي القائمة'}>{sidebarCollapsed?<PanelRightOpen size={16}/>:<PanelRightClose size={16}/>}</button>
      <div className={'border-b border-slate-100 '+(sidebarCollapsed?'p-3 flex justify-center':'p-4')} title={tenant.name}>{sidebarCollapsed?<div className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-xs font-black text-slate-600">{initials(tenant.name)}</div>:<><div className="text-[11px] text-slate-400 mb-2">مساحة العمل</div><div className="flex items-center gap-2"><div className="w-9 h-9 rounded-xl bg-slate-100 grid place-items-center font-bold text-slate-600">{initials(tenant.name)}</div><div className="min-w-0"><div className="font-bold text-sm truncate">{tenant.name}</div><div className="text-xs text-slate-400 truncate">{tenant.slug}</div></div></div></>}</div>
      <nav className="p-3 space-y-1 flex-1 overflow-y-auto">{nav.map(n=><button key={n.id} onClick={()=>setTab(n.id)} title={sidebarCollapsed?(isAr?n.label:n.en):undefined} aria-label={isAr?n.label:n.en} className={'nav-item '+(sidebarCollapsed?'!justify-center !px-0':'')+' '+(tab===n.id?'nav-active':'')}><n.icon size={18} className="shrink-0"/>{!sidebarCollapsed&&<span>{isAr?n.label:n.en}</span>}</button>)}</nav>
      <div className="p-3 border-t border-slate-100"><button onClick={()=>setLanguage(isAr?'en':'ar')} title={sidebarCollapsed?(isAr?'English':'العربية'):undefined} className={'nav-item '+(sidebarCollapsed?'!justify-center !px-0':'')}><Globe2 size={18}/>{!sidebarCollapsed&&(isAr?'English':'العربية')}</button><button onClick={()=>setTheme(theme==='dark'?'light':'dark')} title={sidebarCollapsed?(theme==='dark'?'الوضع النهاري':'الوضع الليلي'):undefined} className={'nav-item '+(sidebarCollapsed?'!justify-center !px-0':'')}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/ >}{!sidebarCollapsed&&(theme==='dark'?'الوضع النهاري':'الوضع الليلي')}</button><button onClick={signOut} title={sidebarCollapsed?(isAr?'تسجيل الخروج':'Sign out'):undefined} className={'nav-item text-red-600 '+(sidebarCollapsed?'!justify-center !px-0':'')}><LogOut size={18}/>{!sidebarCollapsed&&(isAr?'تسجيل الخروج':'Sign out')}</button></div>
    </aside>
    <main className={"relative flex flex-col flex-1 min-w-0 min-h-0 h-full overscroll-contain "+(tab==="conversations"?"overflow-hidden":"overflow-y-auto")}>
      <header className="min-h-16 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-5 xl:px-7 py-2 flex items-center justify-between gap-3 sticky top-0 z-20">
        <div className="min-w-0 flex-1"><div className="truncate text-[11px] sm:text-xs text-slate-400">{tenant.name} / Sello</div><h1 className="truncate font-bold text-base sm:text-lg">{title}</h1></div>
        <div className="flex shrink-0 items-center gap-2"><span className="hidden md:inline-flex text-xs text-slate-400">{isAr?'مساحة العمل':'Workspace'}</span><div title={profileName||session.user.email||'المستخدم'} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-black text-emerald-800">{initials(profileName||session.user.email||'S')}</div></div>
      </header>
      <div className="lg:hidden h-11 shrink-0 border-b border-slate-100 bg-white px-3 flex items-center justify-start"><button type="button" onClick={()=>setMobileMoreOpen(true)} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" title="القائمة الجانبية" aria-label="فتح القائمة الجانبية"><Menu size={18}/><span>القائمة الجانبية</span></button></div>
      {notice&&<div className="shrink-0 mx-4 sm:mx-7 mt-4 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-800 p-3 text-sm flex justify-between gap-3"><span>{notice}</span><button onClick={()=>setNotice('')}><X size={16}/></button></div>}
      <div className={tab==='conversations'?'flex-1 min-h-0 p-0 pb-[calc(5rem+env(safe-area-inset-bottom))] max-w-none overflow-hidden':'px-4 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-7 sm:pt-7 sm:pb-[calc(7rem+env(safe-area-inset-bottom))] max-w-[1500px] mx-auto space-y-6'}>
        {tab==='store-dashboard'&&tenantRole&&<StoreManagementWorkspace supabase={supabase!} tenantId={tenant.id} onNavigate={(next)=>setTab(next as Tab)}/>}
        {tab==='privacy'&&<LegalPage page="privacy" standalone={false}/>}
        {tab==='terms'&&<LegalPage page="terms" standalone={false}/>}
        {tab==='data-deletion'&&<LegalPage page="data-deletion" standalone={false}/>}
        {tab==='overview'&&<><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-black">{isAr?'مرحباً بك في Sello':'Welcome to Sello'}</h2><p className="text-sm text-slate-500 mt-1">{isAr?'إليك ملخص أداء مساحة عملك':'Here is your workspace at a glance'}</p></div><button onClick={()=>setTab('catalog')} className="btn-primary"><Plus size={17}/>{isAr?'إضافة منتج':'Add product'}</button></div><div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4"><Stat label={isAr?'العملاء المحتملون':'Leads'} value={leads.length} icon={Users} sub={isAr?'إجمالي العملاء المسجلين':'Total captured leads'}/><Stat label={isAr?'المحادثات':'Conversations'} value={conversations.length} icon={MessageCircle} sub={isAr?'سجل المحادثات':'Conversation records'}/><Stat label={isAr?'المنتجات والخدمات':'Catalog items'} value={products.length} icon={Boxes} sub={isAr?'عناصر الكتالوج':'Products and services'}/><Stat label={isAr?'المنتجات المتاحة':'Available'} value={products.filter(p=>p.is_available).length} icon={Activity} sub={isAr?'جاهزة للبيع':'Ready to sell'}/></div><section><div className="mb-3 flex items-center justify-between"><h3 className="font-black text-base">{isAr?'الوصول السريع':'Quick access'}</h3><span className="text-xs text-slate-400">{isAr?'أهم أدوات مساحة العمل':'Workspace shortcuts'}</span></div><div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3"><button onClick={()=>setTab('conversations')} className="rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:border-emerald-300 hover:shadow-sm"><span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><MessageCircle size={19}/></span><b className="block text-sm">{isAr?'صندوق المحادثات':'Inbox'}</b><span className="mt-1 block text-xs text-slate-400">{isAr?'الرد على العملاء':'Reply to customers'}</span></button><button onClick={()=>setTab('leads')} className="rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:border-emerald-300 hover:shadow-sm"><span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-700"><Users size={19}/></span><b className="block text-sm">{isAr?'العملاء':'Customers'}</b><span className="mt-1 block text-xs text-slate-400">{isAr?'إدارة جهات الاتصال':'Manage contacts'}</span></button><button onClick={()=>setTab('catalog')} className="rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:border-emerald-300 hover:shadow-sm"><span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-700"><Package size={19}/></span><b className="block text-sm">{isAr?'المنتجات والخدمات':'Products & services'}</b><span className="mt-1 block text-xs text-slate-400">{isAr?'إدارة الكتالوج':'Manage catalog'}</span></button><button onClick={()=>setTab('invoices')} className="rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:border-emerald-300 hover:shadow-sm"><span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-700"><FileSpreadsheet size={19}/></span><b className="block text-sm">{isAr?'الفواتير':'Invoices'}</b><span className="mt-1 block text-xs text-slate-400">{isAr?'المراجعة والتصدير':'Review & export'}</span></button><button onClick={()=>setTab('channels')} className="rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:border-emerald-300 hover:shadow-sm"><span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-cyan-50 text-cyan-700"><Send size={19}/></span><b className="block text-sm">{isAr?'قنوات التواصل':'Channels'}</b><span className="mt-1 block text-xs text-slate-400">{isAr?'إعداد الاتصال':'Channel setup'}</span></button></div></section><div className="grid xl:grid-cols-3 gap-5"><section className="xl:col-span-2 panel"><div className="panel-head"><div><h3 className="font-bold">{isAr?'أحدث العملاء':'Recent leads'}</h3><p className="text-xs text-slate-400 mt-1">{isAr?'آخر العملاء المضافين إلى النظام':'Latest customers added'}</p></div><button onClick={()=>setTab('leads')} className="text-sm text-emerald-700 font-semibold">{isAr?'عرض الكل':'View all'}</button></div><div className="divide-y divide-slate-100">{leads.slice(0,6).map(l=><button key={l.id} onClick={()=>{setTab('conversations');loadMessages(l)}} className="w-full p-4 flex items-center gap-3 text-right hover:bg-slate-50"><div className="w-10 h-10 rounded-full bg-slate-100 grid place-items-center font-bold text-slate-600">{initials(l.full_name||l.phone_e164)}</div><div className="flex-1 min-w-0"><div className="font-semibold text-sm">{l.full_name||l.phone_e164}</div><div className="text-xs text-slate-400" dir="ltr">{l.phone_e164}</div></div><span className="pill">{l.stage}</span></button>)}{!leads.length&&<div className="empty">لا يوجد عملاء حتى الآن. أضف أول عميل للبدء.</div>}</div></section><section className="panel"><div className="panel-head"><h3 className="font-bold">{isAr?'حالة الاشتراك':'Subscription'}</h3><CreditCard size={18} className="text-emerald-700"/></div><div className="p-5"><div className="text-2xl font-black">{subscription?.plan_code||'free'}</div><div className="text-sm text-slate-500 mt-1">{subscription?.status||'بانتظار تفعيل الخطة'}</div><div className="h-px bg-slate-100 my-4"/><button onClick={()=>setTab('billing')} className="btn-secondary w-full">{isAr?'إدارة الخطة':'Manage plan'}</button></div></section></div></>}
        {tab==='conversations'&&<SallouInboxWorkspace key={tenant.id} supabase={supabase!} tenantId={tenant.id} tenantName={tenant.name}/>}
        {(tab==='channels'||tab==='whatsapp'||tab==='telegram'||tab==='email')&&<TenantChannelsHub key={tab} supabase={supabase!} tenantId={tenant.id} initialPlatform={tab==='whatsapp'?'whatsapp':tab==='email'?'email':'telegram'}/>}
        
        {tab==='bot-customize'&&<TelegramBotStudio supabase={supabase!} tenantId={tenant.id} tenantName={tenant.name}/>}
        {tab==='team'&&tenantRole&&['owner','admin','manager'].includes(tenantRole)&&<TeamMembersPanel supabase={supabase!} tenantId={tenant.id} actorRole={tenantRole} currentUserId={session.user.id}/> }
        {tab==='catalog'&&<CatalogAndDynamicFieldsManager supabase={supabase!} tenantId={tenant.id} currencyCode={tenant.currency_code}/>}
        {tab==='stores'&&tenantRole&&['owner','admin','manager'].includes(tenantRole)&&<StoreHubPanel supabase={supabase!} tenantId={tenant.id}/>}
        {tab==='store-assistant'&&tenantRole&&['owner','admin','manager'].includes(tenantRole)&&<StoreAssistantPanel supabase={supabase!} tenantId={tenant.id}/>}
        {tab==='invoices'&&<InvoiceAuditAndExportView supabase={supabase!} tenantId={tenant.id} userId={session.user.id} currencyCode={tenant.currency_code}/>}
      {tab==='quotes'&&<QuotesScreen supabase={supabase!} tenantId={tenant.id}/>}
      {tab==='knowledge'&&<KnowledgeBaseScreen supabase={supabase!} tenantId={tenant.id} userId={session.user.id}/>}
        {tab==='leads'&&<><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">{tab==='leads'?'العملاء المحتملون':'صندوق المحادثات'}</h2><p className="text-sm text-slate-500 mt-1">إدارة العملاء وسجل التواصل في مساحة العمل.</p></div><button onClick={()=>setLeadOpen(true)} className="btn-primary"><Plus size={17}/>إضافة عميل</button></div><div className="grid lg:grid-cols-5 gap-4"><section className="panel lg:col-span-2 overflow-hidden"><div className="p-3 border-b border-slate-100"><div className="relative"><Search className="absolute right-3 top-3 text-slate-400" size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} className="field pr-9" placeholder="ابحث بالاسم أو الهاتف"/></div></div><div className="max-h-[68vh] overflow-y-auto divide-y divide-slate-100">{filteredLeads.map(l=><button key={l.id} onClick={()=>loadMessages(l)} className={'w-full p-4 text-right hover:bg-slate-50 '+(activeLead?.id===l.id?'bg-emerald-50':'')}><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-slate-100 grid place-items-center font-bold">{initials(l.full_name||l.phone_e164)}</div><div className="min-w-0 flex-1"><div className="font-semibold text-sm truncate">{l.full_name||l.phone_e164}</div><div className="text-xs text-slate-400" dir="ltr">{l.phone_e164}</div></div><span className="pill">{l.stage}</span></div></button>)}{!filteredLeads.length&&<div className="empty">لا يوجد عملاء مطابقون.</div>}</div></section><section className="panel lg:col-span-3 flex flex-col min-h-[420px]"><div className="panel-head"><div><h3 className="font-bold">{activeLead?.full_name||activeLead?.phone_e164||'اختر محادثة'}</h3><p className="text-xs text-slate-400 mt-1">{activeLead?'سجل الرسائل':'حدد عميلاً من القائمة لعرض التفاصيل'}</p></div>{activeLead&&<button onClick={askAi} disabled={replyBusy} className="btn-secondary"><Sparkles size={16}/>اقتراح رد ذكي</button>}</div><div className="flex-1 p-4 space-y-3 min-h-[280px] max-h-[55vh] overflow-y-auto bg-slate-50/50">{messages.map(m=><div key={m.id} className={'flex '+(m.direction==='outbound'?'justify-start':'justify-end')}><div className={'max-w-[82%] rounded-2xl px-4 py-3 text-sm '+(m.direction==='outbound'?'bg-emerald-700 text-white':'bg-white border border-slate-200')}>{m.body}<div className="text-[10px] opacity-60 mt-2">{new Date(m.created_at).toLocaleString()}</div></div></div>)}{!messages.length&&<div className="empty">لا توجد رسائل مسجلة لهذه المحادثة بعد.</div>}</div>{activeLead&&<form onSubmit={sendReply} className="p-3 border-t border-slate-100 flex gap-2"><input value={reply} onChange={e=>setReply(e.target.value)} className="field" placeholder="اكتب ملاحظة أو رداً لحفظه في المحادثة..."/><button disabled={replyBusy||!reply.trim()} className="btn-primary"><Send size={17}/></button></form>}</section></div></>}
        {tab==='settings'&&<div className="grid xl:grid-cols-2 gap-5"><CompanyIdentityPanel supabase={supabase!} tenantId={tenant.id} tenantName={tenant.name} tenantRole={tenantRole}/><section className="panel"><div className="panel-head"><div><h3 className="font-bold">إعدادات مساحة العمل</h3><p className="text-xs text-slate-400 mt-1">الهوية وقواعد وكيل المبيعات</p></div><Building2 className="text-emerald-700"/></div><form onSubmit={saveTenant} className="p-5 space-y-4"><div><label className="label">اسم الشركة</label><input className="field mt-1" required value={tenantForm.name} onChange={e=>setTenantForm({...tenantForm,name:e.target.value})}/></div>
<div className="grid sm:grid-cols-2 gap-3">
<div><label className="label">تخصص النشاط</label><select className="field mt-1" value={tenantForm.industry} onChange={e=>setTenantForm({...tenantForm,industry:e.target.value})}><option value="general">عام</option><option value="retail">تجارة التجزئة</option><option value="clinic">عيادات</option><option value="contracting">مقاولات</option><option value="restaurant">مطاعم</option><option value="wholesale">جملة</option><option value="technology">تقنية</option><option value="services">خدمات</option></select></div>
<div><label className="label">نبرة الوكيل</label><select className="field mt-1" value={tenantForm.tone} onChange={e=>setTenantForm({...tenantForm,tone:e.target.value})}><option value="professional">احترافية</option><option value="friendly">ودية</option><option value="formal">فصحى رسمية</option><option value="gulf">خليجية</option><option value="yemeni">يمنية</option><option value="egyptian">مصرية</option></select></div>
</div>
<div className="grid sm:grid-cols-2 gap-3"><div><label className="label">شروط الدفع</label><input className="field mt-1" value={tenantForm.payment_terms} onChange={e=>setTenantForm({...tenantForm,payment_terms:e.target.value})} placeholder="مثال: 50% مقدماً"/></div><div><label className="label">شروط التسليم</label><input className="field mt-1" value={tenantForm.delivery_terms} onChange={e=>setTenantForm({...tenantForm,delivery_terms:e.target.value})} placeholder="مثال: خلال 3 أيام"/></div></div>
<div className="grid sm:grid-cols-2 gap-3"><div><label className="label">الضريبة الافتراضية %</label><input type="number" min="0" max="100" step="0.01" className="field mt-1" value={tenantForm.default_tax_percent} onChange={e=>setTenantForm({...tenantForm,default_tax_percent:e.target.value})}/></div></div>
<div className="grid sm:grid-cols-2 gap-3"><div><label className="label">العملة</label><select className="field mt-1" value={tenantForm.currency_code} onChange={e=>setTenantForm({...tenantForm,currency_code:e.target.value})}>{['USD','SAR','YER','AED','EGP','EUR'].map(c=><option key={c}>{c}</option>)}</select></div><div><label className="label">أقصى خصم %</label><input className="field mt-1" type="number" min="0" max="100" value={tenantForm.max_discount_percent} onChange={e=>setTenantForm({...tenantForm,max_discount_percent:e.target.value})}/></div></div><div><label className="label">أسلوب الرد</label><select className="field mt-1" value={tenantForm.reply_style} onChange={e=>setTenantForm({...tenantForm,reply_style:e.target.value})}><option value="professional">احترافي</option><option value="friendly">ودود</option><option value="concise">مختصر</option><option value="formal">رسمي</option><option value="custom">مخصص</option></select></div><div><label className="label">تعليمات إضافية للوكيل</label><textarea className="field mt-1 min-h-28" value={tenantForm.custom_reply_instructions} onChange={e=>setTenantForm({...tenantForm,custom_reply_instructions:e.target.value})} placeholder="سياسات البيع، أوقات العمل، قواعد الشحن والضمان..."/></div><button className="btn-primary">حفظ الإعدادات</button></form></section><section className="panel"><div className="panel-head"><div><h3 className="font-bold">قنوات التواصل</h3><p className="text-xs text-slate-400 mt-1">إدارة اتصال القنوات دون عرض مفاتيح أو رموز سرية في إعدادات مساحة العمل.</p></div><MessageCircle className="text-emerald-700"/></div><div className="space-y-3 p-5"><div className="flex items-center justify-between rounded-xl border border-slate-100 p-4"><div><div className="font-semibold">WhatsApp</div><p className="mt-1 text-xs text-slate-500">يتم إعداد بيانات Meta السرية والتحقق منها بواسطة مدير المنصة.</p></div><span className="pill">إعداد مركزي</span></div><div className="flex items-center justify-between rounded-xl border border-slate-100 p-4"><div><div className="font-semibold">Telegram</div><p className="mt-1 text-xs text-slate-500">اربط هوية شركتك ورسالة الترحيب من صفحة قنوات التواصل.</p></div><span className="pill">بوت Sello المركزي</span></div><div className="flex items-center justify-between rounded-xl border border-slate-100 p-4"><div><div className="font-semibold">البريد الإلكتروني</div><p className="mt-1 text-xs text-slate-500">تفعيل المرسل والتحقق من النطاق يتمان من إعدادات القنوات المركزية.</p></div><span className="pill">إعداد مركزي</span></div><button type="button" onClick={()=>setTab("channels")} className="btn-primary w-full">فتح إدارة قنوات التواصل</button></div></section><section className="panel xl:col-span-2"><div className="panel-head"><h3 className="font-bold">حساب المستخدم</h3><span className="pill-green">موثّق عبر Supabase Auth</span></div><div className="p-5 flex flex-wrap items-center justify-between gap-3"><div><div className="font-semibold">{session.user.email}</div><div className="text-xs text-slate-400 mt-1">معرّف المستخدم: {session.user.id}</div></div><button onClick={signOut} className="btn-secondary text-red-600"><LogOut size={16}/>تسجيل الخروج</button></div></section></div>}
        {tab==='billing'&&<><div><h2 className="text-xl font-black">الخطط والاشتراكات</h2><p className="text-sm text-slate-500 mt-1">إدارة حدود الاستخدام وخطة مساحة العمل.</p></div><div className="panel p-5"><div className="flex items-center justify-between"><div><div className="text-sm text-slate-500">الخطة الحالية</div><div className="text-2xl font-black mt-1">{subscription?.plan_code||'free'}</div></div><span className="pill-green">{subscription?.status||'trialing'}</span></div></div><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{plans.map(p=><div key={p.code} className="panel p-5"><div className="text-sm text-slate-500">{p.name_ar}</div><div className="text-3xl font-black mt-2">{money(p.monthly_price,p.currency_code)}<span className="text-xs text-slate-400 font-normal"> / شهر</span></div><ul className="text-sm text-slate-600 space-y-2 my-5"><li>حتى {p.max_members} أعضاء</li><li>{p.monthly_ai_messages.toLocaleString('ar-SA')} رد ذكي شهرياً</li>{Array.isArray(p.features?.services)&&p.features.services.map((service,index)=><li key={p.code+'-service-'+index}>{String(service)}</li>)}</ul><button disabled={p.code===(subscription?.plan_code||'free')} className="btn-secondary w-full">{p.code===(subscription?.plan_code||'free')?'الخطة الحالية':'قريباً — تفعيل الدفع'}</button></div>)}</div><p className="text-xs text-slate-400">الدفع الإلكتروني غير مفعّل بعد؛ لا يتم تحصيل أي مبالغ من هذه الواجهة. يلزم ربط بوابة دفع واختبار webhooks قبل تفعيل الاشتراكات المدفوعة.</p></>}
      </div>
    </main>
    <nav aria-label="التنقل الرئيسي" className="lg:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 gap-1 border-t border-slate-200 bg-white/95 px-2 pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgba(15,23,42,.07)] backdrop-blur">{['store-dashboard','conversations','leads','catalog','telegram'].filter(id=>nav.some(x=>x.id===id)).map(id=>{const n=nav.find(x=>x.id===id)!;return <button key={n.id} onClick={()=>{setTab(n.id);setMobileMoreOpen(false);}} className={'flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl text-[10px] font-bold transition '+(tab===n.id?'bg-emerald-50 text-emerald-800':'text-slate-500 hover:bg-slate-50')}><n.icon size={19} strokeWidth={tab===n.id?2.5:2}/><span>{n.label}</span></button>})}</nav>{mobileMoreOpen&&<div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="المزيد من أقسام مساحة العمل"><button type="button" onClick={()=>setMobileMoreOpen(false)} className="absolute inset-0 bg-slate-950/40" aria-label="إغلاق القائمة"/><aside className="absolute right-0 top-0 flex h-full w-[min(88vw,360px)] flex-col bg-white p-5 shadow-2xl"><div className="mb-6 flex items-center justify-between"><div className="flex min-w-0 items-center gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-black text-emerald-800">{initials(profileName||session.user.email||'S')}</div><div className="min-w-0"><p className="truncate text-sm font-black text-slate-900">{profileName||session.user.email||'المستخدم'}</p><p className="text-xs font-bold text-emerald-700">SELLO WORKSPACE</p></div></div><button type="button" onClick={()=>setMobileMoreOpen(false)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600" aria-label="إغلاق"><X size={18}/></button></div><div className="mb-4 rounded-2xl bg-slate-50 p-3"><div className="text-xs text-slate-400">مساحة العمل</div><div className="mt-1 font-bold">{tenant.name}</div></div><nav className="flex-1 space-y-1 overflow-y-auto">{nav.filter(n=>!['store-dashboard','overview','conversations','leads','catalog','telegram'].includes(n.id)).map(n=><button key={n.id} onClick={()=>{setTab(n.id);setMobileMoreOpen(false);}} className={'flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition '+(tab===n.id?'bg-emerald-50 text-emerald-800':'text-slate-700 hover:bg-slate-50')}><span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100"><n.icon size={17}/></span><span className="flex-1 font-semibold text-sm">{n.label}</span><span className="text-xs text-slate-400">‹</span></button>)}</nav><div className="mt-4 border-t border-slate-100 pt-4"><button onClick={()=>{setLanguage(isAr?'en':'ar');setMobileMoreOpen(false);}} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600"><Globe2 size={18}/>{isAr?'English':'العربية'}</button><button onClick={()=>{setTheme(theme==='dark'?'light':'dark');setMobileMoreOpen(false);}} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600">{theme==='dark'?<Sun size={18}/>:<Moon size={18}/ >}{theme==='dark'?'الوضع النهاري':'الوضع الليلي'}</button><button onClick={()=>{void refresh();setMobileMoreOpen(false);}} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600"><RefreshCw size={18}/>تحديث البيانات</button><button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-rose-600"><LogOut size={18}/>تسجيل الخروج</button></div></aside></div>}
    
    {productOpen&&<div className="modal-backdrop"><form onSubmit={createProduct} className="modal"><div className="flex justify-between items-center"><h3 className="font-bold text-lg">إضافة منتج أو خدمة</h3><button type="button" onClick={()=>setProductOpen(false)}><X/></button></div><div><label className="label">الاسم</label><input required className="field mt-1" value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})}/></div><div className="grid grid-cols-2 gap-3"><div><label className="label">SKU</label><input className="field mt-1" value={productForm.sku} onChange={e=>setProductForm({...productForm,sku:e.target.value})}/></div><div><label className="label">السعر</label><input required min="0" type="number" step="0.01" className="field mt-1" value={productForm.unit_price} onChange={e=>setProductForm({...productForm,unit_price:e.target.value})}/></div></div><div><label className="label">النوع</label><select className="field mt-1" value={productForm.item_type} onChange={e=>setProductForm({...productForm,item_type:e.target.value})}><option value="product">منتج</option><option value="service">خدمة</option></select></div><div><label className="label">الوصف</label><textarea className="field mt-1" value={productForm.description} onChange={e=>setProductForm({...productForm,description:e.target.value})}/></div><button className="btn-primary w-full">حفظ العنصر</button></form></div>}
    {leadOpen&&<div className="modal-backdrop"><form onSubmit={createLead} className="modal"><div className="flex justify-between items-center"><h3 className="font-bold text-lg">إضافة عميل محتمل</h3><button type="button" onClick={()=>setLeadOpen(false)}><X/></button></div><div><label className="label">اسم العميل</label><input className="field mt-1" value={leadForm.full_name} onChange={e=>setLeadForm({...leadForm,full_name:e.target.value})}/></div><div><label className="label">رقم الهاتف بصيغة دولية</label><input required className="field mt-1" dir="ltr" placeholder="+967..." value={leadForm.phone_e164} onChange={e=>setLeadForm({...leadForm,phone_e164:e.target.value})}/></div><div><label className="label">البريد (اختياري)</label><input type="email" className="field mt-1" value={leadForm.email} onChange={e=>setLeadForm({...leadForm,email:e.target.value})}/></div><button className="btn-primary w-full">حفظ العميل</button></form></div>}
  </div>;
}
function App() {
  if (window.location.pathname.replace(/\/+$/, '') === '/telegram-mini') return <TelegramMiniApp />;
  if (window.location.pathname.replace(/\/+$/, '') === '/developer-portal') return <DeveloperPortal />;
  const legalPath = window.location.pathname.replace(/\/+$/, '');
  if (legalPath === '/privacy') return <LegalPage page="privacy" />;
  if (legalPath === '/terms') return <LegalPage page="terms" />;
  if (legalPath === '/data-deletion') return <LegalPage page="data-deletion" />;
  return <DashboardApp />;
}

export default App;
