export const paymentChoices = [
  { id: "cod", label: "Cash on delivery" },
  { id: "bkash", label: "bKash" },
  { id: "nagad", label: "Nagad" },
  { id: "card", label: "Credit or debit card" },
];

const providerModes = {
  live: "https://securepay.sslcommerz.com",
  sandbox: "https://sandbox.sslcommerz.com",
};
const paymentChannels = { bkash: "bkash", nagad: "nagad", card: "visacard,mastercard,amexcard" };
const textEncoder = new TextEncoder();
const merchantContext = textEncoder.encode("WearTime merchant settings v1");

const bytesHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const fromHex = value => Uint8Array.from(value.match(/.{2}/g) || [], byte => Number.parseInt(byte, 16));

export function canStoreMerchant(env) {
  return /^[\da-f]{64}$/i.test(env.WEARTIME_SETTINGS_KEY || "");
}

async function settingsKey(env) {
  return crypto.subtle.importKey("raw", fromHex(env.WEARTIME_SETTINGS_KEY), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function storedMerchant(env) {
  if (!canStoreMerchant(env)) return null;
  const row = await env.DB.prepare("SELECT data FROM merchant_settings WHERE id=1").bind().first();
  if (!row) return null;
  const [iv, payload] = row.data.split(":");
  const result = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(iv), additionalData: merchantContext }, await settingsKey(env), fromHex(payload));
  return JSON.parse(new TextDecoder().decode(result));
}

export async function saveMerchant(env, values) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: merchantContext },
    await settingsKey(env), textEncoder.encode(JSON.stringify(values)));
  await env.DB.prepare(`INSERT INTO merchant_settings (id,data,updated) VALUES (1,?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=excluded.updated`)
    .bind(`${bytesHex(iv)}:${bytesHex(new Uint8Array(payload))}`, Math.floor(Date.now() / 1000)).run();
}

export function gatewayConfig(env, mode = env.WEARTIME_SSL_MODE) {
  if (!Object.hasOwn(providerModes, mode) || !env.WEARTIME_SSL_STORE_ID || !env.WEARTIME_SSL_STORE_PASSWORD) return null;
  if (mode !== env.WEARTIME_SSL_MODE) return null;
  let storefront;
  try {
    const url = new URL(env.WEARTIME_SSL_PUBLIC_ORIGIN);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    storefront = url.origin;
  } catch { return null; }
  return {
    mode, storefront, base: providerModes[mode],
    storeId: env.WEARTIME_SSL_STORE_ID, password: env.WEARTIME_SSL_STORE_PASSWORD,
  };
}

export async function activeGateway(env, mode) {
  const saved = await storedMerchant(env);
  if (saved) return gatewayConfig(saved, mode);
  return gatewayConfig(env, mode);
}

export async function checkMerchant(config) {
  const random = bytesHex(crypto.getRandomValues(new Uint8Array(8)));
  const result = await providerRequest(config, "/validator/api/merchantTransIDvalidationAPI.php", {
    tran_id: `WT-CHECK-${random}`, format: "json", v: "1",
  });
  return result?.APIConnect === "DONE";
}

async function providerRequest(config, path, data, method = "GET") {
  const form = new URLSearchParams({ ...data, store_id: config.storeId, store_passwd: config.password });
  const url = new URL(path, config.base);
  if (method === "GET") url.search = form.toString();
  try {
    const response = await fetch(url, {
      method, redirect: "error", signal: AbortSignal.timeout(9000),
      ...(method === "POST" ? { body: form } : {}),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function hostedCheckout(config, value) {
  try {
    const url = new URL(value);
    if (url.origin === config.base && !url.username && !url.password) return url.href;
  } catch { /* Ignore invalid provider links. */ }
  return null;
}

export async function createPaymentSession(config, order, user) {
  const callback = new URL("/api/payments/return", config.storefront);
  callback.searchParams.set("order", order.id);
  const address = order.address;
  const session = await providerRequest(config, "/gwprocess/v4/api.php", {
    total_amount: order.total.toFixed(2), currency: "BDT", tran_id: order.id,
    success_url: callback.href, fail_url: callback.href, cancel_url: callback.href,
    ipn_url: new URL("/api/payments/ipn", config.storefront).href,
    multi_card_name: paymentChannels[order.payment_method], emi_option: "0",
    cus_name: address.name, cus_email: user.email, cus_add1: address.street, cus_city: address.city,
    cus_state: address.city, cus_postcode: address.postal, cus_country: address.country, cus_phone: address.phone,
    shipping_method: "Courier", num_of_item: String(order.items.reduce((total, item) => total + item.quantity, 0)),
    ship_name: address.name, ship_add1: address.street, ship_city: address.city, ship_state: address.city,
    ship_postcode: address.postal, ship_country: address.country,
    product_name: "WearTime order", product_category: "Fashion and accessories", product_profile: "general",
  }, "POST");
  if (!session) return { url: null, rejected: false };
  if (session.status === "FAILED") return { url: null, rejected: true };
  return { url: session.status === "SUCCESS" ? hostedCheckout(config, session.GatewayPageURL) : null, rejected: false };
}

function matchesMethod(transaction, method) {
  const channel = `${transaction.card_type || ""} ${transaction.card_brand || ""}`.toLowerCase();
  if (method === "card") return /visa|master|amex|american express/.test(channel);
  return channel.replace(/[\s_-]/g, "").includes(method);
}

function checkPayment(transaction, order) {
  if (!transaction || !["VALID", "VALIDATED"].includes(transaction.status)) return null;
  if (transaction.tran_id !== order.id) return null;
  const reference = typeof transaction.bank_tran_id === "string" ? transaction.bank_tran_id : "";
  const exactAmount = String(transaction.amount);
  const valuesMatch = /^\d{1,8}(\.\d{1,2})?$/.test(exactAmount) &&
    Number(exactAmount) === order.total && transaction.currency === "BDT" &&
    (!transaction.currency_type || transaction.currency_type === "BDT") &&
    (!transaction.currency_amount || Number(transaction.currency_amount) === order.total);
  if (!valuesMatch || String(transaction.risk_level) !== "0" || !matchesMethod(transaction, order.payment_method) ||
      !reference || reference.length > 80 || order.status === "Cancelled") return { state: "review" };
  return { state: "paid", reference };
}

export async function verifyPayment(config, order, validationId) {
  if (validationId && /^[a-z\d_-]{8,80}$/i.test(validationId)) {
    const transaction = await providerRequest(config, "/validator/api/validationserverAPI.php", { val_id: validationId, format: "json", v: "1" });
    const verified = checkPayment(transaction, order);
    if (verified) return verified;
  }
  const result = await providerRequest(config, "/validator/api/merchantTransIDvalidationAPI.php", { tran_id: order.id, format: "json", v: "1" });
  if (result?.APIConnect !== "DONE" || !Array.isArray(result.element)) return null;
  const related = result.element.filter(item => item.tran_id === order.id);
  for (const transaction of related) {
    const verified = checkPayment(transaction, order);
    if (verified) return verified;
  }
  if (!related.length) return null;
  if (related.every(item => ["CANCELLED", "EXPIRED"].includes(item.status))) return { state: "cancelled" };
  if (related.every(item => item.status === "FAILED")) return { state: "failed" };
  return null;
}
