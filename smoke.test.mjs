import assert from "node:assert/strict";
import { test } from "node:test";
import { createHandler } from "./server.mjs";
import { collectAssets } from "./build.mjs";
import { openDatabase } from "./local.mjs";
import { recolorPixels } from "./public/variant-colors.js";

test("storefront, shopping and administrator flows", async () => {
  const DB = await openDatabase();
  const env = {
    DB,
    WEARTIME_PASSWORD_PEPPER: "test-only-pepper",
    WEARTIME_SETUP_CODE: "test-only-setup-code",
  };
  const worker = createHandler(await collectAssets());
  const origin = "https://weartime.test";
  function api(path, { method = "GET", input, cookie, source = origin } = {}) {
    return worker.fetch(new Request(origin + path, {
      method,
      headers: { Origin: source, ...(cookie ? { Cookie: cookie } : {}), ...(input ? { "Content-Type": "application/json" } : {}) },
      body: input ? JSON.stringify(input) : undefined,
    }), env);
  }
  const cookie = response => response.headers.get("Set-Cookie").split(";")[0];
  const shopper = { name: "Demo Customer", email: "customer@example.test", phone: "+44 7700 900 123", password: "Demo-Password-2026" };
  const staff = { name: "Store Owner", email: "owner@example.test", phone: "+880 1700 000 123", password: "Owner-Password-2026", setupCode: env.WEARTIME_SETUP_CODE };
  try {
    const home = await api("/");
    assert.equal(home.status, 200);
    const page = await home.text();
    assert.match(page, /Winter<br><em>layers<\/em>/);
    assert.doesNotMatch(page, /Demo store|edit<span>\./);
    assert.match(page, /A woman and a man in winter clothes walking through snow with pines and mountains behind them/);
    assert.equal((await api("/media/winter-walk.webp")).headers.get("Content-Type"), "image/webp");
    assert.equal((await api("/admin")).status, 200);
    assert.equal((await api("/api/health")).status, 200);
    assert.equal((await api("/variant-masks.js")).status, 200);
    const fullCatalog = await (await api("/api/products")).json();
    assert.equal(fullCatalog.total, 36);
    assert.equal(new Set(fullCatalog.products.map(product => product.group)).size, fullCatalog.products.length);
    const filtered = await (await api("/api/products?department=Women&category=Shoes&sort=price-desc")).json();
    assert.equal(filtered.total, 4);
    assert.ok(filtered.products.every(product => product.department === "Women" && product.category === "Shoes"));
    assert.ok(filtered.products.every((product, index, items) => !index || items[index - 1].startingPrice >= product.startingPrice));
    const search = await (await api("/api/products?q=alpine+puffer&winter=1")).json();
    assert.equal(search.total, 1);
    const refined = await (await api("/api/products?category=Accessories&color=Oxblood&size=One%20size&price=under-3000")).json();
    assert.equal(refined.total, 4);
    assert.ok(refined.products.every(product => product.color === "Oxblood" && product.price < 3000));
    assert.equal((await (await api("/api/products?buyable=1")).json()).total, 0);

    const blocked = await api("/api/register", { method: "POST", input: shopper, source: "https://elsewhere.test" });
    assert.equal(blocked.status, 403);
    const signup = await api("/api/register", { method: "POST", input: shopper });
    assert.equal(signup.status, 201);
    assert.match(signup.headers.get("Set-Cookie"), /__Host-wt_session=.*HttpOnly; SameSite=Strict;.*Secure/);
    const shopperSession = cookie(signup);
    assert.equal((await api("/api/admin/summary", { cookie: shopperSession })).status, 403);
    const bad = await api("/api/login", { method: "POST", input: { identifier: shopper.email, password: "incorrect" } });
    assert.equal(bad.status, 401);
    const good = await api("/api/login", { method: "POST", input: { identifier: shopper.phone, password: shopper.password } });
    assert.equal(good.status, 200);
    const loggedIn = cookie(good);
    assert.equal((await (await api("/api/account", { cookie: loggedIn })).json()).user.phone, "+447700900123");

    const deniedSetup = await api("/api/admin/setup", { method: "POST", input: { ...staff, setupCode: "incorrect-setup-code" } });
    assert.equal(deniedSetup.status, 403);
    const setup = await api("/api/admin/setup", { method: "POST", input: staff });
    assert.equal(setup.status, 201);
    const adminSession = cookie(setup);
    assert.equal((await api("/api/admin/setup", { method: "POST", input: staff })).status, 404);
    const summary = await (await api("/api/admin/summary", { cookie: adminSession })).json();
    assert.equal(summary.activeProducts, 36);
    assert.equal(summary.customers, 1);

    const detail = await (await api(`/api/products/${search.products[0].id}`)).json();
    assert.equal(detail.variants.length, 16);
    const sample = detail.variants[3];
    const address = { name: shopper.name, phone: shopper.phone, street: "42 Example Road", city: "Dhaka", country: "Bangladesh", postal: "1209" };
    const sampleOrder = await api("/api/orders", { method: "POST", cookie: loggedIn, input: { requestKey: "sample-test-order", address, items: [{ id: sample.id, price: sample.price, size: "M", quantity: 1 }] } });
    assert.equal(sampleOrder.status, 409);
    const inventory = await api("/api/admin/products", { method: "POST", input: { ...sample, name: "Ready-to-sell Jacket", sample: false }, cookie: adminSession });
    assert.equal(inventory.status, 201);
    const { product } = await inventory.json();
    const requestKey = "checkout-request-2026";
    const items = [{ id: product.id, price: product.price, size: "M", quantity: 2 }];
    const options = { method: "POST", input: { requestKey, items, address }, cookie: loggedIn };
    const methods = await (await api("/api/payment-options")).json();
    assert.deepEqual(methods.methods.map(({ id, enabled }) => [id, enabled]), [["cod", true], ["bkash", false], ["nagad", false], ["card", false]]);
    assert.equal((await api("/api/orders", { ...options, input: { ...options.input, paymentMethod: "bkash" } })).status, 409);
    const orderResponse = await api("/api/orders", options);
    assert.equal(orderResponse.status, 201);
    const { order } = await orderResponse.json();
    assert.equal(order.payment_status, "due_on_delivery");
    assert.equal(order.is_demo, false);
    assert.equal(order.total, product.price * 2);
    assert.equal((await (await api("/api/orders", options)).json()).order.id, order.id);
    assert.equal((await (await api(`/api/products/${product.id}`)).json()).product.stock, product.stock - 2);
    assert.equal((await (await api("/api/orders", { cookie: loggedIn })).json()).orders.length, 1);
    assert.equal((await (await api("/api/orders", { cookie: adminSession })).json()).orders.length, 0);
    const stalePrice = await api("/api/orders", { ...options, input: { ...options.input, requestKey: "checkout-request-stale", items: [{ ...items[0], price: 1 }] } });
    assert.equal(stalePrice.status, 409);

    const cancellation = await api(`/api/admin/orders/${order.id}`, { method: "PATCH", input: { status: "Cancelled" }, cookie: adminSession });
    assert.equal(cancellation.status, 200);
    assert.equal((await (await api(`/api/products/${product.id}`)).json()).product.stock, product.stock);
    assert.equal((await api(`/api/admin/orders/${order.id}`, { method: "PATCH", input: { status: "Shipped" }, cookie: adminSession })).status, 409);
    const custom = { ...product, name: "Smoke Test Jacket", stock: 2 };
    const added = await api("/api/admin/products", { method: "POST", input: custom, cookie: adminSession });
    assert.equal(added.status, 201);
    const customId = (await added.json()).product.id;
    const hidden = await api(`/api/admin/products/${customId}`, { method: "PUT", input: { ...custom, active: false, expectedStock: 2 }, cookie: adminSession });
    assert.equal(hidden.status, 200);
    assert.equal((await api(`/api/products/${customId}`)).status, 404);
    const sampleInput = { requestKey: "sample-checkout-reference", sampleOrder: true, items: [{ id: sample.id, price: sample.price, size: "M", quantity: 1 }] };
    const samplePlaced = await api("/api/orders", { method: "POST", input: sampleInput, cookie: loggedIn });
    assert.equal(samplePlaced.status, 201);
    const { order: testOrder } = await samplePlaced.json();
    assert.deepEqual({ sample: testOrder.is_sample_order, demo: testOrder.is_demo, delivery: testOrder.shipping, address: testOrder.address }, { sample: true, demo: true, delivery: 0, address: {} });
    const repeatedSample = await api("/api/orders", { method: "POST", input: sampleInput, cookie: loggedIn });
    assert.equal((await repeatedSample.json()).order.id, testOrder.id);
    const history = await (await api("/api/orders", { cookie: loggedIn })).json();
    assert.equal(history.orders.filter(entry => entry.is_sample_order).length, 1);
    assert.equal((await api(`/api/admin/orders/${testOrder.id}`, { method: "PATCH", input: { status: "Processing" }, cookie: adminSession })).status, 409);
    assert.equal((await api(`/api/admin/orders/${testOrder.id}`, { method: "PATCH", input: { status: "Cancelled" }, cookie: adminSession })).status, 200);
    assert.equal((await (await api(`/api/products/${sample.id}`)).json()).product.stock, sample.stock);
    assert.equal((await api("/api/logout", { method: "POST", cookie: loggedIn })).status, 200);
    assert.equal((await api("/api/orders", { cookie: loggedIn })).status, 401);
  } finally {
    DB.close();
  }
});

test("color previews tint the product while preserving the background", () => {
  const mask = String.fromCharCode(128) + "\0".repeat(2047);
  const pixels = Uint8ClampedArray.from([90, 90, 90, 255, 210, 210, 210, 255]);
  recolorPixels(pixels, 2, 1, mask, 90, [121, 56, 67]);
  assert.deepEqual(Array.from(pixels), [121, 56, 67, 255, 210, 210, 210, 255]);
});

test("merchant setup, hosted checkout and verified payment notifications", async t => {
  const DB = await openDatabase();
  const origin = "https://weartime.test";
  const env = {
    DB, WEARTIME_PASSWORD_PEPPER: "isolated-payment-test", WEARTIME_SETUP_CODE: "test-payment-admin-code",
    WEARTIME_SETTINGS_KEY: "d".repeat(64),
  };
  let transaction = null;
  let gatewayQuery = [];
  t.mock.method(globalThis, "fetch", async (request, options) => {
    const url = new URL(request);
    assert.equal(url.origin, "https://securepay.sslcommerz.com");
    if (url.pathname.endsWith("api.php") && options.method === "POST") {
      assert.equal(options.body.get("store_id"), "merchant-test");
      assert.equal(options.body.get("currency"), "BDT");
      assert.equal(options.body.get("multi_card_name"), "nagad");
      assert.equal(options.body.get("ipn_url"), origin + "/api/payments/ipn");
      transaction = { tran_id: options.body.get("tran_id"), amount: options.body.get("total_amount"), currency: "BDT", risk_level: "0",
        bank_tran_id: "gateway-bank-reference-9", card_type: "NAGAD-Nagad", status: "VALID", val_id: "valid-gateway-id" };
      return Response.json({ status: "SUCCESS", GatewayPageURL: "https://securepay.sslcommerz.com/gwprocess/v4/gw.php?test=yes" });
    }
    assert.equal(url.searchParams.get("store_passwd"), "integration-password");
    if (url.pathname.endsWith("validationserverAPI.php")) return Response.json({ ...(gatewayQuery[0] || {}) });
    return Response.json({ APIConnect: "DONE", element: gatewayQuery });
  });
  const worker = createHandler(await collectAssets());
  function request(path, { method = "GET", payload, cookie, notification = false } = {}) {
    const contentType = notification ? "application/x-www-form-urlencoded" : "application/json";
    return worker.fetch(new Request(origin + path, { method,
      headers: { Origin: notification ? "https://securepay.sslcommerz.com" : origin,
        ...(payload ? { "Content-Type": contentType } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: payload ? notification ? new URLSearchParams(payload).toString() : JSON.stringify(payload) : undefined,
    }), env);
  }
  const cookieOf = response => response.headers.get("Set-Cookie").split(";")[0];
  const owner = { name: "Test Owner", email: "payment-owner@example.test", phone: "+8801710000010", password: "Owner-Password-2026", setupCode: env.WEARTIME_SETUP_CODE };
  const shopper = { name: "Test Buyer", email: "payment-buyer@example.test", phone: "+8801710000011", password: "Buyer-Password-2026" };
  try {
    const ownerCookie = cookieOf(await request("/api/admin/setup", { method: "POST", payload: owner }));
    const buyerCookie = cookieOf(await request("/api/register", { method: "POST", payload: shopper }));
    const credentials = { mode: "live", storeId: "merchant-test", storePassword: "integration-password" };
    assert.equal((await request("/api/admin/payments", { method: "POST", payload: credentials, cookie: buyerCookie })).status, 403);
    const settings = await request("/api/admin/payments", { method: "POST", payload: credentials, cookie: ownerCookie });
    assert.equal(settings.status, 200);
    const rawSettings = await DB.prepare("SELECT data FROM merchant_settings WHERE id=1").bind().first();
    assert.doesNotMatch(rawSettings.data, /merchant-test|integration-password/);
    assert.deepEqual((await (await request("/api/payment-options")).json()).methods.map(item => item.enabled), [true, true, true, true]);

    const payload = { name: "Winter Boot", department: "Women", category: "Shoes", price: 6200, stock: 4,
      image: 38, color: "Oxide", hex: "#684032", oldPrice: null, active: true, description: "Lace-up leather boot" };
    const { product } = await (await request("/api/admin/products", { method: "POST", payload, cookie: ownerCookie })).json();
    const options = { method: "POST", cookie: buyerCookie, payload: { requestKey: "online-payment-unique", paymentMethod: "nagad",
      items: [{ id: product.id, size: "39", quantity: 1, price: 6200 }],
      address: { name: shopper.name, phone: shopper.phone, city: "Dhaka", country: "Bangladesh", street: "17 Lake Road", postal: "1208" },
    } };
    const checkout = await request("/api/orders", options);
    assert.equal(checkout.status, 201);
    const { order } = await checkout.json();
    assert.equal(order.payment_status, "pending");
    assert.match(order.payment_url, /^https:\/\/securepay\.sslcommerz\.com\//);
    assert.equal(transaction.tran_id, order.id);
    const oldRetry = await request("/api/orders", options);
    assert.equal((await oldRetry.json()).order.id, order.id);
    assert.equal((await request(`/api/admin/orders/${order.id}`, { method: "PATCH", payload: { status: "Processing" }, cookie: ownerCookie })).status, 409);

    const callback = { method: "POST", notification: true, payload: { status: "VALID", tran_id: order.id, val_id: "valid-gateway-id" } };
    assert.equal((await request("/api/payments/ipn", callback)).status, 503);
    gatewayQuery = [{ ...transaction, amount: "1.00" }];
    assert.equal((await request("/api/payments/ipn", callback)).status, 204);
    const review = await (await request("/api/orders", { cookie: buyerCookie })).json();
    assert.equal(review.orders[0].payment_status, "review");
    gatewayQuery = [transaction];
    assert.equal((await request("/api/payments/ipn", callback)).status, 204);
    const paid = await (await request("/api/orders", { cookie: buyerCookie })).json();
    assert.equal(paid.orders[0].payment_status, "paid");
    assert.equal(paid.orders[0].payment_url, null);
    assert.equal((await request(`/api/admin/orders/${order.id}`, { method: "PATCH", payload: { status: "Processing" }, cookie: ownerCookie })).status, 200);
  } finally {
    DB.close();
  }
});
