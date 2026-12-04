import type { AgentContextSnapshot, CatalogItem, Lead, Tenant } from "../types/database";

export function isHumanTakeoverStage(stage: string | null | undefined): boolean {
  return ["human_takeover", "manual", "human_handoff", "paused"].includes(String(stage || "").toLowerCase());
}

export function buildAgentSystemPrompt(tenant: Tenant, catalog: CatalogItem[], lead?: Lead): string {
  const availableItems = catalog.filter((item) => item.is_available);
  const catalogSummary = availableItems.length
    ? availableItems.map((item) =>
        "- " + item.name + ": " + item.unit_price + " " + tenant.currency_code + " / " + item.unit +
        (item.description ? " — " + item.description : ""),
      ).join("\n")
    : "لا توجد منتجات متاحة حالياً في الكتالوج.";
  return [
    "أنت وكيل مبيعات وخدمة عملاء لشركة " + tenant.name + (tenant.industry ? " في مجال " + tenant.industry : "") + ".",
    tenant.sales_persona ? "شخصية البائع وأسلوب التفاوض:\n" + tenant.sales_persona : "",
    "نبرة الحديث: " + tenant.tone + ". العملة: " + tenant.currency_code + ".",
    "الحد الأقصى للخصم: " + tenant.max_discount_percent + "%. لا تتجاوز هذا الحد.",
    tenant.payment_terms ? "شروط الدفع: " + tenant.payment_terms : "",
    tenant.delivery_terms ? "شروط التسليم: " + tenant.delivery_terms : "",
    lead ? "بيانات العميل: " + (lead.full_name || "عميل") + " (" + lead.phone_e164 + ")." : "",
    "الكتالوج المتاح:\n" + catalogSummary,
  ].filter(Boolean).join("\n\n");
}

export function calculateQuoteTotals(
  items: Array<{ unit_price: number; quantity: number }>,
  requestedDiscountPercent: number,
  maxDiscountPercent: number,
  taxPercent = 0,
) {
  const subtotal = Math.round(items.reduce((sum, item) => sum + Math.round(item.unit_price * 100) * Math.round(item.quantity * 10000) / 10000, 0)) / 100;
  const requested = Math.max(0, Math.min(100, Number(requestedDiscountPercent) || 0));
  const appliedDiscountPercent = Math.min(requested, Math.max(0, Math.min(100, maxDiscountPercent)));
  const discountAmount = Math.round(subtotal * appliedDiscountPercent) / 100;
  const taxable = Math.max(0, subtotal - discountAmount);
  const safeTaxPercent = Math.max(0, Math.min(100, Number(taxPercent) || 0));
  const taxAmount = Math.round(taxable * safeTaxPercent) / 100;
  return {
    subtotal: Number(subtotal.toFixed(2)),
    requestedDiscountPercent: requested,
    appliedDiscountPercent,
    discountAmount: Number(discountAmount.toFixed(2)),
    taxAmount: Number(taxAmount.toFixed(2)),
    totalPrice: Number((taxable + taxAmount).toFixed(2)),
    exceedsMaxDiscount: requested > appliedDiscountPercent,
  };
}

export function prepareAgentDispatchPayload(snapshot: AgentContextSnapshot) {
  return {
    tenant_id: snapshot.tenant.id,
    lead_id: snapshot.lead.id,
    should_auto_reply: snapshot.tenant.is_active && !isHumanTakeoverStage(snapshot.lead.stage),
    customer_phone_e164: snapshot.lead.phone_e164,
    max_discount_percent: snapshot.tenant.max_discount_percent,
    currency_code: snapshot.tenant.currency_code,
    catalog_count: snapshot.available_catalog.length,
    history_length: snapshot.recent_messages.length,
  };
}
