/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert@1";
import { auditInvoiceMath, roundMoney } from "./invoice-math.ts";

Deno.test("passes exact invoice arithmetic", () => {
  const result = auditInvoiceMath({
    subtotal: 400, tax_amount: 54, discount_amount: 40, total: 414,
    items: [
      { description: "A", quantity: 2, unit_price: 100, line_total: 200 },
      { description: "B", quantity: 4, unit_price: 50, line_total: 200 },
    ],
  });
  assertEquals(result.passed, true);
  assertEquals(result.calculated_total, 414);
});

Deno.test("detects a line total discrepancy", () => {
  const result = auditInvoiceMath({
    subtotal: 198, tax_amount: 0, discount_amount: 0, total: 198,
    items: [{ description: "A", quantity: 2, unit_price: 100, line_total: 198 }],
  });
  assertEquals(result.passed, false);
  assertEquals(result.item_audits[0].difference, -2);
});

Deno.test("accepts ordinary currency rounding tolerance", () => {
  const result = auditInvoiceMath({
    subtotal: 10, tax_amount: 0, discount_amount: 0, total: 10,
    items: [{ description: "A", quantity: 3, unit_price: 3.333, line_total: 10 }],
  });
  assertEquals(result.passed, true);
});

Deno.test("rejects invalid quantity and empty invoices", () => {
  const invalid = auditInvoiceMath({
    subtotal: 0, tax_amount: 0, discount_amount: 0, total: 0,
    items: [{ description: "A", quantity: 0, unit_price: 10, line_total: 0 }],
  });
  assertEquals(invalid.passed, false);
  assertEquals(auditInvoiceMath({ items: [] }).passed, false);
});

Deno.test("rounds monetary values to cents", () => {
  assertEquals(roundMoney(1.005), 1.01);
});
