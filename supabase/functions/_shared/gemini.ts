export async function geminiGenerateContent(apiKey: string, model: string, payload: unknown) {
  const preferred = String(model || "").trim() || "gemini-2.5-flash";
  const candidates = Array.from(new Set([
    preferred,
    "gemini-2.5-flash",
    "gemini-3.5-flash-lite",
  ]));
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
    throw new Error(lastError);
  }
  throw new Error(lastError);
}
