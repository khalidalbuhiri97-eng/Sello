// Keep model selection local: discovering the model catalog on every cold Edge
// isolate adds several seconds before the actual customer reply can be generated.
const FALLBACK_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash"];

export async function geminiModelCandidates(_apiKey: string, preferred = ""): Promise<string[]> {
  const configured = String(preferred || "").trim();
  return Array.from(new Set([configured, ...FALLBACK_MODELS])).filter(Boolean).slice(0, 3);
}

export async function geminiGenerateContent(apiKey: string, model: string, payload: unknown) {
  const candidates = await geminiModelCandidates(apiKey, model);
  let lastError = "Gemini request failed.";
  for (const candidate of candidates) {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(candidate) +
        ":generateContent?key=" + encodeURIComponent(apiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (response.ok) return data;
    lastError = data?.error?.message || "Gemini request failed with status " + response.status;
    // Move directly to the next known model instead of sleeping and retrying
    // the same model; this keeps provider/model failures from stalling a chat.
    if ([400, 403, 404, 429].includes(response.status) || response.status >= 500) continue;
    throw new Error(lastError);
  }
  throw new Error(lastError);
}
