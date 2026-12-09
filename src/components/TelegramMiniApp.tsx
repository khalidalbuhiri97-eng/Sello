import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, Bot, CheckCheck, Loader2, MessageCircle, Package, Send, Sparkles } from "lucide-react";

declare global {
  interface Window {
    Telegram?: { WebApp?: {
      initData: string;
      initDataUnsafe?: { start_param?: string; user?: { id?: number; first_name?: string; last_name?: string; username?: string } };
      ready: () => void;
      expand: () => void;
      setHeaderColor?: (color: string) => void;
      setBackgroundColor?: (color: string) => void;
      enableClosingConfirmation?: () => void;
      disableClosingConfirmation?: () => void;
      HapticFeedback?: { impactOccurred: (style: string) => void; notificationOccurred: (type: string) => void };
    } };
  }
}

type Message = { id: string; body: string | null; direction: string; sender_type: string; created_at: string; status?: string };
type CatalogItem = { id: string; name: string; description?: string | null; item_type: string; unit_price: number; currency_code: string; metadata?: Record<string, unknown> };
type Payload = {
  brand: { name: string; logo_url?: string | null; assistant_name?: string | null; assistant_avatar_url?: string | null; primary_color?: string; background_color?: string; welcome_message?: string | null; bot_display_name?: string | null };
  config: { show_catalog?: boolean; show_prices?: boolean; welcome_title?: string; welcome_text?: string; quick_questions?: string[] };
  messages: Message[];
  catalog: CatalogItem[];
  conversation_id?: string | null;
  auth?: { provider: string; verified: boolean; display_name?: string; username?: string | null };
};

async function requestMiniApp(payload: { action: "bootstrap" | "refresh" | "send"; init_data: string; key: string; bot_mode?: "central" | "private"; message?: string }) {
  const response = await fetch("/api/telegram-mini-app", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `تعذر الاتصال بخدمة الشركة (HTTP ${response.status}).`);
  if (data?.error) throw new Error(String(data.error));
  return data;
}

const fallbackColor = "#087F5B";
const formatTime = (value: string) => new Intl.DateTimeFormat("ar", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));

export function TelegramMiniApp() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [key, setKey] = useState(() => params.get("key") || "");
  const botMode = params.get("bot") === "private" ? "private" : "central";
  const [initData, setInitData] = useState("");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const color = /^#[0-9a-fA-F]{6}$/.test(payload?.brand?.primary_color || "") ? payload!.brand.primary_color! : fallbackColor;
  const bg = /^#[0-9a-fA-F]{6}$/.test(payload?.brand?.background_color || "") ? payload!.brand.background_color! : "#F2F7F4";

  const call = useCallback(async (action: "bootstrap" | "refresh" | "send", message?: string) => {
    if (!initData || !key) throw new Error("افتح المحادثة من رابط الشركة داخل تيليجرام حتى نتحقق من هويتك.");
    return await requestMiniApp({ action, init_data: initData, key, bot_mode: botMode, message }) as Payload;
  }, [initData, key, botMode]);

  useEffect(() => {
    let alive = true;
    const initialize = async () => {
      try {
        // Telegram's WebApp bridge can become available just after the page script.
        // Wait briefly instead of incorrectly treating a valid Mini App launch as a browser visit.
        let telegram = window.Telegram?.WebApp;
        for (let attempt = 0; !telegram && attempt < 20; attempt++) {
          await new Promise(resolve => window.setTimeout(resolve, 100));
          telegram = window.Telegram?.WebApp;
        }
        if (!telegram) throw new Error("لم يتم العثور على واجهة Telegram. افتح الرابط من زر البوت داخل تطبيق تيليجرام.");
        telegram.ready();
        telegram.expand();
        // Resolve the tenant key only after the Telegram bridge is ready.
        // The bridge may be injected after React first renders the page.
        const launchKey = params.get("key") || telegram.initDataUnsafe?.start_param || "";
        if (launchKey) setKey(launchKey);
        telegram.disableClosingConfirmation?.();
        const signedInitData = telegram.initData || "";
        if (!signedInitData) throw new Error("لم تصل بيانات التحقق من تيليجرام. أغلق التطبيق المصغر وافتحه مجدداً من البوت.");
        const resolvedKey = params.get("key") || telegram.initDataUnsafe?.start_param || key;
        if (!resolvedKey) throw new Error("لوحة الشركة جاهزة، لكن لم يصل معرّف الشركة. افتح رابط شركتك من رسالة البوت أولاً، ثم استخدم زر «لوحة الشركة».");
        setInitData(signedInitData);
        const data = await requestMiniApp({ action: "bootstrap", init_data: signedInitData, key: resolvedKey, bot_mode: botMode });
        if (alive) { setPayload(data as Payload); setError(""); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "تعذر فتح المحادثة.");
      } finally {
        if (alive) setLoading(false);
      }
    };
    void initialize();
    return () => { alive = false; };
  }, [key, params]);

  useEffect(() => {
    if (!payload) return;
    window.Telegram?.WebApp?.setHeaderColor?.(color);
    window.Telegram?.WebApp?.setBackgroundColor?.(bg);
  }, [payload, color, bg]);

  useEffect(() => {
    if (!payload) return;
    const timer = window.setInterval(async () => {
      try {
        const next = await call("refresh");
        setPayload(current => current ? { ...current, ...next, messages: next.messages || current.messages } : next);
      } catch { /* keep the last good conversation visible during brief network interruptions */ }
    }, 4500);
    return () => window.clearInterval(timer);
  }, [payload?.brand?.name, call]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [payload?.messages?.length, sending]);

  const send = async (text = draft) => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true); setError(""); setDraft("");
    try {
      const next = await call("send", message);
      setPayload(next);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("success");
    } catch (e) {
      setDraft(message);
      setError(e instanceof Error ? e.message : "تعذر إرسال الرسالة.");
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred("error");
    } finally { setSending(false); }
  };

  const quickQuestions = payload?.config?.quick_questions || [];
  const catalog = payload?.catalog || [];
  const assistant = payload?.brand?.assistant_name || payload?.brand?.bot_display_name || "المستشار الذكي";

  if (loading) return <div className="telegram-mini-shell grid min-h-[100dvh] place-items-center" style={{ background: bg }}><div className="flex flex-col items-center gap-3 text-slate-500"><Loader2 className="animate-spin" size={30} style={{ color }}/><span className="text-sm font-semibold">نجهّز تجربة شركتك…</span></div></div>;
  if (error && !payload) return <div className="telegram-mini-shell grid min-h-[100dvh] place-items-center p-6" style={{ background: bg }}><div className="w-full max-w-sm rounded-[28px] bg-white p-6 text-center shadow-xl"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><Bot size={28}/></div><h1 className="mt-4 text-xl font-black text-slate-900">تعذر فتح تجربة الشركة</h1><p className="mt-2 text-sm leading-7 text-slate-500">{error}</p><button onClick={() => location.reload()} className="mt-5 w-full rounded-2xl px-4 py-3 text-sm font-bold text-white" style={{ background: color }}>إعادة المحاولة</button></div></div>;

  return <div className="telegram-mini-shell min-h-[100dvh] flex flex-col" dir="rtl" style={{ background: bg }}>
    <header className="sticky top-0 z-20 px-4 pb-4 pt-[max(env(safe-area-inset-top),12px)] text-white shadow-lg" style={{ background: "linear-gradient(125deg, " + color + ", #063E43)" }}>
      <div className="mx-auto flex max-w-2xl items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/20 bg-white/15">
          {payload?.brand?.logo_url ? <img src={payload.brand.logo_url} alt="" className="h-full w-full object-cover"/> : <Bot size={25}/>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5"><h1 className="truncate text-base font-black">{payload?.brand?.name || "الشركة"}</h1><BadgeCheck size={16} className="shrink-0 text-sky-200"/></div>
          <p className="mt-0.5 truncate text-[11px] text-white/75">{assistant} · متاح لمساعدتك</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-bold"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/>{payload?.auth?.verified ? "تم التحقق من حسابك" : "متصل"}</span>
      </div>
    </header>

    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-3 pb-4 pt-4 sm:px-5">
      <section className="overflow-hidden rounded-[26px] bg-white shadow-sm ring-1 ring-black/[.04]">
        <div className="p-4 sm:p-5">
          <div className="flex items-start gap-3">
            {payload?.brand?.assistant_avatar_url ? <img src={payload.brand.assistant_avatar_url} alt="" className="h-11 w-11 rounded-2xl object-cover"/> : <div className="grid h-11 w-11 place-items-center rounded-2xl text-white" style={{ background: color }}><Sparkles size={21}/></div>}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-slate-900">{payload?.config?.welcome_title || "أهلاً بك 👋"}</p>
              <p className="mt-1 text-xs leading-6 text-slate-500">{payload?.config?.welcome_text || payload?.brand?.welcome_message || "يسعدنا مساعدتك. أخبرنا بما تبحث عنه."}</p>
            </div>
          </div>
          {payload?.config?.show_catalog !== false && catalog.length > 0 && <div className="mt-4">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-xs font-black text-slate-800">خدمات ومنتجات مختارة</h2><span className="text-[10px] text-slate-400">{catalog.length} عناصر</span></div>
            <div className="flex snap-x gap-2 overflow-x-auto pb-1">
              {catalog.map(item => <article key={item.id} className="w-[190px] shrink-0 snap-start rounded-2xl border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-white text-slate-500"><Package size={16}/></span><span className="line-clamp-1 text-xs font-bold text-slate-800">{item.name}</span></div>
                {item.description && <p className="mt-2 line-clamp-2 text-[10px] leading-5 text-slate-500">{item.description}</p>}
                {payload?.config?.show_prices !== false && <p className="mt-3 text-sm font-black" style={{ color }}>{new Intl.NumberFormat("ar", { maximumFractionDigits: 2 }).format(item.unit_price)} <span className="text-[10px] font-semibold">{item.currency_code}</span></p>}
                <button onClick={() => void send("أريد معرفة المزيد عن " + item.name)} className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl bg-white px-2 py-2 text-[11px] font-bold shadow-sm" style={{ color }}><MessageCircle size={13}/>استفسر عنها</button>
              </article>)}
            </div>
          </div>}
          {quickQuestions.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{quickQuestions.slice(0,4).map((question,i)=><button key={i} onClick={() => void send(question)} className="rounded-full border px-3 py-2 text-[11px] font-semibold text-slate-600 transition active:scale-95" style={{ borderColor: color + "35" }}>{question}</button>)}</div>}
        </div>
      </section>

      <section className="mt-4 flex min-h-[330px] flex-1 flex-col overflow-hidden rounded-[26px] bg-white shadow-sm ring-1 ring-black/[.04]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl text-white" style={{ background: color }}><MessageCircle size={16}/></span><div><h2 className="text-xs font-black text-slate-900">المحادثة المباشرة</h2><p className="text-[10px] text-slate-400">الذكاء الاصطناعي وفريق الشركة</p></div></div>
          <span className="text-[10px] font-semibold text-emerald-600">محادثتك محفوظة</span>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8FAF9] px-3 py-4 sm:px-4">
          {!payload?.messages?.length && <div className="mx-auto my-8 max-w-[260px] text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white text-slate-300 shadow-sm"><MessageCircle size={22}/></div><p className="mt-3 text-xs font-bold text-slate-600">ابدأ المحادثة الآن</p><p className="mt-1 text-[11px] leading-5 text-slate-400">اكتب سؤالك وسيتولى المستشار الذكي مساعدتك.</p></div>}
          {(payload?.messages || []).map(message => <div key={message.id} className={"flex " + (message.direction === "outbound" ? "justify-start" : "justify-end")}>
            <div className={"max-w-[86%] rounded-[20px] px-3.5 py-2.5 shadow-sm " + (message.direction === "outbound" ? "rounded-tr-md bg-white text-slate-800" : "rounded-tl-md text-white")} style={message.direction === "outbound" ? {} : { background: color }}>
              <p className="whitespace-pre-wrap break-words text-[13px] leading-6">{message.body || "مرفق"}</p>
              <div className={"mt-1.5 flex items-center justify-end gap-1 text-[9px] " + (message.direction === "outbound" ? "text-slate-400" : "text-white/70")}>
                {message.sender_type === "human" ? "موظف الشركة" : message.sender_type === "agent" ? assistant : "أنت"}
                <span>·</span><span>{formatTime(message.created_at)}</span>
                {message.direction !== "outbound" && <CheckCheck size={12}/>}
              </div>
            </div>
          </div>)}
          {sending && <div className="flex justify-end"><div className="flex items-center gap-2 rounded-2xl bg-white px-3 py-2 text-xs text-slate-400 shadow-sm"><span className="flex gap-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:120ms]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:240ms]"/></span>يكتب المستشار…</div></div>}
          <div ref={bottomRef}/>
        </div>
        {error && <p className="border-t border-rose-100 bg-rose-50 px-4 py-2 text-[11px] text-rose-700">{error}</p>}
        <form onSubmit={e => { e.preventDefault(); void send(); }} className="flex items-center gap-2 border-t border-slate-100 bg-white p-3">
          <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="اكتب رسالتك هنا…" className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-right text-sm text-slate-800 outline-none transition focus:border-emerald-400 focus:bg-white" maxLength={4000}/>
          <button disabled={!draft.trim() || sending} aria-label="إرسال الرسالة" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white shadow-md transition disabled:opacity-40" style={{ background: color }}><Send size={18}/></button>
        </form>
      </section>
      <p className="pb-2 pt-3 text-center text-[9px] font-medium text-slate-400">مدعوم بواسطة Sello · محادثة آمنة ومستمرة</p>
    </main>
  </div>;
}
