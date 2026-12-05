import { demoCatalog, demoProduct, rowProduct, categories, departments, sizeOptions, productGroup, groupProducts, priceBands } from "./catalog.mjs";
import { paymentChoices, gatewayConfig, activeGateway, createPaymentSession, verifyPayment, canStoreMerchant, storedMerchant, saveMerchant, checkMerchant } from "./payments.mjs";

const encoder = new TextEncoder();
const hours = 3600;
const iterations = 100000;
const mutation = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const allowedStatus = {
  Placed: ["Processing", "Cancelled"], Processing: ["Shipped", "Cancelled"],
  Shipped: ["Delivered"], Delivered: [], Cancelled: [],
};
const secureHeaders = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => { throw new RequestError(status, message); };
const now = () => Math.floor(Date.now() / 1000);
const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const randomToken = (size = 32) => toHex(crypto.getRandomValues(new Uint8Array(size)));
const digest = async value => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
const get = (db, sql, ...values) => db.prepare(sql).bind(...values).first();
const query = async (db, sql, ...values) => (await db.prepare(sql).bind(...values).all()).results;
const run = (db, sql, ...values) => db.prepare(sql).bind(...values).run();
const publicUser = ({ id, name, email, phone, role }) => ({ id, name, email, phone, role });
const productData = ({ id, stock, active, ...data }) => JSON.stringify(data);
const presentOrder = ({ user_id, request_key, payment_mode, payment_reference, ...row }) => ({
  ...row, address: JSON.parse(row.address), items: JSON.parse(row.items),
  is_demo: Boolean(row.is_demo), is_sample_order: Boolean(row.is_sample_order),
});
const orderIdPattern = /^WT-[A-F\d]{16}$/;
const mediaPattern = /^\/media\/u\/([a-f\d]{32})$/;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...secureHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function string(value, field, min, max) {
  if (typeof value !== "string") fail(400, `Enter a valid ${field}.`);
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max || /[\x00-\x1f\x7f]/.test(normalized)) fail(400, `Enter a valid ${field}.`);
  return normalized;
}

function integer(value, field, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) fail(400, `Enter a valid ${field}.`);
  return value;
}

function emailAddress(input) {
  const email = string(input, "email address", 5, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) fail(400, "Enter a valid email address.");
  return email;
}

function internationalPhone(input) {
  const value = string(input, "phone number", 8, 40).replace(/[\s().-]/g, "");
  if (!/^\+[1-9]\d{6,14}$/.test(value)) fail(400, "Use your full international phone number starting with + and a country code.");
  return value;
}

async function requestBytes(request, limit) {
  if (Number(request.headers.get("Content-Length")) > limit) fail(413, "Request is too large.");
  const reader = request.body?.getReader();
  if (!reader) fail(400, "Request data is missing.");
  const bytes = new Uint8Array(limit);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > bytes.length) {
      await reader.cancel();
      fail(413, "Request is too large.");
    }
    bytes.set(value, length);
    length += value.length;
  }
  return bytes.subarray(0, length);
}

async function requestText(request) {
  return new TextDecoder().decode(await requestBytes(request, 20000));
}

async function body(request) {
  if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) fail(415, "Send a JSON request.");
  let data;
  const raw = await requestText(request);
  try { data = JSON.parse(raw); }
  catch { fail(400, "Invalid request data."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail(400, "Invalid request data.");
  return data;
}

async function passwordHash(password, pepper, salt = randomToken(16)) {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const prepared = await crypto.subtle.sign("HMAC", secret, encoder.encode(password));
  const key = await crypto.subtle.importKey("raw", prepared, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations }, key, 256);
  return `${salt}:${toHex(new Uint8Array(bits))}`;
}

function sameLengthEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function rateLimit(request, db, scope, maximum, seconds, subject = "") {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const current = now();
  const id = await digest(`${scope}|${ip}|${subject}`);
  const row = await get(db, `INSERT INTO rate_limits VALUES (?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET hits = CASE WHEN expires <= ? THEN 1 ELSE hits + 1 END,
    expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING hits`,
  id, current + seconds, current, current);
  if (row.hits > maximum) fail(429, "Too many attempts. Please try again later.");
}

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:";
  return `${secure ? "__Host-" : ""}wt_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function sessionToken(request) {
  const name = new URL(request.url).protocol === "https:" ? "__Host-wt_session" : "wt_session";
  const entry = (request.headers.get("Cookie") || "").split(";").map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  const value = entry?.slice(name.length + 1) || "";
  return /^[a-f\d]{64}$/.test(value) ? value : null;
}

async function currentUser(request, db) {
  const token = sessionToken(request);
  if (!token) return null;
  return get(db, "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires>?", await digest(token), now());
}

async function requireUser(request, db, admin = false) {
  const user = await currentUser(request, db);
  if (!user) fail(401, "Sign in to continue.");
  if (admin && user.role !== "admin") fail(403, "Administrator access is required.");
  return user;
}

async function signIn(request, db, user, status = 200) {
  const token = randomToken();
  const existing = sessionToken(request);
  const ttl = user.role === "admin" ? 8 * hours : 7 * 24 * hours;
  if (existing) await run(db, "DELETE FROM sessions WHERE id=?", await digest(existing));
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires<=?").bind(now()),
    db.prepare("DELETE FROM rate_limits WHERE expires<=?").bind(now()),
    db.prepare("INSERT INTO sessions VALUES (?,?,?)").bind(await digest(token), user.id, now() + ttl),
  ]);
  return json({ user: publicUser(user) }, status, { "Set-Cookie": cookie(request, token, ttl) });
}

async function register(request, env, admin = false) {
  const db = env.DB;
  if (!env.WEARTIME_PASSWORD_PEPPER) fail(503, "Account services are temporarily unavailable.");
  await rateLimit(request, db, admin ? "admin-setup" : "register", admin ? 5 : 12, 1800);
  const input = await body(request);
  if (admin) {
    const configured = env.WEARTIME_SETUP_CODE;
    if (!configured || await get(db, "SELECT id FROM users WHERE role='admin'")) fail(404, "Store setup is unavailable.");
    const provided = string(input.setupCode, "setup code", 16, 128);
    if (!sameLengthEqual(await digest(provided), await digest(configured))) fail(403, "Invalid setup code.");
  }
  const name = string(input.name, "name", 2, 90);
  const email = emailAddress(input.email);
  const phone = internationalPhone(input.phone);
  const min = admin ? 14 : 10;
  const password = input.password;
  if (typeof password !== "string" || password.length < min || password.length > 128) fail(400, `Use a password with ${min} to 128 characters.`);
  const user = { id: crypto.randomUUID(), email, name, phone, role: admin ? "admin" : "customer" };
  const hash = await passwordHash(password, env.WEARTIME_PASSWORD_PEPPER);
  try {
    await run(db, "INSERT INTO users VALUES (?,?,?,?,?,?,?)", user.id, email, name, phone, hash, user.role, now());
  } catch (error) {
    if (/UNIQUE/i.test(String(error))) fail(409, "This email or phone is already registered, or store setup has been completed.");
    throw error;
  }
  return signIn(request, db, user, 201);
}

async function login(request, env) {
  const db = env.DB;
  if (!env.WEARTIME_PASSWORD_PEPPER) fail(503, "Account services are temporarily unavailable.");
  await rateLimit(request, db, "login", 40, 900);
  const input = await body(request);
  const identifier = string(input.identifier, "email or international phone", 5, 254);
  const value = identifier.startsWith("+") ? internationalPhone(identifier) : emailAddress(identifier);
  await rateLimit(request, db, "login-identity", 8, 900, value);
  if (typeof input.password !== "string" || input.password.length > 128) fail(400, "Enter a valid password.");
  const user = await get(db, "SELECT * FROM users WHERE email=? OR phone=?", value, value);
  const stored = user?.password || "00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000";
  if (!sameLengthEqual(stored, await passwordHash(input.password, env.WEARTIME_PASSWORD_PEPPER, stored.split(":")[0])) || !user) fail(401, "Email, phone, or password is incorrect.");
  return signIn(request, db, user);
}

async function productsList(db) {
  const stored = await query(db, "SELECT * FROM products");
  const all = new Map(demoCatalog.map(product => [product.id, product]));
  for (const row of stored) all.set(row.id, rowProduct(row));
  return Array.from(all.values());
}

async function productById(db, id) {
  const row = await get(db, "SELECT * FROM products WHERE id=?", id);
  return row ? rowProduct(row) : demoProduct(id);
}

async function catalog(url, db, admin = false) {
  const filter = url.searchParams;
  let items = await productsList(db);
  const department = filter.get("department");
  const category = filter.get("category");
  const color = filter.get("color");
  const size = filter.get("size");
  const priceBand = priceBands.find(item => item.id === filter.get("price"));
  const search = (filter.get("q") || "").trim().toLowerCase().slice(0, 100);
  items = items.filter(product => (
    (admin || product.active) &&
    (!department || product.department === department) &&
    (!category || product.category === category) &&
    (!color || product.color === color) &&
    (!size || (sizeOptions(product.category).includes(size) && product.stock > 0)) &&
    (!priceBand || (product.price >= priceBand.min && product.price <= priceBand.max)) &&
    (filter.get("buyable") !== "1" || (!product.sample && product.stock > 0)) &&
    (!search || search.split(/\s+/).every(word => `${product.name} ${product.category} ${product.color} ${product.department} ${product.id}`.toLowerCase().includes(word))) &&
    (filter.get("winter") !== "1" || product.winter) &&
    (filter.get("sale") !== "1" || product.oldPrice > product.price)
  ));
  if (!admin) items = groupProducts(items);

  const sort = filter.get("sort");
  const price = item => item.startingPrice ?? item.price;
  if (sort === "price-asc") items.sort((a, b) => price(a) - price(b) || a.id.localeCompare(b.id));
  else if (sort === "price-desc") items.sort((a, b) => price(b) - price(a) || a.id.localeCompare(b.id));
  else if (sort === "name") items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  else items.sort((a, b) => Number(b.featured) - Number(a.featured) ||
    (a.styleRank ?? -1) - (b.styleRank ?? -1) ||
    (a.categoryRank ?? -1) - (b.categoryRank ?? -1) || a.id.localeCompare(b.id));

  const pageSize = Math.max(1, Math.min(48, Number.parseInt(filter.get("limit"), 10) || 24));
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.max(1, Math.min(pages, Number.parseInt(filter.get("page"), 10) || 1));
  return json({ products: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pages });
}

async function paymentOptions(env, url) {
  const gateway = await activeGateway(env);
  const valid = gateway?.storefront === url.origin && gateway;
  return json({
    methods: paymentChoices.map(method => ({ ...method, enabled: method.id === "cod" || Boolean(valid) })),
    mode: valid ? gateway.mode : null,
  });
}

async function checkout(request, env, user) {
  const db = env.DB;
  await rateLimit(request, db, "checkout", 15, 600, user.id);
  const input = await body(request);
  const key = string(input.requestKey, "checkout reference", 12, 64);
  const prior = await get(db, "SELECT * FROM orders WHERE user_id=? AND request_key=?", user.id, key);
  if (prior) return json({ order: presentOrder(prior) });
  const sampleOrder = input.sampleOrder === true;
  const paymentMethod = input.paymentMethod || "cod";
  if (!paymentChoices.some(item => item.id === paymentMethod)) fail(400, "Choose a valid payment method.");
  if (sampleOrder && paymentMethod !== "cod") fail(400, "Sample checkout does not accept payments.");
  const online = paymentMethod !== "cod";
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 25) fail(400, "Add between 1 and 25 different items to your bag.");
  const ids = new Map();
  const items = [];
  const quantities = new Map();
  for (const line of input.items) {
    if (!line || typeof line !== "object") fail(400, "Invalid item.");
    const id = string(line.id, "product", 4, 80);
    const product = ids.get(id) || await productById(db, id);
    if (!product?.active) fail(409, "An item in your bag is no longer available.");
    if (Boolean(product.sample) !== sampleOrder) fail(409, "Check out shop items and samples separately.");
    if (line.price !== product.price) fail(409, "Pricing changed. Return to your bag and review the updated total.");
    ids.set(id, product);
    const quantity = integer(line.quantity, "quantity", 1, 10);
    const size = string(line.size, "size", 1, 15);
    if (!sizeOptions(product.category).includes(size)) fail(400, "Select a valid product size.");
    const total = (quantities.get(id) || 0) + quantity;
    if (total > product.stock || total > 10) fail(409, `Please reduce the quantity for ${product.name}.`);
    quantities.set(id, total);
    items.push({ id, name: product.name, image: product.image, imagePath: product.imagePath, color: product.color, size, price: product.price, quantity });
  }
  const gateway = online ? await activeGateway(env) : null;
  if (online && (!gateway || gateway.storefront !== new URL(request.url).origin)) fail(409, "This online payment method is unavailable. Choose cash on delivery.");
  const delivery = input.address || {};
  const address = sampleOrder ? {} : {
    name: string(delivery.name, "recipient name", 2, 90),
    phone: internationalPhone(delivery.phone),
    street: string(delivery.street, "street address", 4, 180),
    city: string(delivery.city, "city", 2, 80),
    country: string(delivery.country || "Bangladesh", "country", 2, 80),
    postal: string(delivery.postal || "", "postal code", online ? 2 : 0, 20),
  };
  if (!sampleOrder) {
    if (address.country.toLowerCase() !== "bangladesh") fail(400, "WearTime currently delivers within Bangladesh.");
    address.country = "Bangladesh";
  }
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shipping = sampleOrder || subtotal >= 6000 ? 0 : 150;
  const total = subtotal + shipping;
  if (online && total > 500000) fail(400, "This total is above the online payment limit. Choose cash on delivery.");
  const id = `WT-${randomToken(8).toUpperCase()}`;
  const order = {
    id, created: now(), status: "Placed", address, items, subtotal, shipping, total, payment_method: paymentMethod,
    payment_status: online ? "pending" : "due_on_delivery", payment_mode: gateway?.mode || null,
    is_demo: Number(sampleOrder || gateway?.mode === "sandbox"), is_sample_order: Number(sampleOrder),
  };
  const operations = Array.from(ids.values()).map(product => db.prepare("INSERT OR IGNORE INTO products VALUES (?,?,?,?)")
    .bind(product.id, productData(product), product.stock, Number(product.active)));
  operations.push(db.prepare(`INSERT INTO orders
    (id,user_id,request_key,created,status,address,items,subtotal,shipping,total,payment_method,payment_status,payment_mode,is_demo,is_sample_order)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, user.id, key, order.created, order.status, JSON.stringify(address), JSON.stringify(items), subtotal, shipping, total,
      order.payment_method, order.payment_status, order.payment_mode, order.is_demo, order.is_sample_order));
  try {
    await db.batch(operations);
  } catch (error) {
    const repeated = await get(db, "SELECT * FROM orders WHERE user_id=? AND request_key=?", user.id, key);
    if (repeated) return json({ order: presentOrder(repeated) });
    if (/stock_or_price_changed/.test(String(error))) fail(409, "Stock or pricing changed. Review your bag and try again.");
    throw error;
  }
  if (gateway) {
    const session = await createPaymentSession(gateway, order, user);
    if (session.rejected) {
      await run(db, "UPDATE orders SET status='Cancelled', payment_status='failed' WHERE id=? AND payment_status='pending'", id);
    } else if (session.url) {
      await run(db, "UPDATE orders SET payment_url=? WHERE id=? AND payment_status='pending'", session.url, id);
    }
  }
  return json({ order: presentOrder(await get(db, "SELECT * FROM orders WHERE id=?", id)) }, 201);
}

async function reconcile(env, order, validationId = "") {
  if (!order.payment_mode || ["paid", "collected"].includes(order.payment_status)) return order;
  const config = await activeGateway(env, order.payment_mode);
  if (!config) return order;
  const verified = await verifyPayment(config, order, validationId);
  if (!verified) return order;
  const db = env.DB;
  if (verified.state === "paid") {
    try {
      await run(db, `UPDATE orders SET payment_status=CASE WHEN status='Cancelled' THEN 'review' ELSE 'paid' END,
        payment_reference=?, payment_url=NULL WHERE id=? AND payment_status IN ('pending','review','cancelled','failed')`,
      verified.reference, order.id);
    } catch (error) {
      if (!/UNIQUE/i.test(String(error))) throw error;
      await run(db, "UPDATE orders SET payment_status='review',payment_url=NULL WHERE id=? AND payment_status='pending'", order.id);
    }
  } else if (verified.state === "review") {
    await run(db, "UPDATE orders SET payment_status='review',payment_url=NULL WHERE id=? AND payment_status IN ('pending','cancelled','failed')", order.id);
  } else {
    await run(db, "UPDATE orders SET status='Cancelled',payment_status=?,payment_url=NULL WHERE id=? AND payment_status='pending' AND status='Placed'", verified.state, order.id);
  }
  return get(db, "SELECT * FROM orders WHERE id=?", order.id);
}

async function paymentCallback(request, env, url) {
  const isReturn = url.pathname.endsWith("/return");
  if (request.method !== "POST" && (request.method !== "GET" || !isReturn)) fail(405, "Method not allowed.");
  let form = new URLSearchParams();
  if (request.method === "POST") {
    const type = request.headers.get("Content-Type") || "";
    if (!type.startsWith("application/x-www-form-urlencoded")) fail(415, "Unsupported payment notification format.");
    form = new URLSearchParams(await requestText(request));
  }
  const id = url.searchParams.get("order") || form.get("tran_id");
  if (!orderIdPattern.test(id || "")) fail(400, "Invalid order reference.");
  const order = await get(env.DB, "SELECT * FROM orders WHERE id=?", id);
  if (order?.payment_mode) {
    await rateLimit(request, env.DB, "payment-callback", 25, 600, id);
    const updated = await reconcile(env, order, form.get("val_id") || "");
    if (!isReturn && updated.payment_status === "pending") fail(503, "Payment confirmation is still pending.");
  }
  if (!isReturn) return new Response(null, { status: 204, headers: secureHeaders });
  return new Response(null, { status: 303, headers: { ...secureHeaders, Location: `/payment?order=${id}`, "Cache-Control": "no-store" } });
}

async function merchantSettings(request, env, url) {
  const configuration = await activeGateway(env);
  if (request.method === "GET") {
    return json({
      configured: Boolean(configuration), mode: configuration?.mode || "live", writable: canStoreMerchant(env),
      origin: configuration?.storefront || url.origin,
    });
  }
  if (!canStoreMerchant(env)) fail(503, "Payment settings are temporarily unavailable.");
  const input = await body(request);
  const current = await storedMerchant(env);
  const values = {
    WEARTIME_SSL_MODE: input.mode,
    WEARTIME_SSL_PUBLIC_ORIGIN: url.origin,
    WEARTIME_SSL_STORE_ID: string(input.storeId, "store ID", 2, 60),
    WEARTIME_SSL_STORE_PASSWORD: string(input.storePassword, "store password", 2, 128),
  };
  const next = gatewayConfig(values);
  if (!next) fail(400, "Choose Live or Sandbox and open the store using its HTTPS address.");
  if (configuration && (configuration.mode !== next.mode || configuration.storeId !== next.storeId) &&
      await get(env.DB, "SELECT id FROM orders WHERE payment_status IN ('pending','review') AND payment_mode IS NOT NULL LIMIT 1")) {
    fail(409, "Resolve outstanding payment orders before switching merchant accounts or modes.");
  }
  if (!await checkMerchant(next)) fail(422, "SSLCOMMERZ could not verify these credentials. Check the Store ID, password and gateway mode.");
  if (current && current.WEARTIME_SSL_PUBLIC_ORIGIN !== next.storefront && configuration.mode === next.mode &&
      await get(env.DB, "SELECT id FROM orders WHERE payment_status='pending' LIMIT 1")) {
    fail(409, "Resolve pending payments before changing the store address.");
  }
  await saveMerchant(env, values);
  return json({ configured: true, mode: next.mode, origin: next.storefront });
}

async function saveProduct(request, env, id) {
  const db = env.DB;
  const input = await body(request);
  const previous = id ? await productById(db, id) : null;
  if (id && !previous) fail(404, "Product not found.");
  id ||= `WT-C-${randomToken(7).toUpperCase()}`;
  const department = string(input.department, "department", 3, 10);
  const category = string(input.category, "category", 3, 30);
  if (!departments.includes(department) || !categories.some(item => item.name === category)) fail(400, "Choose a valid department and category.");
  const price = integer(input.price, "price", 1, 10000000);
  const oldPrice = input.oldPrice === null ? null : integer(input.oldPrice, "former price", price + 1, 10000000);
  const hex = string(input.hex, "color swatch", 7, 7);
  if (!/^#[a-f\d]{6}$/i.test(hex)) fail(400, "Choose a valid color swatch.");
  const product = {
    id, name: string(input.name, "product name", 2, 90), department, category,
    price, oldPrice, hex, color: string(input.color, "color", 2, 40),
    stock: integer(input.stock, "stock", 0, 100000), image: integer(input.image, "catalog image", 1, 48),
    description: string(input.description, "description", 2, 500),
    winter: input.winter === true, featured: input.featured === true, active: input.active === true,
    sample: input.sample === true,
  };
  for (const key of ["group", "categoryRank", "styleRank"]) {
    if (previous?.[key] !== undefined) product[key] = previous[key];
  }
  if (input.imagePath) {
    const match = mediaPattern.exec(input.imagePath);
    if (!match || !env.MEDIA || !await env.MEDIA.head(match[1])) fail(400, "Choose an uploaded product photo.");
    product.imagePath = input.imagePath;
  } else if (previous?.imagePath) product.imagePath = previous.imagePath;
  const expected = previous ? integer(input.expectedStock, "original stock", 0, 100000) : product.stock;
  if (previous && previous.stock !== expected) fail(409, "Stock changed. Reopen the product and try again.");
  const saved = await run(db, `INSERT INTO products VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data,stock=excluded.stock,active=excluded.active
    WHERE products.stock=?`, id, productData(product), product.stock, Number(product.active), expected);
  if (!saved.meta.changes) fail(409, "Stock changed. Reopen the product and try again.");
  return json({ product }, previous ? 200 : 201);
}

function photoType(bytes) {
  if (bytes.length < 24) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return "image/png";
  if (String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}

async function uploadPhoto(request, env) {
  if (!env.MEDIA) fail(503, "Image storage is temporarily unavailable.");
  const bytes = await requestBytes(request, 2 * 1024 * 1024);
  const contentType = photoType(bytes);
  if (!contentType || request.headers.get("Content-Type") !== contentType) fail(415, "Upload a JPEG, PNG or WebP photograph.");
  const key = randomToken(16);
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType } });
  return json({ path: `/media/u/${key}` }, 201);
}

async function api(request, env, url) {
  const db = env.DB;
  if (!db) fail(503, "The store database is unavailable.");
  const { method } = request;
  const path = url.pathname;
  if (["/api/payments/return", "/api/payments/ipn"].includes(path)) return paymentCallback(request, env, url);
  if (mutation.has(method) && request.headers.get("Origin") !== url.origin) fail(403, "Request origin is invalid.");
  if (method === "GET" && path === "/api/health") {
    await get(db, "SELECT 1 AS ok FROM users LIMIT 1");
    return json({ ok: true });
  }
  if (method === "GET" && path === "/api/products") return catalog(url, db);
  if (method === "GET" && path === "/api/payment-options") return paymentOptions(env, url);
  if (method === "GET" && path.startsWith("/api/products/")) {
    const product = await productById(db, path.split("/").at(-1));
    if (!product?.active) fail(404, "Product not found.");
    const variants = product.group ? (await productsList(db)).filter(item => item.active && productGroup(item) === product.group) : [product];
    return json({ product, variants });
  }
  if (method === "GET" && path === "/api/account") {
    const user = await currentUser(request, db);
    return json({ user: user ? publicUser(user) : null });
  }
  if (method === "POST" && path === "/api/register") return register(request, env);
  if (method === "POST" && path === "/api/login") return login(request, env);
  if (method === "POST" && path === "/api/logout") {
    const token = sessionToken(request);
    if (token) await run(db, "DELETE FROM sessions WHERE id=?", await digest(token));
    return json({ ok: true }, 200, { "Set-Cookie": cookie(request, "", 0) });
  }
  if (path === "/api/orders") {
    const user = await requireUser(request, db);
    if (method === "GET") return json({ orders: (await query(db, "SELECT * FROM orders WHERE user_id=? ORDER BY created DESC LIMIT 100", user.id)).map(presentOrder) });
    if (method === "POST") return checkout(request, env, user);
  }
  if (method === "POST" && /^\/api\/orders\/WT-[A-F\d]{16}\/payment$/.test(path)) {
    const user = await requireUser(request, db);
    const id = path.split("/")[3];
    await rateLimit(request, db, "payment-status", 30, 600, user.id);
    const order = await get(db, "SELECT * FROM orders WHERE id=? AND user_id=?", id, user.id);
    if (!order) fail(404, "Order not found.");
    return json({ order: presentOrder(await reconcile(env, order)) });
  }
  if (method === "GET" && path === "/api/admin/setup") {
    return json({ available: Boolean(env.WEARTIME_SETUP_CODE && !(await get(db, "SELECT id FROM users WHERE role='admin'"))) });
  }
  if (method === "POST" && path === "/api/admin/setup") return register(request, env, true);

  if (path.startsWith("/api/admin/")) {
    const adminUser = await requireUser(request, db, true);
    if (path === "/api/admin/payments" && ["GET", "POST"].includes(method)) {
      if (method === "POST") await rateLimit(request, db, "merchant-settings", 10, 600, adminUser.id);
      return merchantSettings(request, env, url);
    }
    if (method === "POST" && path === "/api/admin/media") {
      await rateLimit(request, db, "product-media", 45, 600, adminUser.id);
      return uploadPhoto(request, env);
    }
    if (method === "GET" && path === "/api/admin/summary") {
      const products = await productsList(db);
      const summary = await get(db, "SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN payment_status IN ('paid','collected') THEN total END),0) AS value FROM orders WHERE is_demo=0");
      const users = await get(db, "SELECT COUNT(*) AS customers FROM users WHERE role='customer'");
      const groups = groupProducts(products.filter(product => product.active));
      return json({ ...summary, ...users, activeProducts: groups.length, lowStock: groups.filter(product => !product.sample && product.stock < 10).length });
    }
    if (method === "GET" && path === "/api/admin/products") return catalog(url, db, true);
    if (method === "POST" && path === "/api/admin/products") return saveProduct(request, env);
    if (method === "PUT" && path.startsWith("/api/admin/products/")) return saveProduct(request, env, path.split("/").at(-1));
    if (method === "GET" && path === "/api/admin/orders") {
      const page = Math.max(1, Math.min(10000, Number.parseInt(url.searchParams.get("page"), 10) || 1));
      const orders = await query(db, "SELECT * FROM orders ORDER BY created DESC, id DESC LIMIT 41 OFFSET ?", (page - 1) * 40);
      return json({ orders: orders.slice(0, 40).map(presentOrder), hasMore: orders.length > 40, page });
    }
    if (method === "PATCH" && path.startsWith("/api/admin/orders/")) {
      const id = path.split("/").at(-1);
      const { status } = await body(request);
      const order = await get(db, "SELECT * FROM orders WHERE id=?", id);
      if (!order) fail(404, "Order not found.");
      if (!allowedStatus[order.status].includes(status)) fail(409, "This order cannot move to that status.");
      if (order.is_sample_order && status !== "Cancelled") fail(409, "Sample orders are excluded from fulfillment.");
      if (order.payment_mode && (order.payment_status !== "paid" || status === "Cancelled")) {
        fail(409, "Check the online payment before handling this order. Paid cancellations require a merchant refund.");
      }
      const paymentState = order.payment_method === "cod" && status === "Delivered" ? "collected" :
        status === "Cancelled" ? "cancelled" : order.payment_status;
      const updated = await run(db, "UPDATE orders SET status=?,payment_status=? WHERE id=? AND status=? AND payment_status=?",
        status, paymentState, id, order.status, order.payment_status);
      if (!updated.meta.changes) fail(409, "Order status changed. Refresh and try again.");
      return json({ order: presentOrder({ ...order, status, payment_status: paymentState }) });
    }
    if (method === "POST" && /^\/api\/admin\/orders\/WT-[A-F\d]{16}\/payment$/.test(path)) {
      const id = path.split("/")[4];
      await rateLimit(request, db, "admin-payment-status", 40, 600, adminUser.id);
      const order = await get(db, "SELECT * FROM orders WHERE id=?", id);
      if (!order) fail(404, "Order not found.");
      return json({ order: presentOrder(await reconcile(env, order)) });
    }
  }
  fail(404, "Page not found.");
}

export function createHandler(assets) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      try {
        if (url.pathname.startsWith("/api/")) return await api(request, env, url);
        if (request.method !== "GET" && request.method !== "HEAD") fail(405, "Method not allowed.");
        const uploaded = mediaPattern.exec(url.pathname);
        if (uploaded) {
          const file = await env.MEDIA?.get(uploaded[1]);
          if (!file) fail(404, "Photo not found.");
          return new Response(request.method === "HEAD" ? null : file.body, {
            headers: { ...secureHeaders, "Content-Type": file.httpMetadata.contentType, "Cache-Control": "public, max-age=604800, immutable" },
          });
        }
        if (!Object.hasOwn(assets, url.pathname)) fail(404, "Page not found.");
        const [media, payload, binary] = assets[url.pathname];
        const bytes = binary ? Uint8Array.from(atob(payload), char => char.charCodeAt(0)) : payload;
        return new Response(request.method === "HEAD" ? null : bytes, {
          headers: { ...secureHeaders, "Content-Type": media, "Cache-Control": binary ? "public, max-age=3600" : "no-cache" },
        });
      } catch (error) {
        if (error instanceof RequestError) return json({ error: error.message }, error.status);
        console.error("WearTime request failed", request.method, url.pathname, error?.name);
        return json({ error: "The store could not complete your request. Please try again." }, 500);
      }
    },
  };
}
