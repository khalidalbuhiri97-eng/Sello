import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aa = enc.encode(a.toLowerCase());
  const bb = enc.encode(b.toLowerCase());
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

async function signBody(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (/^(access_token|refresh_token|client_secret|authorization|token|secret)$/i.test(key)) continue;
    out[key] = redact(child);
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "GET") {
    return json({ ok: true, service: "Sello Salla webhook", configured: Boolean(Deno.env.get("SALLA_WEBHOOK_SECRET")) });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const secret = Deno.env.get("SALLA_WEBHOOK_SECRET");
  if (!secret) return json({ error: "webhook_secret_not_configured" }, 503);

  const rawBody = await req.text();
  const signature = req.headers.get("x-salla-signature") || "";
  const strategy = (req.headers.get("x-salla-security-strategy") || "").toLowerCase();
  if (strategy && strategy !== "signature") return json({ error: "unsupported_security_strategy" }, 401);
  if (!signature) return json({ error: "missing_salla_signature" }, 401);

  const expected = await signBody(secret, rawBody);
  if (!safeEqual(signature, expected)) return json({ error: "invalid_salla_signature" }, 401);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const eventName = String(body.event || body.event_name || "").trim();
  if (!eventName) return json({ error: "event_name_missing" }, 400);

  const data = (body.data && typeof body.data === "object" ? body.data : {}) as Record<string, unknown>;
  const merchantValue = body.merchant && typeof body.merchant === "object" ? (body.merchant as Record<string, unknown>).id : body.merchant;
  const merchantId = merchantValue == null ? null : String(merchantValue);
  const subscriptionId = data.subscription_id == null ? null : String(data.subscription_id);
  const eventObjectId = data.id == null ? "" : String(data.id);
  const createdAt = body.created_at == null ? "" : String(body.created_at);
  const eventKey = [eventName, merchantId || "unknown", subscriptionId || eventObjectId || "no-id", createdAt].join(":");

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "server_configuration_missing" }, 500);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: savedEvent, error } = await admin.from("salla_webhook_events").upsert({
    event_key: eventKey,
    event_name: eventName,
    merchant_id: merchantId,
    provider_subscription_id: subscriptionId,
    payload: redact(body),
    processing_status: "received",
  }, { onConflict: "event_key", ignoreDuplicates: true }).select("id").maybeSingle();

  if (error) {
    console.error("salla-webhook persistence error", error.message);
    return json({ error: "event_persistence_failed" }, 500);
  }
  if (!savedEvent) return json({ success: true, received: true, duplicate: true });

  const { data: connection } = await admin.from("store_connections")
    .select("id,tenant_id").eq("provider", "salla").eq("external_store_id", merchantId || "")
    .eq("connection_status", "connected").maybeSingle();
  if (!connection) {
    await admin.from("salla_webhook_events").update({ processing_status: "ignored", processed_at: new Date().toISOString() }).eq("id", savedEvent.id);
    return json({ success: true, received: true, linked_store: false });
  }

  const row = data as Record<string, any>;
  const now = new Date().toISOString();
  const amount = (value: any) => {
    const n = Number(value?.amount ?? value);
    return Number.isFinite(n) ? n : null;
  };
  const dateValue = (value: any) => {
    const raw = value?.date ?? value;
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  const event = eventName.toLowerCase();
  let writeError: any = null;

  if (event.startsWith("product.") && row.id != null) {
    const price = row.sale_price?.amount ?? row.price?.amount ?? row.regular_price?.amount ?? null;
    const stock = row.stock_quantity ?? row.quantity?.available ?? row.quantity ?? null;
    const mapped = {
      tenant_id: connection.tenant_id, connection_id: connection.id, external_id: String(row.id),
      sku: row.sku || row.mpn || null, name: String(row.name || "منتج بدون اسم"),
      description: row.description || row.short_description || null,
      product_url: row.urls?.customer || row.url || null,
      image_url: row.thumbnail || row.image?.url || row.image || null,
      currency_code: row.currency || row.sale_price?.currency || row.regular_price?.currency || "SAR",
      price: amount(price), compare_at_price: amount(row.regular_price),
      quantity_on_hand: amount(stock), quantity_available: amount(stock),
      is_active: !["hidden", "deleted", "out"].includes(String(row.status || "").toLowerCase()),
      product_type: row.type || row.product_type || "product",
      vendor: row.brand?.name || null,
      tags: Array.isArray(row.tags) ? row.tags.map((x: any) => String(x.name || x)) : [],
      source_updated_at: dateValue(row.updated_at || row.update_at), synced_at: now, raw_data: row,
    };
    if (event.endsWith(".deleted")) {
      const removed = await admin.from("store_products").update({ is_active: false, synced_at: now })
        .eq("connection_id", connection.id).eq("external_id", String(row.id));
      writeError = removed.error;
    } else {
      const result = await admin.from("store_products").upsert(mapped, { onConflict: "connection_id,external_id" });
      writeError = result.error;
    }
  } else if (event.startsWith("order.") && row.id != null) {
    const customer = row.customer && typeof row.customer === "object" ? row.customer : {};
    const total = row.total && typeof row.total === "object" ? row.total : {};
    const sub = row.sub_total || row.subtotal || {};
    const discount = row.total_discount || row.discount || {};
    const shipping = row.shipping_cost || row.shipping || {};
    const tax = row.tax || {};
    const mapped = {
      tenant_id: connection.tenant_id, connection_id: connection.id, external_id: String(row.id),
      order_number: String(row.reference_id || row.order_number || row.id),
      customer_external_id: customer.id ? String(customer.id) : null,
      customer_name: customer.full_name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null,
      customer_phone: [customer.mobile_code, customer.mobile].filter(Boolean).join("") || null,
      status: row.status?.name || row.status?.slug || row.status || null,
      payment_status: row.payment_status?.name || row.payment_status || null,
      fulfillment_status: row.shipment?.status?.name || row.shipment_status || null,
      currency_code: total.currency || row.currency || "SAR",
      subtotal: amount(sub.amount ?? sub), discount_total: amount(discount.amount ?? discount),
      shipping_total: amount(shipping.amount ?? shipping), tax_total: amount(tax.amount ?? tax),
      grand_total: amount(total.amount ?? total), items: Array.isArray(row.items) ? row.items : [],
      placed_at: dateValue(row.date || row.created_at), source_updated_at: dateValue(row.updated_at),
      synced_at: now, raw_data: row,
    };
    const result = await admin.from("store_orders").upsert(mapped, { onConflict: "connection_id,external_id" });
    writeError = result.error;
    if (customer.id != null) {
      const customerMapped = {
        tenant_id: connection.tenant_id, connection_id: connection.id, external_id: String(customer.id),
        full_name: customer.full_name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null,
        email: customer.email || null, phone: [customer.mobile_code, customer.mobile].filter(Boolean).join("") || null,
        orders_count: Number.isFinite(Number(customer.orders_count)) ? Number(customer.orders_count) : null,
        total_spent: amount(customer.total_spent), currency_code: customer.currency || "SAR",
        city: customer.city || null, country: customer.country || null,
        source_updated_at: dateValue(customer.updated_at), synced_at: now, raw_data: customer,
      };
      const customerResult = await admin.from("store_customers").upsert(customerMapped, { onConflict: "connection_id,external_id" });
      if (!writeError) writeError = customerResult.error;
    }
  } else if (event.startsWith("customer.") && row.id != null && !event.endsWith(".deleted")) {
    const mapped = {
      tenant_id: connection.tenant_id, connection_id: connection.id, external_id: String(row.id),
      full_name: row.full_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || null,
      email: row.email || null, phone: [row.mobile_code, row.mobile].filter(Boolean).join("") || null,
      orders_count: Number.isFinite(Number(row.orders_count)) ? Number(row.orders_count) : null,
      total_spent: amount(row.total_spent), currency_code: row.currency || "SAR",
      city: row.city || null, country: row.country || null,
      source_updated_at: dateValue(row.updated_at), synced_at: now, raw_data: row,
    };
    const result = await admin.from("store_customers").upsert(mapped, { onConflict: "connection_id,external_id" });
    writeError = result.error;
  }

  if (writeError) {
    await admin.from("store_webhook_events").upsert({
      tenant_id: connection.tenant_id, connection_id: connection.id, provider_event_id: eventKey,
      event_type: eventName, payload: redact(body), processing_status: "failed",
      processing_error: writeError.message,
    }, { onConflict: "connection_id,provider_event_id" });
    await admin.from("salla_webhook_events").update({ processing_status: "failed" }).eq("id", savedEvent.id);
    console.error("salla event sync failed", writeError.message);
    return json({ error: "store_event_sync_failed" }, 500);
  }

  await admin.from("store_webhook_events").upsert({
    tenant_id: connection.tenant_id, connection_id: connection.id, provider_event_id: eventKey,
    event_type: eventName, payload: redact(body), processing_status: "processed", processed_at: now,
  }, { onConflict: "connection_id,provider_event_id" });
  await admin.from("store_connections").update({ last_webhook_at: now, updated_at: now }).eq("id", connection.id);
  await admin.from("salla_webhook_events").update({ processing_status: "processed", processed_at: now }).eq("id", savedEvent.id);

  return json({ success: true, received: true, synced: true, duplicate_safe: true });
});