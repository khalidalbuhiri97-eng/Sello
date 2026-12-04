import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  return json({
    error: "تم إيقاف ربط بوت مستقل لكل شركة. يستخدم Sello بوت Telegram مركزياً واحداً، ويتم ربط الشركة من خلال رابطها الخاص.",
    code: "CENTRAL_TELEGRAM_ONLY",
  }, 410);
});
