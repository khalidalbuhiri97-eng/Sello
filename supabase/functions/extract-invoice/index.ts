import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function isServiceToken(token: string): boolean {
  try {
    const part = token.split(".")[1];
    if (!part) return false;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="))).role === "service_role";
  } catch { return false; }
}
function round2(value: number): number { return Math.round((value + Number.EPSILON) * 100) / 100; }
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}
async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const invoiceSchema = {
  type: "OBJECT",
  properties: {
    invoice_number: { type: "STRING" },
    supplier_name: { type: "STRING" },
    issue_date: { type: "STRING", description: "YYYY-MM-DD, or empty if unclear." },
    currency_code: { type: "STRING", description: "Three-letter ISO currency code." },
    subtotal: { type: "NUMBER" },
    tax_amount: { type: "NUMBER" },
    discount_amount: { type: "NUMBER" },
    total: { type: "NUMBER" },
    confidence: { type: "NUMBER" },
    overall_confidence: { type: "NUMBER" },
    unclear_fields: { type: "ARRAY", items: { type: "STRING" } },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          description: { type: "STRING" },
          sku: { type: "STRING" },
          quantity: { type: "NUMBER" },
          unit_price: { type: "NUMBER" },
          line_total: { type: "NUMBER" },
          confidence: { type: "NUMBER" },
          unclear_fields: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["description", "quantity", "unit_price", "line_total", "confidence"],
      },
    },
  },
  required: ["supplier_name", "currency_code", "subtotal", "tax_amount", "discount_amount", "total", "confidence", "overall_confidence", "unclear_fields", "items"],
};
async function extractWithGemini(apiKey: string, model: string, bytes: Uint8Array, mimeType: string, prompt: string) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) +
      ":generateContent?key=" + encodeURIComponent(apiKey),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType, data: toBase64(bytes) } }] }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json", responseSchema: invoiceSchema },
      }),
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || model + " extraction failed.");
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("").trim();
  if (!text) throw new Error("Gemini returned no invoice data.");
  return JSON.parse(text);
}
function auditMath(doc: any) {
  const items = Array.isArray(doc.items) ? doc.items : [];
  const itemAudits = items.map((item: any, index: number) => {
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unit_price);
    const stated = Number(item.line_total);
    const expected = round2(quantity * unitPrice);
    const difference = round2(stated - expected);
    return { index, description: String(item.description || ""), expected_line_total: expected, stated_line_total: stated, difference, passed: Number.isFinite(expected) && Math.abs(difference) <= 0.02 };
  });
  const calculatedSubtotal = round2(itemAudits.reduce((sum: number, item: any) => sum + item.expected_line_total, 0));
  const statedSubtotal = round2(Number(doc.subtotal || 0));
  const calculatedTotal = round2(statedSubtotal + Number(doc.tax_amount || 0) - Number(doc.discount_amount || 0));
  const statedTotal = round2(Number(doc.total || 0));
  const subtotalDifference = round2(statedSubtotal - calculatedSubtotal);
  const totalDifference = round2(statedTotal - calculatedTotal);
  const passed = itemAudits.every((x: any) => x.passed) &&
    Math.abs(subtotalDifference) <= 0.02 && Math.abs(totalDifference) <= 0.02;
  return {
    passed, currency_rounding_tolerance: 0.02, calculated_subtotal: calculatedSubtotal,
    stated_subtotal: statedSubtotal, subtotal_difference: subtotalDifference,
    calculated_total: calculatedTotal, stated_total: statedTotal, total_difference: totalDifference,
    item_audits: itemAudits,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\\s+/i, "").trim();
  if (!bearer) return json({ error: "Authentication required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Supabase server configuration is incomplete." }, 503);
  if (!geminiKey) return json({ error: "GEMINI_API_KEY is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let actorId: string | null = null;
  if (!isServiceToken(bearer)) {
    if (!anonKey) return json({ error: "Supabase publishable key is not configured." }, 503);
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + bearer } },
    });
    const { data, error } = await userClient.auth.getUser();
    if (error || !data.user) return json({ error: "Invalid user session." }, 401);
    actorId = data.user.id;
  }

  const body = await req.json().catch(() => null);
  const tenantId = String(body?.tenant_id || "");
  if (!tenantId) return json({ error: "tenant_id is required." }, 400);
  const { data: tenant } = await admin.from("tenants").select("id,is_active").eq("id", tenantId).maybeSingle();
  if (!tenant || !tenant.is_active) return json({ error: "Workspace not found or inactive." }, 404);
  if (actorId) {
    const { data: member } = await admin.from("tenant_members").select("role")
      .eq("tenant_id", tenantId).eq("user_id", actorId).maybeSingle();
    if (!member || !["owner", "admin", "accountant"].includes(member.role)) {
      return json({ error: "Only workspace owners, admins and accountants can extract invoices." }, 403);
    }
  }

  let bytes: Uint8Array;
  let mimeType = String(body?.mime_type || "image/jpeg").toLowerCase();
  let originalName = String(body?.file_name || "invoice");
  if (body?.file_base64) {
    try {
      const raw = String(body.file_base64).replace(/^data:[^;]+;base64,/, "").replace(/\\s/g, "");
      const binary = atob(raw);
      bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    } catch { return json({ error: "file_base64 is invalid." }, 400); }
  } else if (body?.storage_path) {
    const path = String(body.storage_path);
    if (!path.startsWith(tenantId + "/")) return json({ error: "Storage path must be scoped to this tenant." }, 403);
    const { data, error } = await admin.storage.from("sello-invoices").download(path);
    if (error || !data) return json({ error: "Could not read the uploaded invoice file." }, 404);
    mimeType = data.type || mimeType;
    bytes = new Uint8Array(await data.arrayBuffer());
    originalName = path.split("/").pop() || originalName;
  } else {
    return json({ error: "Provide file_base64 or a tenant-scoped storage_path." }, 400);
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowedTypes.includes(mimeType)) return json({ error: "Unsupported file type." }, 415);
  if (bytes.length < 100 || bytes.length > 20 * 1024 * 1024) return json({ error: "File size must be between 100 bytes and 20 MB." }, 413);

  const fingerprint = await sha256(bytes);
  const { data: existingByFingerprint } = await admin.from("invoices").select("id,status,needs_human_review,total,currency_code")
    .eq("tenant_id", tenantId).eq("fingerprint", fingerprint).maybeSingle();
  if (existingByFingerprint) {
    if (body?.storage_path) await admin.storage.from("sello-invoices").remove([String(body.storage_path)]);
    return json({ ok: true, duplicate: true, invoice: existingByFingerprint });
  }

  const idempotencyKey = String(body?.idempotency_key || ("invoice:" + fingerprint));
  const reservation = await admin.rpc("check_and_consume_quota", {
    p_tenant_id: tenantId, p_event_type: "invoice_extract", p_idempotency_key: idempotencyKey, p_units: 1,
  });
  if (reservation.error) return json({ error: "Could not reserve invoice extraction quota: " + reservation.error.message }, 500);
  if (!reservation.data?.allowed) {
    if (reservation.data?.duplicate) {
      if (body?.storage_path) await admin.storage.from("sello-invoices").remove([String(body.storage_path)]);
      return json({ ok: true, duplicate: true, status: reservation.data.status });
    }
    return json({ error: "Monthly AI quota exceeded.", quota: reservation.data }, 429);
  }

  let uploadedPath: string | null = null;
  let invoiceId: string | null = null;
  try {
    const flashModel = Deno.env.get("GEMINI_INVOICE_FLASH_MODEL") || "gemini-2.5-flash";
    const proModel = Deno.env.get("GEMINI_INVOICE_PRO_MODEL") || "gemini-2.5-pro";
    const prompt = [
      "استخرج بيانات الفاتورة بدقة من الصورة أو PDF. لا تخمن أي رقم غير واضح.",
      "أعد JSON مطابقاً للمخطط. استخدم الأرقام كقيم رقمية، العملة ISO من 3 أحرف.",
      "احسب القيم المقروءة كما هي؛ لا تصلح الأخطاء الحسابية بنفسك في مرحلة الاستخراج.",
      "ضع الحقول غير المقروءة في unclear_fields، وامنح الثقة بين 0 و1.",
      "احرص على quantity وunit_price وline_total لكل بند.",
    ].join("\\n");
    let extracted = await extractWithGemini(geminiKey, flashModel, bytes, mimeType, prompt);
    let mathAudit = auditMath(extracted);
    const confidence = Number(extracted.overall_confidence ?? extracted.confidence ?? 0);
    let escalated = false;
    if (!mathAudit.passed || confidence < 0.82 || (extracted.unclear_fields || []).length > 0) {
      escalated = true;
      const reviewPrompt = prompt + "\\n\\nهذه محاولة تدقيق ثانية. راجع كل الأرقام والبنود ومجموع الأصناف والضريبة والخصم والإجمالي. أصلح فقط ما تؤيده الصورة. أعد JSON كاملاً.";
      extracted = await extractWithGemini(geminiKey, proModel, bytes, mimeType, reviewPrompt);
      mathAudit = auditMath(extracted);
    }

    const finalConfidence = Number(extracted.overall_confidence ?? extracted.confidence ?? 0);
    const unclearFields = Array.isArray(extracted.unclear_fields) ? extracted.unclear_fields.map(String) : [];
    const needsHumanReview = !mathAudit.passed || finalConfidence < 0.82 || unclearFields.length > 0;
    const invoiceStatus = needsHumanReview ? "review_required" : "extracted";
    const invoiceNumber = String(extracted.invoice_number || "").trim() || null;
    const supplierName = String(extracted.supplier_name || "").trim() || null;
    const currencyCode = String(extracted.currency_code || "USD").toUpperCase().slice(0, 3);
    const invoiceInsert = await admin.from("invoices").insert({
      tenant_id: tenantId, invoice_number: invoiceNumber, supplier_name: supplierName,
      issue_date: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(extracted.issue_date || "")) ? extracted.issue_date : null,
      currency_code: currencyCode, subtotal: round2(Number(extracted.subtotal || 0)),
      tax_amount: round2(Number(extracted.tax_amount || 0)), discount_amount: round2(Number(extracted.discount_amount || 0)),
      total: round2(Number(extracted.total || 0)), status: invoiceStatus,
      source: ["upload", "whatsapp", "api"].includes(body?.source) ? body.source : "upload",
      fingerprint, idempotency_key: idempotencyKey, extracted_data: extracted,
      confidence: Number(extracted.confidence ?? finalConfidence), overall_confidence: finalConfidence,
      unclear_fields: unclearFields, math_audit: { ...mathAudit, escalated_to_pro: escalated, final_model: escalated ? proModel : flashModel },
      needs_human_review: needsHumanReview, created_by: actorId,
    }).select("id").single();
    if (invoiceInsert.error) {
      if (invoiceInsert.error.code === "23505") {
        const { data: duplicate } = await admin.from("invoices").select("id,status,needs_human_review,total,currency_code")
          .eq("tenant_id", tenantId).eq("fingerprint", fingerprint).maybeSingle();
        await admin.rpc("finalize_quota_usage", {
          p_tenant_id: tenantId, p_event_type: "invoice_extract", p_idempotency_key: idempotencyKey,
          p_success: false, p_result: { duplicate: true },
        });
        return json({ ok: true, duplicate: true, invoice: duplicate });
      }
      throw invoiceInsert.error;
    }
    invoiceId = invoiceInsert.data.id;

    const extension = mimeType === "application/pdf" ? "pdf" : mimeType.split("/")[1] === "jpeg" ? "jpg" : mimeType.split("/")[1];
    uploadedPath = body?.storage_path ? String(body.storage_path) : tenantId + "/" + invoiceId + "/source." + extension;
    if (!body?.storage_path) {
      const upload = await admin.storage.from("sello-invoices").upload(uploadedPath, bytes, {
        contentType: mimeType, upsert: false,
      });
      if (upload.error) throw new Error("Invoice extracted but secure file storage failed: " + upload.error.message);
    }

    const items = (Array.isArray(extracted.items) ? extracted.items : []).map((item: any) => ({
      tenant_id: tenantId, invoice_id: invoiceId, description: String(item.description || "بند غير معروف").slice(0, 500),
      sku: String(item.sku || "").slice(0, 100) || null, quantity: Number(item.quantity || 1),
      unit_price: Number(item.unit_price || 0), line_total: round2(Number(item.line_total || 0)),
      confidence: Number(item.confidence ?? 0), unclear_fields: Array.isArray(item.unclear_fields) ? item.unclear_fields.map(String) : [],
    }));
    if (items.length) {
      const itemInsert = await admin.from("invoice_items").insert(items);
      if (itemInsert.error) throw itemInsert.error;
    }
    await admin.from("invoices").update({ source_file_path: uploadedPath }).eq("tenant_id", tenantId).eq("id", invoiceId);

    const finalized = await admin.rpc("finalize_quota_usage", {
      p_tenant_id: tenantId, p_event_type: "invoice_extract", p_idempotency_key: idempotencyKey,
      p_success: true, p_result: { invoice_id: invoiceId, needs_human_review: needsHumanReview },
    });
    if (finalized.error) throw finalized.error;

    return json({
      ok: true, duplicate: false,
      invoice: {
        id: invoiceId, invoice_number: invoiceNumber, supplier_name: supplierName, currency_code: currencyCode,
        subtotal: round2(Number(extracted.subtotal || 0)), tax_amount: round2(Number(extracted.tax_amount || 0)),
        discount_amount: round2(Number(extracted.discount_amount || 0)), total: round2(Number(extracted.total || 0)),
        status: invoiceStatus, confidence: finalConfidence, needs_human_review: needsHumanReview,
        unclear_fields: unclearFields, math_audit: mathAudit, escalated_to_pro: escalated,
      },
    });
  } catch (error) {
    if (invoiceId) {
      await admin.from("invoice_items").delete().eq("tenant_id", tenantId).eq("invoice_id", invoiceId);
      await admin.from("invoices").delete().eq("tenant_id", tenantId).eq("id", invoiceId);
    }
    if (uploadedPath) await admin.storage.from("sello-invoices").remove([uploadedPath]);
    await admin.rpc("finalize_quota_usage", {
      p_tenant_id: tenantId, p_event_type: "invoice_extract", p_idempotency_key: idempotencyKey,
      p_success: false, p_result: { error: error instanceof Error ? error.message : "unknown" },
    });
    return json({ error: error instanceof Error ? error.message : "Invoice extraction failed." }, 502);
  }
});
