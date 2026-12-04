import type { AgentContextSnapshot, CatalogItem, Lead, Tenant } from '../types/database';

/**
 * Helper to verify whether a lead is currently handled automatically by the AI agent
 * or paused for human intervention.
 */
export function isHumanTakeoverStage(stage: string | null | undefined): boolean {
  if (!stage) return false;
  const normalized = stage.toLowerCase();
  return (
    normalized === 'human_takeover' ||
    normalized === 'manual' ||
    normalized === 'human_handoff' ||
    normalized === 'paused'
  );
}

/**
 * Builds the structured system context ready to be passed to Gemini API
 * in the upcoming WhatsApp Webhook step without refactoring the frontend.
 */
export function buildAgentSystemPrompt(
  tenant: Tenant,
  catalog: CatalogItem[],
  lead?: Lead,
): string {
  const availableItems = catalog.filter((item) => item.is_available);
  const catalogSummary = availableItems.length
    ? availableItems
        .map(
          (item) =>
            `- ${item.name}: ${item.unit_price} ${tenant.currency} (الحد الأدنى للكمية: ${item.min_qty})${
              item.description ? ` — ${item.description}` : ''
            }`,
        )
        .join('\n')
    : 'لا توجد منتجات متاحة حالياً في الكتالوج.';

  return [
    `أنت وكيل مبيعات وخدمة عملاء لشركة "${tenant.name}"${tenant.industry ? ` في مجال ${tenant.industry}` : ''}.`,
    tenant.sales_persona ? `شخصية البائع وأسلوب التفاوض:\n${tenant.sales_persona}` : '',
    `العملة المعتمدة: ${tenant.currency}.`,
    `الحد الأقصى المسموح به للخصم: ${tenant.max_discount_percent}%. لا تتجاوز هذا الحد مطلقاً.`,
    lead ? `بيانات العميل الحالي: ${lead.customer_name || 'عميل واتساب'} (${lead.customer_phone}).` : '',
    `الكتالوج المتاح:\n${catalogSummary}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Computes quote totals strictly with rounding to 2 decimal places
 * and enforces tenant max_discount_percent bounds.
 */
export function calculateQuoteTotals(
  items: Array<{ unit_price: number; quantity: number }>,
  requestedDiscountPercent: number,
  maxDiscountPercent: number,
): {
  subtotal: number;
  appliedDiscountPercent: number;
  totalPrice: number;
  exceedsMaxDiscount: boolean;
} {
  const subtotal = Number(
    items.reduce((acc, item) => acc + Number(item.unit_price) * Number(item.quantity), 0).toFixed(2),
  );
  const safeDiscount = Math.max(0, Math.min(100, Number(requestedDiscountPercent) || 0));
  const exceedsMaxDiscount = safeDiscount > maxDiscountPercent;
  const discountAmount = subtotal * (safeDiscount / 100);
  const totalPrice = Number(Math.max(0, subtotal - discountAmount).toFixed(2));

  return {
    subtotal,
    appliedDiscountPercent: safeDiscount,
    totalPrice,
    exceedsMaxDiscount,
  };
}

/**
 * Future server/edge endpoint contract for WhatsApp Webhook & Gemini dispatch.
 */
export function prepareAgentDispatchPayload(snapshot: AgentContextSnapshot) {
  return {
    tenant_id: snapshot.tenant.id,
    lead_id: snapshot.lead.id,
    should_auto_reply: snapshot.tenant.is_active && !isHumanTakeoverStage(snapshot.lead.stage),
    whatsapp_phone_id: snapshot.lead.customer_phone,
    max_discount_percent: snapshot.tenant.max_discount_percent,
    currency: snapshot.tenant.currency,
    catalog_count: snapshot.available_catalog.length,
    history_length: snapshot.recent_messages.length,
  };
}
