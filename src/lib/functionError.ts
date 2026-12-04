export async function getFunctionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const value = error as { message?: string; context?: unknown; status?: number } | null;
  const context = value?.context as {
    clone?: () => Response;
    json?: () => Promise<unknown>;
    text?: () => Promise<string>;
    status?: number;
  } | undefined;

  if (context) {
    let payload: any = null;
    try {
      const response = typeof context.clone === "function" ? context.clone() : context as Response;
      if (typeof response.json === "function") payload = await response.json();
    } catch {
      try {
        const response = typeof context.clone === "function" ? context.clone() : context as Response;
        if (typeof response.text === "function") {
          const raw = await response.text();
          try { payload = JSON.parse(raw); } catch { payload = { error: raw }; }
        }
      } catch {
        // Keep the safe fallback below when the response body is unavailable.
      }
    }

    const detail = payload?.error || payload?.message || payload?.msg || payload?.details;
    if (typeof detail === "string" && detail.trim()) return detail.trim();
    const status = Number((context as any).status || value?.status || 0);
    if (status) return fallback + " (HTTP " + status + ")";
  }

  const message = typeof value?.message === "string" ? value.message.trim() : "";
  if (message && !/edge function returned a non-2xx status code/i.test(message)) return message;
  return fallback;
}
