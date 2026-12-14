import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const redirect = (url: string) => new Response(null, { status: 302, headers: { ...cors, Location: url, "Cache-Control": "no-store" } });
const enc = new TextEncoder();
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)))).map(x => x.toString(16).padStart(2, "0")).join("");
const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const callbackUrl = Deno.env.get("SALLA_REDIRECT_URI") || `${supabaseUrl}/functions/v1/salla-store-hub`;
const appUrl = (Deno.env.get("SELLO_APP_URL") || Deno.env.get("APP_BASE_URL") || "").replace(/\/$/, "");

function asObj(value: any): Record<string, any> { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function amount(value: any): number | null {
  const n = Number(value?.amount ?? value);
  return Number.isFinite(n) ? n : null;
}
function dateValue(value: any): string | null {
  const raw = value?.date ?? value;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
async function authenticate(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("يجب تسجيل الدخول أولاً.");
  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || serviceKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data.user) throw new Error("جلسة الدخول غير صالحة.");
  return data.user;
}
async function assertTenantRole(userId: string, tenantId: string, allowed = ["owner", "admin", "manager"]) {
  const { data, error } = await admin.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data || !allowed.includes(data.role)) throw new Error("ليس لديك صلاحية إدارة ربط المتجر.");
}
async function refreshAccessToken(connectionId: string, secret: any) {
  if (!secret.refresh_token) return secret.access_token as string;
  const expires = secret.token_expires_at ? new Date(secret.token_expires_at).getTime() : 0;
  if (expires > Date.now() + 120_000) return secret.access_token as string;
  const clientId = Deno.env.get("SALLA_CLIENT_ID");
  const clientSecret = Deno.env.get("SALLA_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("إعدادات OAuth الخاصة بسلة غير مكتملة على الخادم.");
  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: secret.refresh_token,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: callbackUrl,
  });
  const response = await fetch("https://accounts.salla.sa/oauth2/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) throw new Error("تعذر تجديد اتصال سلة. أعد ربط المتجر من لوحة سيلو.");
  const expiresAt = new Date(Date.now() + Number(payload.expires_in || 1209600) * 1000).toISOString();
  const next = {
    connection_id: connectionId,
    access_token: payload.access_token,
    refresh_token: payload.refresh_token || secret.refresh_token,
    token_expires_at: expiresAt,
    token_updated_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("store_connection_secrets").upsert(next, { onConflict: "connection_id" });
  if (error) throw error;
  return payload.access_token as string;
}
async function sallaGet(token: string, resource: string, page: number) {
  const url = new URL(`https://api.salla.dev/admin/v2/${resource}`);
  url.searchParams.set("page", String(page));
  url.searchParams.set("per_page", resource === "orders" ? "30" : "60");
  if (resource === "products") url.searchParams.set("format", "light");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    if (response.status === 401) throw new Error("انتهت صلاحية ربط سلة. أعد ربط المتجر.");
    throw new Error(`فشل جلب ${resource} من سلة (HTTP ${response.status}).`);
  }
  return body;
}
function mapProduct(row: any, tenantId: string, connectionId: string) {
  const price = row.sale_price?.amount ?? row.price?.amount ?? row.regular_price?.amount ?? null;
  const stock = row.quantity ?? row.stock_quantity ?? row.quantity?.available ?? null;
  return {
    tenant_id: tenantId, connection_id: connectionId, external_id: String(row.id),
    sku: row.sku || row.mpn || null, name: String(row.name || "منتج بدون اسم"),
    description: row.description || row.short_description || null,
    product_url: row.urls?.customer || row.url || null,
    image_url: row.thumbnail || row.image?.url || row.image || null,
    currency_code: row.currency || row.sale_price?.currency || row.regular_price?.currency || "SAR",
    price: amount(price), compare_at_price: amount(row.regular_price),
    quantity_on_hand: amount(stock), quantity_reserved: null, quantity_available: amount(stock),
    is_active: !["hidden", "deleted", "out"].includes(String(row.status || "").toLowerCase()),
    product_type: row.type || row.product_type || "product",
    vendor: row.brand?.name || null,
    tags: Array.isArray(row.tags) ? row.tags.map((x: any) => String(x.name || x)) : [],
    source_updated_at: dateValue(row.updated_at || row.update_at),
    synced_at: new Date().toISOString(), raw_data: row,
  };
}
function mapCustomer(row: any, tenantId: string, connectionId: string) {
  const name = row.full_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || null;
  const phone = [row.mobile_code, row.mobile].filter(Boolean).join("");
  return {
    tenant_id: tenantId, connection_id: connectionId, external_id: String(row.id),
    full_name: name, email: row.email || null, phone: phone || row.mobile || null,
    orders_count: Number.isFinite(Number(row.orders_count)) ? Number(row.orders_count) : null,
    total_spent: amount(row.total_spent), currency_code: row.currency || "SAR",
    city: row.city || null, country: row.country || null,
    source_updated_at: dateValue(row.updated_at), synced_at: new Date().toISOString(), raw_data: row,
  };
}
function mapOrder(row: any, tenantId: string, connectionId: string) {
  const customer = asObj(row.customer);
  const total = asObj(row.total);
  const subtotal = asObj(row.sub_total || row.subtotal);
  const discount = asObj(row.total_discount || row.discount);
  const shipping = asObj(row.shipping_cost || row.shipping);
  const tax = asObj(row.tax);
  return {
    tenant_id: tenantId, connection_id: connectionId, external_id: String(row.id),
    order_number: String(row.reference_id || row.order_number || row.id),
    customer_external_id: customer.id ? String(customer.id) : null,
    customer_name: customer.full_name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null,
    customer_phone: [customer.mobile_code, customer.mobile].filter(Boolean).join("") || null,
    status: row.status?.name || row.status?.slug || row.status || null,
    payment_status: row.payment_status?.name || row.payment_status || null,
    fulfillment_status: row.shipment?.status?.name || row.shipment_status || null,
    currency_code: total.currency || row.currency || "SAR",
    subtotal: amount(subtotal.amount ?? row.sub_total), discount_total: amount(discount.amount ?? row.discount),
    shipping_total: amount(shipping.amount ?? row.shipping_cost), tax_total: amount(tax.amount ?? row.tax),
    grand_total: amount(total.amount ?? row.total),
    items: Array.isArray(row.items) ? row.items : [],
    placed_at: dateValue(row.date || row.created_at), source_updated_at: dateValue(row.updated_at),
    synced_at: new Date().toISOString(), raw_data: row,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!supabaseUrl || !serviceKey) return json({ error: "تهيئة قاعدة البيانات غير مكتملة." }, 500);

  // Salla custom OAuth callback. The state is one-time and tied to a pending tenant connection.
  if (req.method === "GET") {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) return json({ service: "Sello Salla Store Hub", ready: true });
    try {
      const stateHash = await sha256(state);
      const { data: stateRow, error: stateError } = await admin.from("salla_oauth_states")
        .select("*").eq("state_hash", stateHash).is("consumed_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (stateError || !stateRow) return json({ error: "رابط التفويض منتهي أو غير صالح. ابدأ الربط من داخل سيلو مجدداً." }, 400);
      await admin.from("salla_oauth_states").update({ consumed_at: new Date().toISOString() }).eq("state_hash", stateHash);

      const clientId = Deno.env.get("SALLA_CLIENT_ID");
      const clientSecret = Deno.env.get("SALLA_CLIENT_SECRET");
      if (!clientId || !clientSecret) throw new Error("لم تُضبط مفاتيح تطبيق سلة في أسرار Supabase.");
      const form = new URLSearchParams({
        grant_type: "authorization_code", code, client_id: clientId,
        client_secret: clientSecret, redirect_uri: callbackUrl,
      });
      const tokenResponse = await fetch("https://accounts.salla.sa/oauth2/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form,
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.access_token) throw new Error("رفضت سلة إكمال التفويض. تحقق من Redirect URI ومفاتيح التطبيق.");
      const infoResponse = await fetch("https://accounts.salla.sa/oauth2/user/info", {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: "application/json" },
      });
      const info = await infoResponse.json().catch(() => ({}));
      if (!infoResponse.ok) throw new Error("تم التفويض لكن تعذر قراءة بيانات المتجر من سلة.");
      const merchant = asObj(info.data || info);
      const merchantId = String(merchant.id || merchant.merchant_id || "");
      if (!merchantId) throw new Error("لم تُرجع سلة معرّف المتجر.");
      const storeName = merchant.name || merchant.store_name || merchant.username || "متجر سلة";
      const storeUrl = merchant.domain || merchant.url || merchant.store_url || null;
      const { data: connection, error: connectionError } = await admin.from("store_connections").update({
        external_store_id: merchantId, store_name: storeName, store_url: storeUrl,
        connection_status: "connected",
        granted_scopes: String(tokenData.scope || "").split(/[ ,]+/).filter(Boolean),
        last_error: null, updated_at: new Date().toISOString(),
        metadata: { merchant_id: merchantId, merchant_email: merchant.email || null },
      }).eq("id", stateRow.pending_connection_id).select("id").single();
      if (connectionError || !connection) throw connectionError || new Error("تعذر حفظ اتصال المتجر.");
      const { error: secretError } = await admin.from("store_connection_secrets").upsert({
        connection_id: connection.id, access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || null,
        token_expires_at: new Date(Date.now() + Number(tokenData.expires_in || 1209600) * 1000).toISOString(),
        token_updated_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }, { onConflict: "connection_id" });
      if (secretError) throw secretError;
      return appUrl ? redirect(`${appUrl}/?store_connected=salla`) : json({ success: true, message: "تم ربط متجر سلة بنجاح. يمكنك العودة إلى سيلو." });
    } catch (error) {
      console.error("salla oauth callback", error);
      const message = error instanceof Error ? error.message : "تعذر إكمال الربط.";
      return appUrl ? redirect(`${appUrl}/?store_connect_error=${encodeURIComponent(message)}`) : json({ error: message }, 400);
    }
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const user = await authenticate(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    if (action === "prepare_easy_mode") {
      const tenantId = String(body.tenant_id || "");
      if (!tenantId) return json({ error: "حدد مساحة العمل أولاً." }, 400);
      await assertTenantRole(user.id, tenantId);
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      const linkCode = Array.from(bytes).map(x => alphabet[x % alphabet.length]).join("");
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      const { error } = await admin.from("salla_link_codes").insert({
        tenant_id: tenantId, code_hash: await sha256(linkCode),
        expires_at: expiresAt, created_by: user.id,
      });
      if (error) throw error;
      return json({
        success: true, link_code: linkCode, expires_at: expiresAt,
        settings_key: "sello_connection_code",
        instructions: "أدخل الرمز في إعدادات تطبيق Sello داخل لوحة متجر سلة ثم احفظ الإعدادات. يجب أن يكون اسم الحقل البرمجي sello_connection_code.",
      });
    }
    if (action === "start") {
      const tenantId = String(body.tenant_id || "");
      if (!tenantId) return json({ error: "حدد مساحة العمل أولاً." }, 400);
      await assertTenantRole(user.id, tenantId);
      const clientId = Deno.env.get("SALLA_CLIENT_ID");
      if (!clientId) return json({ error: "لم يتم إعداد SALLA_CLIENT_ID في أسرار Supabase." }, 503);
      const random = crypto.getRandomValues(new Uint8Array(32));
      const state = Array.from(random).map(x => x.toString(16).padStart(2, "0")).join("");
      const { data: pending, error: pendingError } = await admin.from("store_connections").insert({
        tenant_id: tenantId, provider: "salla", external_store_id: `pending:${await sha256(state)}`,
        store_name: "متجر قيد الربط", connection_status: "pending", created_by: user.id,
      }).select("id").single();
      if (pendingError || !pending) throw pendingError || new Error("تعذر إنشاء طلب الربط.");
      const { error: stateError } = await admin.from("salla_oauth_states").insert({
        state_hash: await sha256(state), tenant_id: tenantId, user_id: user.id,
        pending_connection_id: pending.id, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (stateError) throw stateError;
      const scopes = Deno.env.get("SALLA_OAUTH_SCOPES") || "offline_access products.read orders.read customers.read";
      const authUrl = new URL("https://accounts.salla.sa/oauth2/auth");
      authUrl.searchParams.set("client_id", clientId);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("redirect_uri", callbackUrl);
      authUrl.searchParams.set("scope", scopes);
      authUrl.searchParams.set("state", state);
      return json({ success: true, authorization_url: authUrl.toString(), connection_id: pending.id, mode: "custom_oauth_testing" });
    }
    if (action === "sync") {
      const tenantId = String(body.tenant_id || "");
      const connectionId = String(body.connection_id || "");
      const startPage = Math.max(1, Number(body.page || 1));
      await assertTenantRole(user.id, tenantId);
      const { data: connection, error: connError } = await admin.from("store_connections")
        .select("*").eq("id", connectionId).eq("tenant_id", tenantId).eq("provider", "salla").single();
      if (connError || !connection) throw new Error("اتصال المتجر غير موجود ضمن مساحة العمل.");
      const { data: secret, error: secretError } = await admin.from("store_connection_secrets")
        .select("*").eq("connection_id", connectionId).single();
      if (secretError || !secret) throw new Error("بيانات التفويض غير موجودة. أعد ربط المتجر.");
      const token = await refreshAccessToken(connectionId, secret);
      const { data: run, error: runError } = await admin.from("store_sync_runs").insert({
        tenant_id: tenantId, connection_id: connectionId, sync_type: startPage === 1 ? "initial" : "incremental", status: "running",
      }).select("id").single();
      if (runError || !run) throw runError || new Error("تعذر بدء المزامنة.");
      let productsSeen = 0, ordersSeen = 0, customersSeen = 0, pagesFetched = 0;
      let morePages = false;
      try {
        for (const resource of ["products", "orders", "customers"]) {
          let page = startPage;
          for (let i = 0; i < 4; i++, page++) {
            const response = await sallaGet(token, resource, page);
            const rows = Array.isArray(response.data) ? response.data : [];
            if (!rows.length) break;
            if (resource === "products") {
              const mapped = rows.filter((x: any) => x?.id != null).map((x: any) => mapProduct(x, tenantId, connectionId));
              if (mapped.length) { const { error } = await admin.from("store_products").upsert(mapped, { onConflict: "connection_id,external_id" }); if (error) throw error; }
              productsSeen += mapped.length;
            } else if (resource === "orders") {
              const mapped = rows.filter((x: any) => x?.id != null).map((x: any) => mapOrder(x, tenantId, connectionId));
              if (mapped.length) { const { error } = await admin.from("store_orders").upsert(mapped, { onConflict: "connection_id,external_id" }); if (error) throw error; }
              ordersSeen += mapped.length;
              const customers = rows.map((x: any) => x.customer).filter((x: any) => x?.id != null).map((x: any) => mapCustomer(x, tenantId, connectionId));
              if (customers.length) { const { error } = await admin.from("store_customers").upsert(customers, { onConflict: "connection_id,external_id" }); if (error) throw error; }
            } else {
              const mapped = rows.filter((x: any) => x?.id != null).map((x: any) => mapCustomer(x, tenantId, connectionId));
              if (mapped.length) { const { error } = await admin.from("store_customers").upsert(mapped, { onConflict: "connection_id,external_id" }); if (error) throw error; }
              customersSeen += mapped.length;
            }
            pagesFetched++;
            const pagination = asObj(response.pagination);
            const totalPages = Number(pagination.totalPages || pagination.total_pages || page);
            if (page >= totalPages || rows.length === 0) break;
            if (i === 3) morePages = true;
          }
        }
        const finished = new Date().toISOString();
        await admin.from("store_sync_runs").update({
          status: morePages ? "partial" : "completed", products_seen: productsSeen,
          customers_seen: customersSeen, orders_seen: ordersSeen, finished_at: finished,
          details: { pages_fetched: pagesFetched, next_page: morePages ? startPage + 4 : null },
        }).eq("id", run.id);
        await admin.from("store_connections").update({
          connection_status: "connected", last_sync_at: finished, last_error: null, updated_at: finished,
        }).eq("id", connectionId);
        return json({ success: true, products_seen: productsSeen, orders_seen: ordersSeen, customers_seen: customersSeen, pages_fetched: pagesFetched, next_page: morePages ? startPage + 4 : null });
      } catch (error) {
        const message = error instanceof Error ? error.message : "فشلت المزامنة.";
        await admin.from("store_sync_runs").update({ status: "failed", finished_at: new Date().toISOString(), error_count: 1, details: { error: message } }).eq("id", run.id);
        await admin.from("store_connections").update({ last_error: message, updated_at: new Date().toISOString() }).eq("id", connectionId);
        throw error;
      }
    }
    if (action === "disconnect") {
      const tenantId = String(body.tenant_id || "");
      const connectionId = String(body.connection_id || "");
      await assertTenantRole(user.id, tenantId);
      const { error } = await admin.from("store_connections").update({ connection_status: "disconnected", updated_at: new Date().toISOString() })
        .eq("id", connectionId).eq("tenant_id", tenantId);
      if (error) throw error;
      await admin.from("store_connection_secrets").delete().eq("connection_id", connectionId);
      return json({ success: true });
    }
    return json({ error: "action_not_supported" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "حدث خطأ غير متوقع.";
    console.error("salla-store-hub", message);
    return json({ error: message }, 400);
  }
});
