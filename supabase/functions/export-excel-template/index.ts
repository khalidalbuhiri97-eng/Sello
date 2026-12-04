import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as XLSX from "npm:xlsx@0.18.5";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
function isServiceToken(token: string): boolean {
  try {
    const part = token.split(".")[1];
    if (!part) return false;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="))).role === "service_role";
  } catch { return false; }
}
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
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  const bearer = authorization.replace(/^Bearer\\s+/i, "").trim();
  if (!bearer) return json({ error: "Authentication required" }, 401);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !service) return json({ error: "Supabase server configuration is incomplete." }, 503);
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let actorId: string | null = null;
  if (!isServiceToken(bearer)) {
    if (!anon) return json({ error: "Supabase publishable key is not configured." }, 503);
    const userClient = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + bearer } },
    });
    const { data, error } = await userClient.auth.getUser();
    if (error || !data.user) return json({ error: "Invalid user session." }, 401);
    actorId = data.user.id;
  }

  const body = await req.json().catch(() => ({}));
  const tenantId = String(body?.tenant_id || "");
  const mode = body?.mode === "data" ? "data" : "template";
  if (!tenantId) return json({ error: "tenant_id is required." }, 400);
  const { data: tenant } = await admin.from("tenants").select("id,name,currency_code")
    .eq("id", tenantId).maybeSingle();
  if (!tenant) return json({ error: "Workspace not found." }, 404);
  if (actorId) {
    const { data: member } = await admin.from("tenant_members").select("role")
      .eq("tenant_id", tenantId).eq("user_id", actorId).maybeSingle();
    if (!member) return json({ error: "Workspace access denied." }, 403);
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
    if (invoiceError) return json({ error: invoiceError.message }, 500);
    if (quoteError) return json({ error: quoteError.message }, 500);
    const invoiceIds = (invoices || []).map((x: any) => x.id);
    const quoteIds = (quotes || []).map((x: any) => x.id);
    const [{ data: invoiceItems, error: invoiceItemsError }, { data: quoteItems, error: quoteItemsError }] = await Promise.all([
      invoiceIds.length ? admin.from("invoice_items").select("*").eq("tenant_id", tenantId).in("invoice_id", invoiceIds) : Promise.resolve({ data: [], error: null } as any),
      quoteIds.length ? admin.from("quote_items").select("*").eq("tenant_id", tenantId).in("quote_id", quoteIds) : Promise.resolve({ data: [], error: null } as any),
    ]);
    if (invoiceItemsError) return json({ error: invoiceItemsError.message }, 500);
    if (quoteItemsError) return json({ error: quoteItemsError.message }, 500);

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
      ...cors,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="' + fileName + '"',
      "Cache-Control": "no-store",
    },
  });
});
