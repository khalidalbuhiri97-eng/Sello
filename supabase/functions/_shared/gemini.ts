let cachedModels: { expiresAt: number; models: string[] } | null = null;
let modelDiscoveryInFlight: Promise<string[]> | null = null;

export async function geminiModelCandidates(apiKey: string, preferred = ""): Promise<string[]> {
  const configured = String(preferred || "").trim();
  if (cachedModels && cachedModels.expiresAt > Date.now()) {
    return Array.from(new Set([configured, ...cachedModels.models])).filter(Boolean).slice(0, 4);
  }
  if (modelDiscoveryInFlight) {
    const shared = await modelDiscoveryInFlight;
    return Array.from(new Set([configured, ...shared])).filter(Boolean).slice(0, 4);
  }
  modelDiscoveryInFlight = discoverGeminiModels(apiKey, configured);
  try {
    const models = await modelDiscoveryInFlight;
    cachedModels = { expiresAt: Date.now() + 30 * 60 * 1000, models };
    return models;
  } finally {
    modelDiscoveryInFlight = null;
  }
}

async function discoverGeminiModels(apiKey: string, configured: string): Promise<string[]> {
  const configured = String(preferred || "").trim();
  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(apiKey),
      { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(4500) },
    );
    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      const available = (Array.isArray(data?.models) ? data.models : [])
        .filter((item: any) =>
          Array.isArray(item.supportedGenerationMethods) &&
          item.supportedGenerationMethods.includes("generateContent") &&
          /gemini-.*flash/i.test(String(item.name || "")) &&
          !/(embedding|tts|aqa|robotics|experimental|preview)/i.test(String(item.name || ""))
        )
        .map((item: any) => String(item.name || "").replace(/^models\//, ""))
        .filter(Boolean);
      const ordered = available.sort((a: string, b: string) => {
        const av = Number((a.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || 0);
        const bv = Number((b.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || 0);
        return bv - av || a.localeCompare(b);
      });
      return Array.from(new Set([configured, ...ordered])).filter(Boolean).slice(0, 4);
    }
  } catch (error) {
    console.warn("Gemini model discovery unavailable; using stable fallbacks", error);
  }
  return Array.from(new Set([configured, "gemini-2.5-flash", "gemini-2.0-flash"])).filter(Boolean).slice(0, 2);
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
      },
    );
    const data = await response.json().catch(() => ({}));
    if (response.ok) return data;
    lastError = data?.error?.message || "Gemini request failed with status " + response.status;
    if ([400, 403, 404].includes(response.status)) continue;
    if (response.status === 429 || response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      continue;
    }
    throw new Error(lastError);
  }
  throw new Error(lastError);
}
