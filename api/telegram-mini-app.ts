type ApiRequest = { method?: string; body?: unknown };
type ApiResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const anonKey = (
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !anonKey || !/^https:\/\//i.test(supabaseUrl)) {
    return res.status(503).json({ error: "إعدادات الاتصال بخدمة الشركة غير مكتملة على الخادم." });
  }

  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "بيانات الطلب غير صالحة." });
  }

  try {
    const upstream = await fetch(supabaseUrl + "/functions/v1/telegram-mini-app", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "apikey": anonKey,
        "Authorization": "Bearer " + anonKey,
      },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(25000),
      cache: "no-store",
    });
    const text = await upstream.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : {}; }
    catch { data = { error: "استجابة غير مفهومة من خدمة الشركة." }; }
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(upstream.status).json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upstream request failed";
    console.error("Telegram Mini App proxy failed:", message);
    return res.status(502).json({ error: "تعذر الوصول إلى خدمة الشركة من الخادم. حاول مجدداً." });
  }
}
