export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function auditInvoiceMath(doc: any) {
  const items = Array.isArray(doc?.items) ? doc.items : [];
  const itemAudits = items.map((item: any, index: number) => {
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unit_price);
    const stated = Number(item.line_total);
    const expected = roundMoney(quantity * unitPrice);
    const difference = roundMoney(stated - expected);
    return {
      index,
      description: String(item.description || ""),
      expected_line_total: expected,
      stated_line_total: stated,
      difference,
      passed: Number.isFinite(quantity) && Number.isFinite(unitPrice) &&
        Number.isFinite(stated) && quantity > 0 && unitPrice >= 0 && Math.abs(difference) <= 0.02,
    };
  });
  const calculatedSubtotal = roundMoney(itemAudits.reduce((sum: number, item: any) => sum + item.expected_line_total, 0));
  const statedSubtotal = roundMoney(Number(doc?.subtotal || 0));
  const calculatedTotal = roundMoney(statedSubtotal + Number(doc?.tax_amount || 0) - Number(doc?.discount_amount || 0));
  const statedTotal = roundMoney(Number(doc?.total || 0));
  const subtotalDifference = roundMoney(statedSubtotal - calculatedSubtotal);
  const totalDifference = roundMoney(statedTotal - calculatedTotal);
  const passed = itemAudits.length > 0 && itemAudits.every((x: any) => x.passed) &&
    Math.abs(subtotalDifference) <= 0.02 && Math.abs(totalDifference) <= 0.02;
  return {
    passed, currency_rounding_tolerance: 0.02, calculated_subtotal: calculatedSubtotal,
    stated_subtotal: statedSubtotal, subtotal_difference: subtotalDifference,
    calculated_total: calculatedTotal, stated_total: statedTotal, total_difference: totalDifference,
    item_audits: itemAudits,
  };
}
