import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createAdminClient, validateCaller } from "../_shared/auth.ts";
import { jsonResponse, optionsResponse, corsHeaders } from "../_shared/http.ts";
import * as XLSX from "npm:xlsx@0.18.5";

function addSheet(workbook: XLSX.WorkBook, name: string, headers: string[], rows: unknown[][] = []) {
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet["!cols"] = headers.map((h) => ({ wch: Math.max(14, Math.min(32, h.length + 4)) }));
  if (sheet["!ref"]) {
    for (let c = 0; c < headers.length; c++) {
      const cell = XLSX.utils.encode_cell({ r: 0, c });
      if (sheet[cell]) sheet[cell].s = { font: { bold: true }, alignment: { horizontal: "center" } };
    }
    sheet["!autofilter"] = { ref: sheet["!ref"] };
  }
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return optionsResponse();
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\\s+/i, "").trim();
  if (!bearer) return jsonResponse({ error: "Authentication required" }, 401);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !service) return jsonResponse({ error: "Supabase server configuration is incomplete." }, 503);
  const admin = createAdminClient(url, service);
  const caller = await validateCaller(bearer, url, anon);
  if (caller.error) return jsonResponse({ error: caller.error }, caller.error.includes("not configured") ? 503 : 401);
  const actorId = caller.actorId;

  const body = await req.jsonResponse().catch(() => ({}));
  const tenantId = String(body?.tenant_id || "");
  const mode = body?.mode === "data" ? "data" : "template";
  if (!tenantId) return jsonResponse({ error: "tenant_id is required." }, 400);
  const { data: tenant } = await admin.from("tenants").select("id,name,currency_code")
    .eq("id", tenantId).maybeSingle();
  if (!tenant) return jsonResponse({ error: "Workspace not found." }, 404);
  if (actorId) {
    const { data: member } = await admin.from("tenant_members").select("role")
      .eq("tenant_id", tenantId).eq("user_id", actorId).maybeSingle();
    if (!member) return jsonResponse({ error: "Workspace access denied." }, 403);
  }

  const workbook = XLSX.utils.book_new();
  const invoiceHeaders = ["Invoice Number", "Supplier", "Issue Date (YYYY-MM-DD)", "Currency", "Subtotal", "Tax", "Discount", "Total", "Status", "Needs Human Review", "Notes"];
  const invoiceItemHeaders = ["Invoice Number", "Description", "SKU", "Quantity", "Unit Price", "Line Total", "Confidence", "Unclear Fields"];
  const quoteHeaders = ["Quote Number", "Lead ID", "Status", "Currency", "Subtotal", "Requested Discount %", "Applied Discount %", "Discount Amount", "Tax %", "Tax Amount", "Total", "Valid Until", "Notes"];
  const quoteItemHeaders = ["Quote Number", "Item", "SKU", "Quantity", "Unit Price", "Line Total"];

  let invoiceRows: unknown[][] = [];
  let invoiceItemRows: unknown[][] = [];
  let quoteRows: unknown[][] = [];
  let quoteItemRows: unknown[][] = [];

  if (mode === "data") {
    const [{ data: invoices, error: invoiceError }, { data: quotes, error: quoteError }] = await Promise.all([
      admin.from("invoices").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(5000),
      admin.from("quotes").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(5000),
    ]);
    if (invoiceError) return jsonResponse({ error: invoiceError.message }, 500);
    if (quoteError) return jsonResponse({ error: quoteError.message }, 500);
    const invoiceIds = (invoices || []).map((x: any) => x.id);
    const quoteIds = (quotes || []).map((x: any) => x.id);
    const [{ data: invoiceItems, error: invoiceItemsError }, { data: quoteItems, error: quoteItemsError }] = await Promise.all([
      invoiceIds.length ? admin.from("invoice_items").select("*").eq("tenant_id", tenantId).in("invoice_id", invoiceIds) : Promise.resolve({ data: [], error: null } as any),
      quoteIds.length ? admin.from("quote_items").select("*").eq("tenant_id", tenantId).in("quote_id", quoteIds) : Promise.resolve({ data: [], error: null } as any),
    ]);
    if (invoiceItemsError) return jsonResponse({ error: invoiceItemsError.message }, 500);
    if (quoteItemsError) return jsonResponse({ error: quoteItemsError.message }, 500);

    const invoiceNumberById = new Map((invoices || []).map((x: any) => [x.id, x.invoice_number || x.id]));
    const quoteNumberById = new Map((quotes || []).map((x: any) => [x.id, x.quote_number]));
    invoiceRows = (invoices || []).map((x: any) => [
      x.invoice_number || "", x.supplier_name || "", x.issue_date || "", x.currency_code,
      Number(x.subtotal), Number(x.tax_amount), Number(x.discount_amount), Number(x.total),
      x.status, Boolean(x.needs_human_review), x.review_notes || "",
    ]);
    invoiceItemRows = (invoiceItems || []).map((x: any) => [
      invoiceNumberById.get(x.invoice_id), x.description, x.sku || "", Number(x.quantity),
      Number(x.unit_price), Number(x.line_total), Number(x.confidence || 0),
      (x.unclear_fields || []).join(", "),
    ]);
    quoteRows = (quotes || []).map((x: any) => [
      x.quote_number, x.lead_id, x.status, x.currency_code, Number(x.subtotal),
      Number(x.requested_discount_percent), Number(x.applied_discount_percent),
      Number(x.discount_amount), Number(x.tax_percent), Number(x.tax_amount),
      Number(x.total), x.valid_until || "", x.notes || "",
    ]);
    quoteItemRows = (quoteItems || []).map((x: any) => [
      quoteNumberById.get(x.quote_id), x.item_name, x.sku || "", Number(x.quantity),
      Number(x.unit_price), Number(x.line_total),
    ]);
  }

  addSheet(workbook, "Invoices", invoiceHeaders, invoiceRows);
  addSheet(workbook, "Invoice Items", invoiceItemHeaders, invoiceItemRows);
  addSheet(workbook, "Quotes", quoteHeaders, quoteRows);
  addSheet(workbook, "Quote Items", quoteItemHeaders, quoteItemRows);
  addSheet(workbook, "Instructions", ["Field", "Description"], [
    ["Workspace", tenant.name],
    ["Currency", tenant.currency_code],
    ["Template Mode", mode === "template" ? "Blank template for manual entry" : "Exported workspace data"],
    ["Important", "Keep invoice totals and line items consistent. Sello performs deterministic arithmetic checks on imported invoices."],
    ["Privacy", "This workbook contains workspace data only when mode=data. Store it securely."],
  ]);

  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx", compression: true });
  const fileName = mode === "template" ? "sello-accounting-template.xlsx" : "sello-accounting-export.xlsx";
  return new Response(bytes, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="' + fileName + '"',
      "Cache-Control": "no-store",
    },
  });
});
