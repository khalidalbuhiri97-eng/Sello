import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import {
  Activity, ArrowDownLeft, ArrowUpRight, BadgeCheck, BarChart3, Bell, Bot, Building2,
  Check, ChevronDown, CircleHelp, CreditCard, Globe2, LayoutDashboard, LogOut,
  Menu, MessageCircle, Package, Plus, Search, Send, Settings, ShieldCheck,
  ShoppingBag, Users, X, Zap, Loader2, LockKeyhole, Mail, Eye, EyeOff,
  Smartphone, FileText, Handshake, RefreshCw, Languages
} from 'lucide-react';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

type Tenant = { id: string; name: string; slug: string; currency_code: string; max_discount_percent: number; reply_style: string; custom_reply_instructions: string | null; is_active: boolean };
type Member = { tenant_id: string; role: string };
type CatalogItem = { id: string; tenant_id: string; sku: string | null; name: string; description: string | null; item_type: string; unit: string; unit_price: number; currency_code: string; is_available: boolean };
type Lead = { id: string; tenant_id: string; full_name: string | null; phone_e164: string; email: string | null; source: string; stage: string; notes: string | null; created_at: string };
type Conversation = { id: string; tenant_id: string; lead_id: string; channel_id: string | null; status: string; is_human_takeover: boolean; last_message_at: string | null };
type Message = { id: string; tenant_id: string; conversation_id: string; lead_id: string; direction: string; sender_type: string; body: string | null; status: string; created_at: string };
type Plan = { code: string; name_ar: string; name_en: string; monthly_price: number; currency_code: string; max_members: number; max_channels: number; monthly_ai_messages: number };
type Tab = 'overview' | 'inbox' | 'leads' | 'catalog' | 'quotes' | 'settings' | 'billing';
type Language = 'ar' | 'en';

const copy = {
  ar: {
    brand: 'Sello', tagline: 'مركز عمليات المبيعات الذكي', overview: 'نظرة عامة', inbox: 'صندوق المحادثات', leads: 'العملاء المحتملون', catalog: 'الكتالوج', quotes: 'عروض الأسعار', settings: 'إعدادات الشركة', billing: 'الاشتراك والفوترة',
    login: 'تسجيل الدخول', signup: 'إنشاء حساب', email: 'البريد الإلكتروني', password: 'كلمة المرور', fullName: 'الاسم الكامل', company: 'اسم الشركة', createAccount: 'إنشاء حساب جديد', welcome: 'أهلاً بعودتك', welcomeSub: 'سجّل الدخول لإدارة محادثاتك ومبيعاتك.', noAccount: 'ليس لديك حساب؟', hasAccount: 'لديك حساب بالفعل؟', forgot: 'نسيت كلمة المرور؟', sendReset: 'إرسال رابط الاستعادة', checkEmail: 'تحقق من بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول.', logout: 'تسجيل الخروج', loading: 'جارٍ التحميل...', createCompany: 'إنشاء مساحة عمل', createCompanySub: 'ابدأ بإنشاء مساحة شركتك الآمنة. يمكنك دعوة فريقك لاحقاً.', create: 'إنشاء', name: 'الاسم', currency: 'العملة', start: 'ابدأ الآن', companies: 'الشركات', conversations: 'المحادثات', customers: 'العملاء', products: 'المنتجات والخدمات', quotesCount: 'عروض الأسعار', aiUsage: 'استخدام الذكاء الاصطناعي', recentActivity: 'آخر النشاطات', quickActions: 'إجراءات سريعة', addLead: 'إضافة عميل', addProduct: 'إضافة منتج', newQuote: 'عرض سعر جديد', noData: 'لا توجد بيانات بعد', search: 'بحث...', save: 'حفظ', cancel: 'إلغاء', phone: 'رقم الهاتف', stage: 'المرحلة', source: 'المصدر', product: 'المنتج / الخدمة', price: 'السعر', type: 'النوع', description: 'الوصف', available: 'متاح', unavailable: 'غير متاح', add: 'إضافة', customerName: 'اسم العميل', notes: 'ملاحظات', new: 'جديد', contacted: 'تم التواصل', qualified: 'مؤهل', quoted: 'تم التسعير', won: 'مكتسب', lost: 'خاسر', open: 'مفتوحة', closed: 'مغلقة', human: 'تدخل بشري', ai: 'الوكيل الذكي', send: 'إرسال', chooseConversation: 'اختر محادثة لعرض الرسائل', noMessages: 'لا توجد رسائل في هذه المحادثة.', discount: 'الخصم المطلوب %', total: 'الإجمالي', subtotal: 'المجموع الفرعي', createQuote: 'إنشاء عرض السعر', plan: 'الخطة الحالية', members: 'الأعضاء', channels: 'قنوات واتساب', monthlyMessages: 'رسائل الذكاء الاصطناعي شهرياً', connectWhatsApp: 'ربط واتساب', phoneId: 'معرّف رقم الهاتف في Meta', displayPhone: 'رقم واتساب الظاهر', accessToken: 'رمز الوصول الدائم', saveChannel: 'حفظ القناة', replyStyle: 'أسلوب الرد', instructions: 'تعليمات الوكيل المخصصة', active: 'نشطة', inactive: 'متوقفة', settingsSaved: 'تم حفظ الإعدادات.', channelSaved: 'تم حفظ قناة واتساب وبياناتها بأمان.', companyName: 'اسم الشركة', language: 'اللغة', arabic: 'العربية', english: 'English', signInError: 'تعذر تسجيل الدخول.', signupError: 'تعذر إنشاء الحساب.', noWorkspace: 'لا توجد مساحة عمل مرتبطة بحسابك.', retry: 'إعادة المحاولة', sendMessage: 'اكتب رسالتك...', authRequired: 'يرجى تسجيل الدخول أولاً.', selectLead: 'اختر العميل', selectProduct: 'اختر المنتج', quantity: 'الكمية', quoteCreated: 'تم إنشاء عرض السعر.', leadCreated: 'تمت إضافة العميل.', productCreated: 'تمت إضافة المنتج.', emptyName: 'يرجى إدخال الاسم.', invalidPhone: 'أدخل رقم هاتف صحيحاً مع رمز الدولة.', appConfig: 'إعدادات التطبيق', role: 'دورك', owner: 'مالك', admin: 'مدير', manager: 'مشرف', agent: 'موظف', viewer: 'مشاهد', currencyHint: 'رمز العملة مثل USD أو SAR أو YER', passwordHint: '8 أحرف على الأقل', resetSent: 'تم إرسال رابط استعادة كلمة المرور.', status: 'الحالة', created: 'تاريخ الإنشاء', quoteNumber: 'رقم العرض', quoteStatus: 'حالة العرض', draft: 'مسودة', sentStatus: 'مرسل', accepted: 'مقبول', rejected: 'مرفوض', connectHint: 'تُخزّن رموز الوصول في مخزن خاص غير مكشوف للمتصفح.', webhook: 'رابط Webhook', refresh: 'تحديث', welcomeCompany: 'مرحباً بك في Sello', setupFirst: 'أنشئ شركتك لبدء العمل', errorTitle: 'حدث خطأ', noPermission: 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', signOut: 'خروج', menu: 'القائمة', currencyCode: 'رمز العملة', maxDiscount: 'الحد الأقصى للخصم %', aiAssistant: 'مساعد المبيعات بالذكاء الاصطناعي', powered: 'مدعوم بالذكاء الاصطناعي', all: 'الكل', noLeads: 'لا يوجد عملاء بعد', noProducts: 'لا توجد منتجات بعد', noQuotes: 'لا توجد عروض أسعار بعد', connectMeta: 'أدخل بيانات WhatsApp Cloud API من Meta لإتمام الربط.', saved: 'تم الحفظ بنجاح.'
  },
  en: {
    brand: 'Sello', tagline: 'Intelligent sales workspace', overview: 'Overview', inbox: 'Inbox', leads: 'Leads', catalog: 'Catalog', quotes: 'Quotes', settings: 'Company settings', billing: 'Plan & billing',
    login: 'Sign in', signup: 'Create account', email: 'Email address', password: 'Password', fullName: 'Full name', company: 'Company name', createAccount: 'Create account', welcome: 'Welcome back', welcomeSub: 'Sign in to manage your conversations and sales.', noAccount: "Don't have an account?", hasAccount: 'Already have an account?', forgot: 'Forgot password?', sendReset: 'Send reset link', checkEmail: 'Check your email to confirm your account, then sign in.', logout: 'Sign out', loading: 'Loading...', createCompany: 'Create workspace', createCompanySub: 'Create your secure company workspace. Invite your team later.', create: 'Create', name: 'Name', currency: 'Currency', start: 'Get started', companies: 'Companies', conversations: 'Conversations', customers: 'Leads', products: 'Products & services', quotesCount: 'Quotes', aiUsage: 'AI usage', recentActivity: 'Recent activity', quickActions: 'Quick actions', addLead: 'Add lead', addProduct: 'Add product', newQuote: 'New quote', noData: 'No data yet', search: 'Search...', save: 'Save', cancel: 'Cancel', phone: 'Phone number', stage: 'Stage', source: 'Source', product: 'Product / service', price: 'Price', type: 'Type', description: 'Description', available: 'Available', unavailable: 'Unavailable', add: 'Add', customerName: 'Customer name', notes: 'Notes', new: 'New', contacted: 'Contacted', qualified: 'Qualified', quoted: 'Quoted', won: 'Won', lost: 'Lost', open: 'Open', closed: 'Closed', human: 'Human takeover', ai: 'AI agent', send: 'Send', chooseConversation: 'Choose a conversation to view messages', noMessages: 'No messages in this conversation.', discount: 'Requested discount %', total: 'Total', subtotal: 'Subtotal', createQuote: 'Create quote', plan: 'Current plan', members: 'Members', channels: 'WhatsApp channels', monthlyMessages: 'Monthly AI messages', connectWhatsApp: 'Connect WhatsApp', phoneId: 'Meta phone number ID', displayPhone: 'Display phone number', accessToken: 'Permanent access token', saveChannel: 'Save channel', replyStyle: 'Reply style', instructions: 'Custom agent instructions', active: 'Active', inactive: 'Paused', settingsSaved: 'Settings saved.', channelSaved: 'WhatsApp channel and credentials saved securely.', companyName: 'Company name', language: 'Language', arabic: 'العربية', english: 'English', signInError: 'Unable to sign in.', signupError: 'Unable to create account.', noWorkspace: 'No workspace is linked to your account.', retry: 'Retry', sendMessage: 'Write a message...', authRequired: 'Please sign in first.', selectLead: 'Select lead', selectProduct: 'Select product', quantity: 'Quantity', quoteCreated: 'Quote created.', leadCreated: 'Lead added.', productCreated: 'Product added.', emptyName: 'Please enter a name.', invalidPhone: 'Enter a valid phone number with country code.', appConfig: 'App settings', role: 'Your role', owner: 'Owner', admin: 'Admin', manager: 'Manager', agent: 'Agent', viewer: 'Viewer', passwordHint: 'At least 8 characters', resetSent: 'Password reset link sent.', status: 'Status', created: 'Created', quoteNumber: 'Quote #', quoteStatus: 'Quote status', draft: 'Draft', sentStatus: 'Sent', accepted: 'Accepted', rejected: 'Rejected', connectHint: 'Access tokens are stored in a private schema, never exposed to the browser.', webhook: 'Webhook URL', refresh: 'Refresh', welcomeCompany: 'Welcome to Sello', setupFirst: 'Create your company to get started', errorTitle: 'Something went wrong', noPermission: 'You do not have permission to perform this action.', signOut: 'Sign out', menu: 'Menu', currencyCode: 'Currency code', maxDiscount: 'Maximum discount %', aiAssistant: 'AI sales assistant', powered: 'AI powered', all: 'All', noLeads: 'No leads yet', noProducts: 'No products yet', noQuotes: 'No quotes yet', connectMeta: 'Enter your WhatsApp Cloud API credentials from Meta to connect.', saved: 'Saved successfully.'
  }
} as const;

function App() {
  const [lang, setLang] = useState<Language>(() => (localStorage.getItem('sello-language') === 'en' ? 'en' : 'ar'));
  const t = copy[lang];
  const rtl = lang === 'ar';
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<string | null>(null);
  const [messageDraft, setMessageDraft] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [modal, setModal] = useState<'lead' | 'product' | 'quote' | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [companyCurrency, setCompanyCurrency] = useState('USD');
  const [settingsName, setSettingsName] = useState('');
  const [settingsCurrency, setSettingsCurrency] = useState('USD');
  const [maxDiscount, setMaxDiscount] = useState(0);
  const [replyStyle, setReplyStyle] = useState('professional');
  const [instructions, setInstructions] = useState('');
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waDisplayPhone, setWaDisplayPhone] = useState('');
  const [waToken, setWaToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formProduct, setFormProduct] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formType, setFormType] = useState('product');
  const [quoteLead, setQuoteLead] = useState('');
  const [quoteProduct, setQuoteProduct] = useState('');
  const [quoteQty, setQuoteQty] = useState('1');
  const [quoteDiscount, setQuoteDiscount] = useState('0');

  const setLanguage = (value: Language) => {
    setLang(value);
    localStorage.setItem('sello-language', value);
    document.documentElement.lang = value;
    document.documentElement.dir = value === 'ar' ? 'rtl' : 'ltr';
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    if (!supabase) { setAuthReady(true); setAuthError('Supabase environment variables are missing.'); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!supabase || !session?.user) return;
    setBusy(true); setError('');
    try {
      const { data: memberRows, error: memberError } = await supabase.from('tenant_members').select('tenant_id,role').eq('user_id', session.user.id);
      if (memberError) throw memberError;
      const nextMembers = (memberRows ?? []) as Member[];
      setMembers(nextMembers);
      const ids = nextMembers.map((m) => m.tenant_id);
      if (!ids.length) { setTenants([]); setTenant(null); setBusy(false); return; }
      const [tenantRes, planRes] = await Promise.all([
        supabase.from('tenants').select('id,name,slug,currency_code,max_discount_percent,reply_style,custom_reply_instructions,is_active').in('id', ids).order('created_at', { ascending: true }),
        supabase.from('subscription_plans').select('code,name_ar,name_en,monthly_price,currency_code,max_members,max_channels,monthly_ai_messages').eq('is_public', true).order('monthly_price')
      ]);
      if (tenantRes.error) throw tenantRes.error;
      if (planRes.error) throw planRes.error;
      const list = (tenantRes.data ?? []) as Tenant[];
      setTenants(list); setPlans((planRes.data ?? []) as Plan[]);
      setTenant((current) => list.find((x) => x.id === current?.id) ?? list[0] ?? null);
    } catch (e) { setError((e as Error).message || t.errorTitle); }
    finally { setBusy(false); }
  }, [session?.user?.id, t.errorTitle]);

  useEffect(() => { if (session) loadWorkspace(); else { setTenants([]); setTenant(null); setMembers([]); } }, [session, loadWorkspace]);

  const loadTenantData = useCallback(async () => {
    if (!supabase || !tenant) return;
    setBusy(true); setError('');
    try {
      const [c, l, v, m] = await Promise.all([
        supabase.from('catalog_items').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: false }),
        supabase.from('leads').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: false }),
        supabase.from('conversations').select('*').eq('tenant_id', tenant.id).order('last_message_at', { ascending: false }),
        supabase.from('messages').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: true }).limit(500)
      ]);
      for (const result of [c,l,v,m]) if (result.error) throw result.error;
      setCatalog((c.data ?? []) as CatalogItem[]);
      setLeads((l.data ?? []) as Lead[]);
      setConversations((v.data ?? []) as Conversation[]);
      setMessages((m.data ?? []) as Message[]);
      setSettingsName(tenant.name); setSettingsCurrency(tenant.currency_code);
      setMaxDiscount(Number(tenant.max_discount_percent)); setReplyStyle(tenant.reply_style);
      setInstructions(tenant.custom_reply_instructions ?? '');
      setSelectedConversation((current) => current && (v.data ?? []).some((x: any) => x.id === current) ? current : (v.data?.[0]?.id ?? null));
    } catch (e) { setError((e as Error).message || t.errorTitle); }
    finally { setBusy(false); }
  }, [tenant?.id]);

  useEffect(() => { if (tenant) loadTenantData(); }, [tenant?.id, loadTenantData]);

  const activeRole = members.find((m) => m.tenant_id === tenant?.id)?.role ?? 'agent';
  const isAdmin = activeRole === 'owner' || activeRole === 'admin';
  const selectedConversationRow = conversations.find((c) => c.id === selectedConversation) ?? null;
  const selectedLead = leads.find((l) => l.id === selectedConversationRow?.lead_id) ?? null;
  const visibleLeads = useMemo(() => leads.filter((l) => [l.full_name, l.phone_e164, l.email].join(' ').toLowerCase().includes(searchTerm.toLowerCase())), [leads, searchTerm]);
  const visibleProducts = useMemo(() => catalog.filter((p) => [p.name, p.sku, p.description].join(' ').toLowerCase().includes(searchTerm.toLowerCase())), [catalog, searchTerm]);
  const visibleMessages = messages.filter((m) => m.conversation_id === selectedConversationRow?.id);
  const money = (value: number, currency = tenant?.currency_code || 'USD') => new Intl.NumberFormat(lang === 'ar' ? 'ar' : 'en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value || 0);
  const flash = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 3500); };

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase) return;
    setAuthBusy(true); setAuthError(''); setAuthMessage('');
    try {
      if (authMode === 'signup') {
        if (authPassword.length < 8) throw new Error(t.passwordHint);
        const { data, error: e1 } = await supabase.auth.signUp({ email: authEmail.trim(), password: authPassword, options: { data: { full_name: authName.trim() }, emailRedirectTo: window.location.origin } });
        if (e1) throw e1;
        if (!data.session) setAuthMessage(t.checkEmail);
        else setAuthMessage(t.welcomeCompany);
      } else {
        const { error: e1 } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
        if (e1) throw e1;
      }
    } catch (e) { setAuthError((e as Error).message || (authMode === 'login' ? t.signInError : t.signupError)); }
    finally { setAuthBusy(false); }
  };

  const resetPassword = async () => {
    if (!supabase || !authEmail.trim()) { setAuthError(t.email); return; }
    const { error: e } = await supabase.auth.resetPasswordForEmail(authEmail.trim(), { redirectTo: window.location.origin });
    if (e) setAuthError(e.message); else setAuthMessage(t.resetSent);
  };

  const createWorkspace = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !session) return;
    if (companyName.trim().length < 2) { setError(t.emptyName); return; }
    setBusy(true); setError('');
    const base = companyName.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 38) || 'company';
    const slug = base + '-' + crypto.randomUUID().slice(0, 6);
    try {
      const { data, error: e1 } = await supabase.rpc('create_tenant_and_owner', { p_name: companyName.trim(), p_slug: slug, p_currency_code: companyCurrency.toUpperCase().slice(0,3) });
      if (e1) throw e1;
      await loadWorkspace();
      const { data: created, error: e2 } = await supabase.from('tenants').select('id,name,slug,currency_code,max_discount_percent,reply_style,custom_reply_instructions,is_active').eq('id', data).single();
      if (e2) throw e2;
      setTenant(created as Tenant); setTab('overview');
    } catch (e) { setError((e as Error).message || t.errorTitle); }
    finally { setBusy(false); }
  };

  const signOut = async () => { await supabase?.auth.signOut(); setTab('overview'); };

  const addLead = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !tenant) return;
    if (formName.trim().length < 2 || !/^\+?[1-9]\d{7,14}$/.test(formPhone.replace(/[\s()-]/g,''))) { setError(t.invalidPhone); return; }
    const { error: e1 } = await supabase.from('leads').insert({ tenant_id: tenant.id, full_name: formName.trim(), phone_e164: formPhone.replace(/[\s()-]/g,''), email: formEmail || null, source: 'manual', stage: 'new' });
    if (e1) setError(e1.message); else { setModal(null); setFormName(''); setFormPhone(''); setFormEmail(''); flash(t.leadCreated); loadTenantData(); }
  };

  const addProduct = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !tenant) return;
    if (formName.trim().length < 1 || Number(formPrice) < 0 || formPrice === '') { setError(t.emptyName); return; }
    const { error: e1 } = await supabase.from('catalog_items').insert({ tenant_id: tenant.id, name: formName.trim(), description: formDescription || null, item_type: formType, unit_price: Number(formPrice), currency_code: tenant.currency_code, is_available: true });
    if (e1) setError(e1.message); else { setModal(null); setFormName(''); setFormPrice(''); setFormDescription(''); flash(t.productCreated); loadTenantData(); }
  };

  const createQuote = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !tenant) return;
    if (!quoteLead || !quoteProduct || Number(quoteQty) <= 0) { setError(t.selectLead); return; }
    const { error: e1, data } = await supabase.rpc('calculate_tenant_quote', { p_tenant_id: tenant.id, p_lead_id: quoteLead, p_items: [{ product_id: quoteProduct, quantity: Number(quoteQty) }], p_requested_discount_percent: Number(quoteDiscount), p_notes: null });
    if (e1) setError(e1.message); else { setModal(null); flash(t.quoteCreated); loadTenantData(); }
  };

  const saveSettings = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !tenant) return;
    const { error: e1 } = await supabase.from('tenants').update({ name: settingsName.trim(), currency_code: settingsCurrency.toUpperCase().slice(0,3), max_discount_percent: Math.max(0,Math.min(100,Number(maxDiscount))), reply_style: replyStyle, custom_reply_instructions: instructions || null }).eq('id', tenant.id);
    if (e1) setError(e1.message); else { flash(t.settingsSaved); loadWorkspace(); }
  };

  const saveWhatsApp = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !tenant) return;
    if (!isAdmin) { setError(t.noPermission); return; }
    if (!waPhoneId.trim() || waToken.trim().length < 20) { setError(t.connectMeta); return; }
    const { data: channel, error: e1 } = await supabase.from('whatsapp_channels').upsert({ tenant_id: tenant.id, whatsapp_phone_id: waPhoneId.trim(), display_phone_number: waDisplayPhone || null, is_active: true }, { onConflict: 'tenant_id,whatsapp_phone_id' }).select('id').single();
    if (e1) { setError(e1.message); return; }
    const { error: e2 } = await supabase.rpc('set_whatsapp_credentials', { p_tenant_id: tenant.id, p_channel_id: channel.id, p_access_token: waToken.trim() });
    if (e2) setError(e2.message); else { setWaToken(''); flash(t.channelSaved); }
  };

  const sendReply = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !tenant || !selectedConversationRow || !selectedLead || !messageDraft.trim()) return;
    const { error: e1 } = await supabase.from('messages').insert({ tenant_id: tenant.id, conversation_id: selectedConversationRow.id, lead_id: selectedLead.id, direction: 'outbound', sender_type: 'human', body: messageDraft.trim(), status: 'queued' });
    if (e1) { setError(e1.message); return; }
    setMessageDraft(''); loadTenantData();
  };

  const toggleTakeover = async () => {
    if (!supabase || !tenant || !selectedConversationRow) return;
    const { error: e1 } = await supabase.rpc('toggle_human_handover', { p_tenant_id: tenant.id, p_conversation_id: selectedConversationRow.id, p_enable: !selectedConversationRow.is_human_takeover });
    if (e1) setError(e1.message); else loadTenantData();
  };

  const nav: { id: Tab; label: string; icon: any }[] = [
    { id: 'overview', label: t.overview, icon: LayoutDashboard }, { id: 'inbox', label: t.inbox, icon: MessageCircle },
    { id: 'leads', label: t.leads, icon: Users }, { id: 'catalog', label: t.catalog, icon: Package },
    { id: 'quotes', label: t.quotes, icon: FileText }, { id: 'settings', label: t.settings, icon: Settings }, { id: 'billing', label: t.billing, icon: CreditCard }
  ];

  if (!authReady) return <div className="min-h-screen grid place-items-center bg-[#f6f8f7]"><Loader2 className="animate-spin text-emerald-700" /></div>;

  if (!session) return (
    <div className="min-h-screen bg-[#f5f7f6] flex items-center justify-center p-4" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-5xl grid lg:grid-cols-2 bg-white rounded-[28px] overflow-hidden shadow-xl border border-slate-100">
        <div className="hidden lg:flex bg-[#0c332c] text-white p-12 flex-col justify-between min-h-[620px]">
          <div><div className="flex items-center gap-3"><div className="w-11 h-11 bg-emerald-400 rounded-2xl grid place-items-center text-[#0c332c]"><Bot size={26}/></div><span className="text-3xl font-bold tracking-tight">Sello</span></div><p className="mt-20 text-4xl font-bold leading-[1.25]">{rtl ? 'حوّل كل محادثة إلى فرصة بيع.' : 'Turn every conversation into a sales opportunity.'}</p><p className="mt-5 text-emerald-100/80 leading-8">{rtl ? 'منصة واحدة لإدارة العملاء، المحادثات، الكتالوج، وعروض الأسعار بمساعدة الذكاء الاصطناعي.' : 'One workspace for leads, conversations, catalog and quotes — powered by AI.'}</p></div>
          <div className="flex items-center gap-2 text-emerald-100/70 text-sm"><ShieldCheck size={17}/>{rtl ? 'مساحات عمل معزولة وآمنة لكل شركة' : 'Secure, isolated workspaces for every company'}</div>
        </div>
        <div className="p-7 sm:p-12 flex flex-col justify-center">
          <div className="flex items-center justify-between mb-10"><div className="lg:hidden flex items-center gap-2 font-bold text-2xl"><Bot className="text-emerald-700"/>Sello</div><button onClick={() => setLanguage(rtl ? 'en' : 'ar')} className="text-sm text-slate-500 flex items-center gap-2"><Languages size={16}/>{rtl ? 'English' : 'العربية'}</button></div>
          <div className="mb-8"><p className="text-sm text-emerald-700 font-semibold mb-2">{t.brand} SaaS</p><h1 className="text-3xl font-bold text-slate-900">{authMode === 'login' ? t.welcome : t.createAccount}</h1><p className="text-slate-500 mt-2">{t.welcomeSub}</p></div>
          <form onSubmit={handleAuth} className="space-y-4">
            {authMode === 'signup' && <label className="block text-sm font-medium text-slate-700">{t.fullName}<input required value={authName} onChange={e=>setAuthName(e.target.value)} className="mt-2 w-full h-12 rounded-xl border border-slate-200 px-4 outline-none focus:ring-2 focus:ring-emerald-600" autoComplete="name"/></label>}
            <label className="block text-sm font-medium text-slate-700">{t.email}<span className="mt-2 flex items-center gap-3 h-12 rounded-xl border border-slate-200 px-4 focus-within:ring-2 focus-within:ring-emerald-600"><Mail size={18} className="text-slate-400"/><input required type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} className="w-full outline-none" autoComplete="email" dir="ltr"/></span></label>
            <label className="block text-sm font-medium text-slate-700">{t.password}<span className="mt-2 flex items-center gap-3 h-12 rounded-xl border border-slate-200 px-4 focus-within:ring-2 focus-within:ring-emerald-600"><LockKeyhole size={18} className="text-slate-400"/><input required minLength={8} type="password" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} className="w-full outline-none" autoComplete={authMode==='signup'?'new-password':'current-password'} dir="ltr"/></span></label>
            {authMode === 'login' && <button type="button" onClick={resetPassword} className="text-sm text-emerald-700 hover:underline">{t.forgot}</button>}
            {authError && <div className="bg-red-50 text-red-700 border border-red-100 rounded-xl p-3 text-sm">{authError}</div>}
            {authMessage && <div className="bg-emerald-50 text-emerald-800 border border-emerald-100 rounded-xl p-3 text-sm">{authMessage}</div>}
            <button disabled={authBusy} className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold disabled:opacity-60 flex items-center justify-center gap-2">{authBusy && <Loader2 className="animate-spin" size={18}/>} {authMode === 'login' ? t.login : t.createAccount}</button>
          </form>
          <p className="text-sm text-center text-slate-500 mt-7">{authMode === 'login' ? t.noAccount : t.hasAccount} <button onClick={()=>{setAuthMode(authMode==='login'?'signup':'login');setAuthError('');setAuthMessage('')}} className="font-semibold text-emerald-700 hover:underline">{authMode === 'login' ? t.signup : t.login}</button></p>
        </div>
      </div>
    </div>
  );

  if (busy && !tenant && tenants.length === 0) return <div className="min-h-screen grid place-items-center bg-slate-50"><Loader2 className="animate-spin text-emerald-700"/></div>;

  if (!tenant) return (
    <div className="min-h-screen bg-[#f5f7f6] grid place-items-center p-4" dir={rtl?'rtl':'ltr'}>
      <form onSubmit={createWorkspace} className="w-full max-w-lg bg-white rounded-3xl shadow-xl border border-slate-100 p-8 sm:p-10">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 grid place-items-center mb-6"><Building2 size={28}/></div>
        <h1 className="text-2xl font-bold">{t.createCompany}</h1><p className="text-slate-500 mt-2 mb-7">{t.createCompanySub}</p>
        <label className="block text-sm font-semibold mb-4">{t.company}<input required minLength={2} maxLength={160} value={companyName} onChange={e=>setCompanyName(e.target.value)} className="mt-2 w-full h-12 border border-slate-200 rounded-xl px-4 outline-none focus:ring-2 focus:ring-emerald-600"/></label>
        <label className="block text-sm font-semibold mb-6">{t.currencyCode}<input required maxLength={3} minLength={3} value={companyCurrency} onChange={e=>setCompanyCurrency(e.target.value.toUpperCase())} className="mt-2 w-full h-12 border border-slate-200 rounded-xl px-4 uppercase outline-none focus:ring-2 focus:ring-emerald-600" dir="ltr"/><small className="text-slate-400 font-normal">{t.currencyHint}</small></label>
        {error && <p className="text-sm text-red-700 bg-red-50 p-3 rounded-xl mb-4">{error}</p>}
        <button disabled={busy} className="w-full h-12 rounded-xl bg-emerald-700 text-white font-semibold flex items-center justify-center gap-2">{busy&&<Loader2 className="animate-spin" size={17}/>} {t.start}</button>
        <button type="button" onClick={signOut} className="w-full mt-4 text-sm text-slate-500 hover:text-slate-800">{t.logout}</button>
      </form>
    </div>
  );

  const Stat = ({ icon: Icon, label, value, sub }: any) => <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm"><div className="flex justify-between items-start"><div><p className="text-sm text-slate-500">{label}</p><p className="text-3xl font-bold text-slate-900 mt-2 tabular-nums">{value}</p>{sub&&<p className="text-xs text-slate-400 mt-1">{sub}</p>}</div><div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 grid place-items-center"><Icon size={21}/></div></div></div>;
  const stageLabel = (s: string) => ({new:t.new,contacted:t.contacted,qualified:t.qualified,quoted:t.quoted,won:t.won,lost:t.lost}[s] || s);
  const pageTitle = nav.find(n=>n.id===tab)?.label ?? t.overview;

  return (
    <div className="min-h-screen bg-[#f6f8f7] text-slate-900" dir={rtl?'rtl':'ltr'}>
      <div className="lg:flex min-h-screen">
        <aside className={`fixed lg:sticky top-0 z-40 h-screen w-72 bg-[#102f2a] text-white flex flex-col transition-transform ${mobileNav ? 'translate-x-0' : rtl ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'} ${rtl?'right-0':'left-0'}`}>
          <div className="h-20 px-6 flex items-center gap-3 border-b border-white/10"><div className="w-10 h-10 bg-emerald-400 rounded-xl grid place-items-center text-[#102f2a]"><Bot size={24}/></div><div><div className="font-bold text-xl">Sello</div><div className="text-[11px] text-emerald-100/60">{t.tagline}</div></div><button onClick={()=>setMobileNav(false)} className="lg:hidden ms-auto"><X/></button></div>
          <div className="px-4 py-5 border-b border-white/10"><div className="text-[11px] text-emerald-100/60 mb-2">{t.companies}</div><div className="flex items-center gap-2"><Building2 size={17} className="text-emerald-300"/><span className="font-semibold truncate">{tenant.name}</span><ChevronDown size={15} className="ms-auto text-emerald-100/50"/></div><div className="mt-2 text-xs text-emerald-100/50">{t.role}: {t[activeRole as keyof typeof t] || activeRole}</div></div>
          <nav className="p-3 space-y-1 flex-1 overflow-y-auto">{nav.map(item=><button key={item.id} onClick={()=>{setTab(item.id);setMobileNav(false);setSearchTerm('')}} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition ${tab===item.id?'bg-emerald-400 text-[#0c332c] shadow-lg shadow-emerald-950/20':'text-emerald-50/75 hover:bg-white/10 hover:text-white'}`}><item.icon size={19}/>{item.label}</button>)}</nav>
          <div className="p-4 border-t border-white/10 space-y-2"><button onClick={()=>setLanguage(rtl?'en':'ar')} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-emerald-50/75 hover:bg-white/10"><Globe2 size={18}/>{rtl?'English':'العربية'}</button><button onClick={signOut} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-emerald-50/75 hover:bg-white/10"><LogOut size={18}/>{t.logout}</button></div>
        </aside>
        {mobileNav&&<button aria-label="close menu" onClick={()=>setMobileNav(false)} className="fixed inset-0 bg-black/30 z-30 lg:hidden"/>}
        <main className="flex-1 min-w-0">
          <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur border-b border-slate-200/70 px-4 sm:px-7 flex items-center justify-between gap-3"><div className="flex items-center gap-3 min-w-0"><button onClick={()=>setMobileNav(true)} className="lg:hidden text-slate-500"><Menu/></button><div className="min-w-0"><h1 className="font-bold text-lg truncate">{pageTitle}</h1><p className="hidden sm:block text-xs text-slate-400 mt-0.5">{tenant.name}</p></div></div><div className="flex items-center gap-2"><div className="hidden sm:flex items-center gap-2 bg-slate-100 rounded-xl px-3 h-10 text-xs text-slate-500"><Activity size={15} className="text-emerald-600"/>{t.active}</div><button onClick={loadTenantData} className="w-10 h-10 grid place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50" title={t.refresh}><RefreshCw size={17}/></button><div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 grid place-items-center font-bold">{(session.user.email?.[0]||'S').toUpperCase()}</div></div></header>
          <div className="max-w-[1500px] mx-auto p-4 sm:p-7 space-y-6">
            {error && <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-100 rounded-xl text-sm text-red-800"><CircleHelp size={18} className="shrink-0 mt-0.5"/><div className="flex-1">{error}</div><button onClick={()=>setError('')}><X size={16}/></button></div>}
            {notice && <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-sm text-emerald-800 flex items-center gap-2"><Check size={17}/>{notice}</div>}
            {tab==='overview' && <div className="space-y-6"><div className="rounded-3xl bg-gradient-to-br from-[#123d34] to-[#1b6653] p-6 sm:p-8 text-white relative overflow-hidden"><div className="relative z-10 max-w-2xl"><span className="text-xs uppercase tracking-widest text-emerald-200">{t.welcomeCompany}</span><h2 className="text-2xl sm:text-3xl font-bold mt-3">{tenant.name}</h2><p className="text-emerald-50/75 mt-2 leading-7">{t.aiAssistant} · {t.powered}</p><button onClick={()=>setTab('settings')} className="mt-5 px-4 py-2.5 bg-emerald-300 text-emerald-950 rounded-xl text-sm font-bold">{t.settings}</button></div><Bot className="absolute -bottom-10 opacity-[0.09] ltr:right-8 rtl:left-8" size={250}/></div><div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4"><Stat icon={Users} label={t.customers} value={leads.length}/><Stat icon={MessageCircle} label={t.conversations} value={conversations.length}/><Stat icon={ShoppingBag} label={t.products} value={catalog.length}/><Stat icon={FileText} label={t.quotesCount} value="—" sub={t.noData}/></div><div className="grid xl:grid-cols-3 gap-5"><section className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 p-5"><div className="flex items-center justify-between mb-5"><h3 className="font-bold">{t.recentActivity}</h3><button onClick={()=>setTab('inbox')} className="text-sm text-emerald-700">{t.inbox}</button></div>{conversations.slice(0,5).map(c=>{const lead=leads.find(l=>l.id===c.lead_id);const last=messages.filter(m=>m.conversation_id===c.id).at(-1);return <div key={c.id} className="flex items-center gap-3 py-3 border-t border-slate-100"><div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 grid place-items-center"><MessageCircle size={18}/></div><div className="flex-1 min-w-0"><div className="font-semibold text-sm">{lead?.full_name||lead?.phone_e164||'—'}</div><div className="text-xs text-slate-400 truncate mt-1">{last?.body||t.noMessages}</div></div><span className="text-xs text-slate-400">{c.is_human_takeover?t.human:t.ai}</span></div>})}{conversations.length===0&&<p className="text-sm text-slate-400 py-8 text-center">{t.noData}</p>}</section><section className="bg-white rounded-2xl border border-slate-100 p-5"><h3 className="font-bold mb-4">{t.quickActions}</h3><div className="space-y-2"><button onClick={()=>setModal('lead')} className="w-full p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 text-sm flex items-center gap-3"><Plus size={17} className="text-emerald-700"/>{t.addLead}</button><button onClick={()=>setModal('product')} className="w-full p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 text-sm flex items-center gap-3"><Plus size={17} className="text-emerald-700"/>{t.addProduct}</button><button onClick={()=>setModal('quote')} className="w-full p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 text-sm flex items-center gap-3"><Plus size={17} className="text-emerald-700"/>{t.newQuote}</button></div></section></div></div>}
            {tab==='leads' && <section className="bg-white border border-slate-100 rounded-2xl overflow-hidden"><div className="p-5 flex flex-col sm:flex-row gap-3 justify-between"><div><h2 className="font-bold text-lg">{t.leads}</h2><p className="text-sm text-slate-400 mt-1">{leads.length} {t.customers}</p></div><div className="flex gap-2"><div className="relative"><Search size={16} className="absolute top-3.5 start-3 text-slate-400"/><input value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} placeholder={t.search} className="h-11 ps-9 pe-3 border border-slate-200 rounded-xl text-sm w-full sm:w-56 outline-none"/></div><button onClick={()=>setModal('lead')} className="h-11 px-4 bg-emerald-700 text-white rounded-xl text-sm font-semibold flex items-center gap-2"><Plus size={16}/>{t.add}</button></div></div><div className="overflow-x-auto"><table className="w-full text-sm text-start"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-4 text-start">{t.customerName}</th><th className="p-4 text-start">{t.phone}</th><th className="p-4 text-start">{t.stage}</th><th className="p-4 text-start">{t.source}</th></tr></thead><tbody>{visibleLeads.map(l=><tr key={l.id} className="border-t border-slate-100"><td className="p-4 font-semibold">{l.full_name||'—'}</td><td className="p-4 font-mono text-xs" dir="ltr">{l.phone_e164}</td><td className="p-4"><select value={l.stage} onChange={async e=>{const {error:e1}=await supabase!.from('leads').update({stage:e.target.value}).eq('id',l.id).eq('tenant_id',tenant.id);if(e1)setError(e1.message);else loadTenantData()}} className="bg-slate-100 rounded-lg px-2 py-1.5 text-xs">{['new','contacted','qualified','quoted','won','lost'].map(s=><option key={s} value={s}>{stageLabel(s)}</option>)}</select></td><td className="p-4 text-slate-500">{l.source}</td></tr>)}</tbody></table>{visibleLeads.length===0&&<p className="p-10 text-center text-slate-400">{t.noLeads}</p>}</div></section>}
            {tab==='catalog' && <section className="bg-white border border-slate-100 rounded-2xl overflow-hidden"><div className="p-5 flex flex-col sm:flex-row justify-between gap-3"><div><h2 className="font-bold text-lg">{t.catalog}</h2><p className="text-sm text-slate-400 mt-1">{catalog.length} {t.products}</p></div><div className="flex gap-2"><input value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} placeholder={t.search} className="h-11 px-3 border border-slate-200 rounded-xl text-sm"/><button onClick={()=>setModal('product')} className="h-11 px-4 bg-emerald-700 text-white rounded-xl text-sm font-semibold flex items-center gap-2"><Plus size={16}/>{t.add}</button></div></div><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 p-5 pt-0">{visibleProducts.map(p=><div key={p.id} className="border border-slate-100 rounded-2xl p-4"><div className="flex justify-between gap-2"><div className="w-10 h-10 bg-emerald-50 text-emerald-700 rounded-xl grid place-items-center"><Package size={20}/></div><span className={`text-xs rounded-full px-2 py-1 h-fit ${p.is_available?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-500'}`}>{p.is_available?t.available:t.unavailable}</span></div><h3 className="font-bold mt-4">{p.name}</h3><p className="text-sm text-slate-400 mt-1 min-h-10 line-clamp-2">{p.description||'—'}</p><div className="flex justify-between items-center mt-4"><span className="font-bold text-emerald-700">{money(Number(p.unit_price),p.currency_code)}</span><button onClick={async()=>{const {error:e1}=await supabase!.from('catalog_items').update({is_available:!p.is_available}).eq('id',p.id);if(e1)setError(e1.message);else loadTenantData()}} className="text-xs text-slate-500 underline">{p.is_available?t.unavailable:t.available}</button></div></div>)}{visibleProducts.length===0&&<p className="col-span-full py-12 text-center text-slate-400">{t.noProducts}</p>}</div></section>}
            {tab==='inbox' && <div className="grid lg:grid-cols-[340px_1fr] bg-white border border-slate-100 rounded-2xl overflow-hidden min-h-[620px]"><section className="border-b lg:border-b-0 lg:border-e border-slate-100"><div className="p-4 border-b border-slate-100"><h2 className="font-bold">{t.inbox}</h2><div className="relative mt-3"><Search size={15} className="absolute top-3 start-3 text-slate-400"/><input value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} placeholder={t.search} className="w-full h-10 ps-9 pe-3 bg-slate-50 rounded-xl text-sm outline-none"/></div></div><div className="max-h-[550px] overflow-y-auto">{conversations.filter(c=>{const l=leads.find(x=>x.id===c.lead_id);return [l?.full_name,l?.phone_e164].join(' ').toLowerCase().includes(searchTerm.toLowerCase())}).map(c=>{const l=leads.find(x=>x.id===c.lead_id);const last=messages.filter(m=>m.conversation_id===c.id).at(-1);return <button key={c.id} onClick={()=>setSelectedConversation(c.id)} className={`w-full text-start p-4 border-b border-slate-50 hover:bg-slate-50 ${selectedConversation===c.id?'bg-emerald-50/70':''}`}><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 grid place-items-center font-bold">{(l?.full_name||l?.phone_e164||'?')[0]}</div><div className="flex-1 min-w-0"><div className="font-semibold text-sm truncate">{l?.full_name||l?.phone_e164}</div><div className="text-xs text-slate-400 truncate mt-1">{last?.body||t.noMessages}</div></div><span className="w-2 h-2 rounded-full bg-emerald-500"/></div></button>})}{conversations.length===0&&<p className="p-8 text-center text-slate-400 text-sm">{t.noData}</p>}</div></section><section className="flex flex-col min-h-[520px]"><div className="p-4 border-b border-slate-100 flex items-center justify-between"><div><div className="font-bold">{selectedLead?.full_name||selectedLead?.phone_e164||t.chooseConversation}</div><div className="text-xs text-slate-400 mt-1">{selectedLead?.phone_e164}</div></div>{selectedConversationRow&&<button onClick={toggleTakeover} className={`text-xs px-3 py-2 rounded-lg ${selectedConversationRow.is_human_takeover?'bg-amber-50 text-amber-700':'bg-emerald-50 text-emerald-700'}`}>{selectedConversationRow.is_human_takeover?t.human:t.ai}</button>}</div><div className="flex-1 p-4 space-y-3 overflow-y-auto bg-[#f8faf9]">{visibleMessages.map(m=><div key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm ${m.direction==='inbound'?'bg-white border border-slate-100 me-auto':'bg-emerald-100 text-emerald-950 ms-auto'}`}><p className="whitespace-pre-wrap">{m.body}</p><p className="text-[10px] opacity-50 mt-2">{new Date(m.created_at).toLocaleString(lang)}</p></div>)}{selectedConversationRow&&visibleMessages.length===0&&<p className="text-center text-slate-400 text-sm mt-20">{t.noMessages}</p>}{!selectedConversationRow&&<p className="text-center text-slate-400 text-sm mt-20">{t.chooseConversation}</p>}</div>{selectedConversationRow&&<form onSubmit={sendReply} className="p-3 border-t border-slate-100 flex gap-2"><input value={messageDraft} onChange={e=>setMessageDraft(e.target.value)} placeholder={t.sendMessage} className="flex-1 h-11 px-4 bg-slate-50 rounded-xl outline-none text-sm"/><button className="w-11 h-11 rounded-xl bg-emerald-700 text-white grid place-items-center"><Send size={18}/></button></form>}</section></div>}
            {tab==='quotes' && <section className="bg-white border border-slate-100 rounded-2xl p-6"><div className="flex justify-between items-center mb-5"><div><h2 className="font-bold text-lg">{t.quotes}</h2><p className="text-sm text-slate-400 mt-1">{t.createQuote}</p></div><button onClick={()=>setModal('quote')} className="px-4 h-11 rounded-xl bg-emerald-700 text-white text-sm flex items-center gap-2"><Plus size={16}/>{t.newQuote}</button></div><p className="text-sm text-slate-400">{t.noQuotes}</p></section>}
            {tab==='settings' && <div className="grid xl:grid-cols-2 gap-5"><form onSubmit={saveSettings} className="bg-white border border-slate-100 rounded-2xl p-6 space-y-4"><div className="flex items-center gap-3 mb-2"><Building2 className="text-emerald-700"/><h2 className="font-bold text-lg">{t.settings}</h2></div><label className="block text-sm font-medium">{t.companyName}<input value={settingsName} onChange={e=>setSettingsName(e.target.value)} required minLength={2} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm font-medium">{t.currencyCode}<input value={settingsCurrency} onChange={e=>setSettingsCurrency(e.target.value.toUpperCase())} maxLength={3} minLength={3} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl uppercase" dir="ltr"/></label><label className="block text-sm font-medium">{t.maxDiscount}<input type="number" min="0" max="100" value={maxDiscount} onChange={e=>setMaxDiscount(Number(e.target.value))} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm font-medium">{t.replyStyle}<select value={replyStyle} onChange={e=>setReplyStyle(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl">{['professional','friendly','concise','formal','custom'].map(s=><option key={s} value={s}>{s}</option>)}</select></label><label className="block text-sm font-medium">{t.instructions}<textarea value={instructions} onChange={e=>setInstructions(e.target.value)} rows={4} className="mt-2 w-full p-3 border border-slate-200 rounded-xl"/></label><button disabled={!isAdmin} className="h-11 px-5 bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-40">{t.save}</button></form><form onSubmit={saveWhatsApp} className="bg-white border border-slate-100 rounded-2xl p-6 space-y-4"><div className="flex items-center gap-3"><Smartphone className="text-emerald-700"/><h2 className="font-bold text-lg">{t.connectWhatsApp}</h2></div><p className="text-sm text-slate-500">{t.connectMeta}</p><label className="block text-sm font-medium">{t.phoneId}<input value={waPhoneId} onChange={e=>setWaPhoneId(e.target.value)} required className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl" dir="ltr"/></label><label className="block text-sm font-medium">{t.displayPhone}<input value={waDisplayPhone} onChange={e=>setWaDisplayPhone(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl" dir="ltr"/></label><label className="block text-sm font-medium">{t.accessToken}<span className="mt-2 flex border border-slate-200 rounded-xl overflow-hidden"><input type={showToken?'text':'password'} value={waToken} onChange={e=>setWaToken(e.target.value)} required minLength={20} className="flex-1 h-11 px-3 outline-none" dir="ltr"/><button type="button" onClick={()=>setShowToken(!showToken)} className="px-3 text-slate-400">{showToken?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label><p className="text-xs text-slate-400 flex items-center gap-2"><ShieldCheck size={15}/>{t.connectHint}</p><button disabled={!isAdmin} className="h-11 px-5 bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-40">{t.saveChannel}</button></form></div>}
            {tab==='billing' && <div className="space-y-5"><div className="bg-white border border-slate-100 rounded-2xl p-6"><h2 className="font-bold text-lg mb-2">{t.plan}</h2><p className="text-slate-500 text-sm">{plans.find(p=>p.code==='free')?.name_ar || 'Free'} · {tenant.name}</p><div className="grid sm:grid-cols-3 gap-4 mt-6"><Stat icon={Users} label={t.members} value={members.filter(m=>m.tenant_id===tenant.id).length}/><Stat icon={Smartphone} label={t.channels} value="0"/><Stat icon={Zap} label={t.monthlyMessages} value={plans.find(p=>p.code==='free')?.monthly_ai_messages ?? 300}/></div></div><div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">{plans.map(p=><div key={p.code} className={`bg-white rounded-2xl border p-5 ${p.code==='free'?'border-emerald-300 ring-1 ring-emerald-100':'border-slate-100'}`}><h3 className="font-bold">{lang==='ar'?p.name_ar:p.name_en}</h3><div className="text-2xl font-bold mt-3">{p.monthly_price===0?(lang==='ar'?'مجاني':'Free'):money(p.monthly_price,p.currency_code)}<span className="text-xs text-slate-400 font-normal"> / {lang==='ar'?'شهر':'month'}</span></div><p className="text-xs text-slate-500 mt-3">{p.max_members} {t.members}</p><p className="text-xs text-slate-500 mt-2">{p.max_channels} {t.channels}</p><p className="text-xs text-slate-500 mt-2">{p.monthly_ai_messages.toLocaleString()} {t.monthlyMessages}</p><span className="inline-flex mt-5 px-3 py-1.5 rounded-lg bg-slate-100 text-xs text-slate-600">{p.code==='free'?(lang==='ar'?'الخطة الحالية':'Current plan'):(lang==='ar'?'قريباً':'Coming soon')}</span></div>)}</div></div>}
          </div>
        </main>
      </div>
      {modal && <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"><div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto"><div className="flex items-center justify-between mb-5"><h3 className="font-bold text-lg">{modal==='lead'?t.addLead:modal==='product'?t.addProduct:t.newQuote}</h3><button onClick={()=>setModal(null)}><X className="text-slate-400"/></button></div>{modal==='lead'&&<form onSubmit={addLead} className="space-y-4"><label className="block text-sm">{t.customerName}<input required value={formName} onChange={e=>setFormName(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm">{t.phone}<input required value={formPhone} onChange={e=>setFormPhone(e.target.value)} placeholder="+967..." dir="ltr" className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm">{t.email}<input type="email" value={formEmail} onChange={e=>setFormEmail(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><button className="w-full h-11 bg-emerald-700 text-white rounded-xl font-semibold">{t.add}</button></form>}{modal==='product'&&<form onSubmit={addProduct} className="space-y-4"><label className="block text-sm">{t.name}<input required value={formName} onChange={e=>setFormName(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm">{t.type}<select value={formType} onChange={e=>setFormType(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"><option value="product">{t.product}</option><option value="service">{t.type}</option></select></label><label className="block text-sm">{t.price}<input type="number" min="0" step="0.01" required value={formPrice} onChange={e=>setFormPrice(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm">{t.description}<textarea value={formDescription} onChange={e=>setFormDescription(e.target.value)} rows={3} className="mt-2 w-full p-3 border border-slate-200 rounded-xl"/></label><button className="w-full h-11 bg-emerald-700 text-white rounded-xl font-semibold">{t.add}</button></form>}{modal==='quote'&&<form onSubmit={createQuote} className="space-y-4"><label className="block text-sm">{t.selectLead}<select required value={quoteLead} onChange={e=>setQuoteLead(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"><option value="">—</option>{leads.map(l=><option key={l.id} value={l.id}>{l.full_name||l.phone_e164}</option>)}</select></label><label className="block text-sm">{t.selectProduct}<select required value={quoteProduct} onChange={e=>setQuoteProduct(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"><option value="">—</option>{catalog.filter(p=>p.is_available).map(p=><option key={p.id} value={p.id}>{p.name} · {money(Number(p.unit_price))}</option>)}</select></label><label className="block text-sm">{t.quantity}<input required type="number" min="0.001" step="0.001" value={quoteQty} onChange={e=>setQuoteQty(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><label className="block text-sm">{t.discount}<input type="number" min="0" max="100" step="0.5" value={quoteDiscount} onChange={e=>setQuoteDiscount(e.target.value)} className="mt-2 w-full h-11 px-3 border border-slate-200 rounded-xl"/></label><button className="w-full h-11 bg-emerald-700 text-white rounded-xl font-semibold">{t.createQuote}</button></form>}</div></div>}
    </div>
  );
}

export default App;
