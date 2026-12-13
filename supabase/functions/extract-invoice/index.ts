import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createAdminClient, validateCaller } from "../_shared/auth.ts";
import { jsonResponse, optionsResponse } from "../_shared/http.ts";
import { geminiGenerateContent } from "../_shared/gemini.ts";
import { bytesToBase64, sha256Hex } from "../_shared/encoding.ts";
import { auditInvoiceMath, roundMoney } from "../_shared/invoice-math.ts";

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
function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function extractWithGemini(apiKey: string, models: string[], bytes: Uint8Array, mimeType: string, prompt: string) {
  let lastError = "";
  for (const model of [...new Set(models.map((value) => String(value || "").trim()).filter(Boolean))]) {
    try {
      const data = await geminiGenerateContent(apiKey, model, {
        contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType, data: bytesToBase64(bytes) } }] }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json", responseSchema: invoiceSchema },
      });
      const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("").trim();
      if (!text) throw new Error("Gemini returned no invoice data.");
      return { invoice: JSON.parse(text), model };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.warn("Invoice Gemini model failed; trying the next supported model", model, lastError);
    }
  }
  throw new Error("All invoice Gemini models failed: " + (lastError || "no model available"));
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return optionsResponse();
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\\s+/i, "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "Supabase server configuration is incomplete." }, 503);
  if (!geminiKey) return jsonResponse({ error: "GEMINI_API_KEY is not configured." }, 503);
  const internalServiceCall = safeEqual(req.headers.get("apikey") || "", serviceKey);
  if (!bearer && !internalServiceCall) return jsonResponse({ error: "Authentication required." }, 401);
  const admin = createAdminClient(supabaseUrl, serviceKey);
  const caller = internalServiceCall
    ? { actorId: null as string | null, isServiceRole: true, error: null as string | null }
    : await validateCaller(bearer, supabaseUrl, anonKey);
  if (caller.error) return jsonResponse({ error: caller.error }, caller.error.includes("not configured") ? 503 : 401);
  const actorId = caller.actorId;

  const body = await req.json().catch(() => null);
  const tenantId = String(body?.tenant_id || "");
  if (!tenantId) return jsonResponse({ error: "tenant_id is required." }, 400);
  const { data: tenant } = await admin.from("tenants").select("id,is_active").eq("id", tenantId).maybeSingle();
  if (!tenant || !tenant.is_active) return jsonResponse({ error: "Workspace not found or inactive." }, 404);
  if (actorId) {
    const { data: member } = await admin.from("tenant_members").select("role")
      .eq("tenant_id", tenantId).eq("user_id", actorId).maybeSingle();
    if (!member || !["owner", "admin", "accountant"].includes(member.role)) {
      return jsonResponse({ error: "Only workspace owners, admins and accountants can extract invoices." }, 403);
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
    } catch { return jsonResponse({ error: "file_base64 is invalid." }, 400); }
  } else if (body?.storage_path) {
    const path = String(body.storage_path);
    if (!path.startsWith(tenantId + "/")) return jsonResponse({ error: "Storage path must be scoped to this tenant." }, 403);
    const { data, error } = await admin.storage.from("sello-invoices").download(path);
    if (error || !data) return jsonResponse({ error: "Could not read the uploaded invoice file." }, 404);
    mimeType = data.type || mimeType;
    bytes = new Uint8Array(await data.arrayBuffer());
    originalName = path.split("/").pop() || originalName;
  } else {
    return jsonResponse({ error: "Provide file_base64 or a tenant-scoped storage_path." }, 400);
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowedTypes.includes(mimeType)) return jsonResponse({ error: "Unsupported file type." }, 415);
  if (bytes.length < 100 || bytes.length > 20 * 1024 * 1024) return jsonResponse({ error: "File size must be between 100 bytes and 20 MB." }, 413);

  const fingerprint = await sha256Hex(bytes);
  const { data: existingByFingerprint } = await admin.from("invoices").select("id,status,needs_human_review,total,currency_code")
    .eq("tenant_id", tenantId).eq("fingerprint", fingerprint).maybeSingle();
  if (existingByFingerprint) {
    if (body?.storage_path) await admin.storage.from("sello-invoices").remove([String(body.storage_path)]);
    return jsonResponse({ ok: true, duplicate: true, invoice: existingByFingerprint });
  }

  const idempotencyKey = String(body?.idempotency_key || ("invoice:" + fingerprint));
  const reservation = await admin.rpc("check_and_consume_quota", {
    p_tenant_id: tenantId, p_event_type: "invoice_extract", p_idempotency_key: idempotencyKey, p_units: 1,
  });
  if (reservation.error) return jsonResponse({ error: "Could not reserve invoice extraction quota: " + reservation.error.message }, 500);
  if (!reservation.data?.allowed) {
    if (reservation.data?.duplicate) {
      if (body?.storage_path) await admin.storage.from("sello-invoices").remove([String(body.storage_path)]);
      return jsonResponse({ ok: true, duplicate: true, status: reservation.data.status });
    }
    return jsonResponse({ error: "Monthly AI quota exceeded.", quota: reservation.data }, 429);
  }

  let uploadedPath: string | null = null;
  let invoiceId: string | null = null;
  try {
    const flashModels = [
      Deno.env.get("GEMINI_INVOICE_FLASH_MODEL") || "",
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
    ];
    const reviewModels = [
      Deno.env.get("GEMINI_INVOICE_PRO_MODEL") || "",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
    ];
    const prompt = [
      "استخرج بيانات الفاتورة بدقة من الصورة أو PDF. لا تخمن أي رقم غير واضح.",
      "أعد JSON مطابقاً للمخطط. استخدم الأرقام كقيم رقمية، العملة ISO من 3 أحرف.",
      "احسب القيم المقروءة كما هي؛ لا تصلح الأخطاء الحسابية بنفسك في مرحلة الاستخراج.",
      "ضع الحقول غير المقروءة في unclear_fields، وامنح الثقة بين 0 و1.",
      "احرص على quantity وunit_price وline_total لكل بند.",
    ].join("\\n");
    const firstExtraction = await extractWithGemini(geminiKey, flashModels, bytes, mimeType, prompt);
    let extracted = firstExtraction.invoice;
    let finalModel = firstExtraction.model;
    let mathAudit = auditInvoiceMath(extracted);
    const confidence = Number(extracted.overall_confidence ?? extracted.confidence ?? 0);
    let escalated = false;
    if (!mathAudit.passed || confidence < 0.82 || (extracted.unclear_fields || []).length > 0) {
      escalated = true;
      const reviewPrompt = prompt + "\\n\\nهذه محاولة تدقيق ثانية. راجع كل الأرقام والبنود ومجموع الأصناف والضريبة والخصم والإجمالي. أصلح فقط ما تؤيده الصورة. أعد JSON كاملاً.";
      const reviewed = await extractWithGemini(geminiKey, reviewModels, bytes, mimeType, reviewPrompt);
      extracted = reviewed.invoice;
      finalModel = reviewed.model;
      mathAudit = auditInvoiceMath(extracted);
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
      currency_code: currencyCode, subtotal: roundMoney(Number(extracted.subtotal || 0)),
      tax_amount: roundMoney(Number(extracted.tax_amount || 0)), discount_amount: roundMoney(Number(extracted.discount_amount || 0)),
      total: roundMoney(Number(extracted.total || 0)), status: invoiceStatus,
      source: ["upload", "whatsapp", "api"].includes(body?.source) ? body.source : "upload",
      fingerprint, idempotency_key: idempotencyKey, extracted_data: extracted,
      confidence: Number(extracted.confidence ?? finalConfidence), overall_confidence: finalConfidence,
      unclear_fields: unclearFields, math_audit: { ...mathAudit, escalated_to_pro: escalated, final_model: finalModel },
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
        return jsonResponse({ ok: true, duplicate: true, invoice: duplicate });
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
      unit_price: Number(item.unit_price || 0), line_total: roundMoney(Number(item.line_total || 0)),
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

    return jsonResponse({
      ok: true, duplicate: false,
      invoice: {
        id: invoiceId, invoice_number: invoiceNumber, supplier_name: supplierName, currency_code: currencyCode,
        subtotal: roundMoney(Number(extracted.subtotal || 0)), tax_amount: roundMoney(Number(extracted.tax_amount || 0)),
        discount_amount: roundMoney(Number(extracted.discount_amount || 0)), total: roundMoney(Number(extracted.total || 0)),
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
    return jsonResponse({ error: error instanceof Error ? error.message : "Invoice extraction failed." }, 502);
  }
});
