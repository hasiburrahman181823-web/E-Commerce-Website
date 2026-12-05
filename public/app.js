import { categories, colors, departments, priceBands, sizeOptions } from "/catalog.js?v=7";
import { paintVariant } from "/variant-colors.js?v=7";

const $ = selector => document.querySelector(selector);
const html = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const image = value => `/media/p${Number(value) || 1}.webp`;
const money = value => `৳${new Intl.NumberFormat("en-BD").format(value)}`;
const date = value => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(value * 1000);
const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* This browser session remains usable when storage is disabled. */ }
};
const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.5c0 4.4-8.8 9.5-8.8 9.5S3.2 12.9 3.2 8.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.8 1.5Z"/></svg>';
const setupRoute = location.pathname === "/admin/setup";
const adminRoute = location.pathname.startsWith("/admin");
const paymentRoute = location.pathname === "/payment";
const bag = load("wt-bag", []);
const groupKey = id => /^WT-\d{5}$/.test(id) ? `WT-P-${id.slice(4, -1)}` : id;
const saved = Array.from(new Map(load("wt-saved", []).map(item => [groupKey(item.id), item])).values());
const recent = load("wt-recent", []);
const cache = new Map();
const variantGroups = new Map();
const dialog = $("#panel");
const content = $("#panel-content");
const emptyFilters = { category: "", color: "", size: "", price: "", buyable: "" };
const state = { scope: "winter", ...emptyFilters, q: "", sort: "", page: 1, generation: 0, panel: "", user: null, pendingCheckout: "", checkoutKind: "" };
const admin = { tab: { "#payments": "Payments", "#orders": "Orders" }[location.hash] || "Products", page: 1, q: "", generation: 0 };
let toastTimer;
let checkoutKey = null;
const paymentLabels = { cod: "Cash on delivery", bkash: "bKash", nagad: "Nagad", card: "Card" };
const paymentStates = {
  due_on_delivery: "Due on delivery", collected: "Cash collected", pending: "Payment pending",
  paid: "Paid", failed: "Payment failed", cancelled: "Payment cancelled", review: "Payment under review",
};
const fallbackMethods = Object.entries(paymentLabels).map(([id, label]) => ({ id, label, enabled: id === "cod" }));
const swatch = hex => `<svg class="swatch" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="${html(hex)}" stroke="#665e5e"/></svg>`;
const isSaved = id => saved.some(item => groupKey(item.id) === groupKey(id));
const productImage = item => /^\/media\/u\/[a-f\d]{32}$/.test(item.imagePath || "") ? item.imagePath : image(item.image);

async function api(path, method = "GET", input) {
  const response = await fetch(`/api${path}`, {
    method, credentials: "same-origin",
    ...(input === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "This request could not be completed.");
  return data;
}

function showToast(message) {
  if (dialog.open) {
    let status = content.querySelector("[data-panel-status]");
    if (!status) {
      status = document.createElement("p");
      status.className = "notice";
      status.dataset.panelStatus = "";
      status.setAttribute("role", "status");
      content.prepend(status);
    }
    status.textContent = message;
    return;
  }
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  toastTimer = setTimeout(() => { $("#toast").textContent = ""; }, 3500);
}

function panel(title, markup, current) {
  state.panel = current;
  dialog.dataset.view = current;
  $("#panel-title").textContent = title;
  content.innerHTML = markup;
  content.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  else content.querySelector("[autofocus]")?.focus();
}

function refreshBag() {
  const count = bag.reduce((sum, item) => sum + item.quantity, 0);
  const badge = $("#bag-counter");
  if (Number(badge.textContent) !== count) {
    badge.classList.remove("bag-pop");
    requestAnimationFrame(() => badge.classList.add("bag-pop"));
  }
  badge.textContent = String(count);
  $(".bag-button").setAttribute("aria-label", `Shopping bag, ${count} items`);
  save("wt-bag", bag);
}

function formatPrice(product) {
  return `${product.oldPrice ? `<del>${money(product.oldPrice)}</del>` : ""}${money(product.price)}`;
}

function productCard(product) {
  const stored = isSaved(product.id);
  const colors = product.swatches || [];
  const prices = product.maxPrice > product.startingPrice ? `From ${money(product.startingPrice)}` : formatPrice(product);
  return `<article class="product-card">
    <button class="product-media" type="button" data-product="${html(product.id)}" aria-label="View ${html(product.name)}">
      <img src="${productImage(product)}" alt="" width="384" height="384" loading="lazy">
      ${product.sample ? '<span class="badge">Sample</span>' : !product.stock ? '<span class="badge">Sold out</span>' : product.oldPrice ? '<span class="badge">Sale</span>' : ""}
    </button>
    <button class="icon-button save-button ${stored ? "saved" : ""}" type="button" data-save="${html(product.id)}" aria-pressed="${stored}" aria-label="Save ${html(product.name)}">${heart}</button>
    <div class="product-detail"><p class="product-category">${html(product.fits?.join(" & ") || product.department)} · ${colors.length > 1 ? `${colors.length} colors` : html(product.color)}</p>
      <h3><button class="product-name" type="button" data-product="${html(product.id)}">${html(product.name)}</button></h3>
      <p class="product-price">${prices}</p>
      ${colors.length > 1 ? `<div class="swatch-list" role="group" aria-label="Available colors">${colors.slice(0, 6).map(({ id, color, hex }) => `<button class="card-swatch" type="button" data-product="${html(id)}" aria-label="View ${html(product.name)} in ${html(color)}" title="${html(color)}">${swatch(hex)}</button>`).join("")}</div>` : ""}
      <button class="card-quick-add" type="button" data-product="${html(product.id)}">Choose options<span aria-hidden="true">+</span></button></div>
  </article>`;
}

function renderRecent() {
  $("#recent-section").hidden = !recent.length;
  recent.forEach(product => { if (!cache.has(product.id)) cache.set(product.id, product); });
  $("#recent-grid").innerHTML = recent.map(productCard).join("");
}

function rememberProduct(product) {
  const at = recent.findIndex(item => groupKey(item.id) === groupKey(product.id));
  if (at >= 0) recent.splice(at, 1);
  recent.unshift(product);
  recent.splice(4);
  save("wt-recent", recent);
  renderRecent();
}

function pager(page, pages, adminView = false) {
  if (pages === 1 && page === 1) return "";
  const text = adminView && admin.tab === "Orders" ? `Page ${page}` : `Page ${page} of ${pages}`;
  return `${page > 1 ? `<button class="button button-plain" type="button" data-page="${page - 1}">Previous</button>` : ""}
    <span>${text}</span>${page < pages ? `<button class="button button-plain" type="button" data-page="${page + 1}">Next</button>` : ""}`;
}

async function renderCatalog() {
  const run = ++state.generation;
  const parameters = new URLSearchParams({ page: state.page, limit: 16 });
  if (state.scope === "winter") parameters.set("winter", "1");
  if (state.scope === "sale") parameters.set("sale", "1");
  if (departments.includes(state.scope)) parameters.set("department", state.scope);
  for (const key of Object.keys(emptyFilters)) {
    if (state[key]) parameters.set(key, state[key]);
  }
  if (state.q) parameters.set("q", state.q);
  if (state.sort) parameters.set("sort", state.sort);
  const heading = state.q ? "Search results" : state.category || ({ Men: "Menswear", Women: "Womenswear", sale: "Sale", all: "All products" })[state.scope] || "The winter edit";
  $("#shop-title").textContent = heading;
  $("#catalog-q").value = state.q;
  const filterForm = $("#filters-form");
  for (const key of ["category", "color", "size", "price"]) filterForm.elements[key].value = state[key];
  filterForm.elements.buyable.checked = state.buyable === "1";
  const active = Object.keys(emptyFilters).filter(key => state[key]);
  $("#filter-count").hidden = !active.length;
  $("#filter-count").textContent = String(active.length);
  $("#active-filters").innerHTML = active.map(key => {
    const label = key === "price" ? priceBands.find(band => band.id === state.price)?.label : key === "buyable" ? "Ready to order" : state[key];
    return `<button type="button" data-clear-filter="${key}" aria-label="Remove filter ${html(label)}">${html(label)} <span aria-hidden="true">×</span></button>`;
  }).join("");
  $("#sort-filter").value = state.sort;
  $("#shop-tabs").querySelectorAll("button").forEach(button => {
    const current = button.dataset.shop === state.scope && !state.q;
    button.classList.toggle("selected", current);
    button.setAttribute("aria-pressed", current);
  });
  const grid = $("#product-grid");
  grid.setAttribute("aria-busy", "true");
  try {
    const result = await api(`/products?${parameters}`);
    if (run !== state.generation) return;
    result.products.forEach(product => cache.set(product.id, product));
    state.page = result.page;
    $("#results-count").textContent = `${result.total} ${result.total === 1 ? "product" : "products"}${state.q ? ` for “${state.q}”` : ""}`;
    grid.innerHTML = result.products.length ? result.products.map(productCard).join("") :
      '<p class="empty">No products match. <button class="text-button" type="button" data-action="reset-filters">Clear filters</button></p>';
    $("#pagination").innerHTML = pager(result.page, result.pages);
  } catch (error) {
    if (run === state.generation) {
      grid.innerHTML = `<p class="empty">${html(error.message)} <button class="text-button" data-action="reload-products" type="button">Retry</button></p>`;
      $("#pagination").replaceChildren();
    }
  } finally {
    if (run === state.generation) grid.removeAttribute("aria-busy");
  }
}

function shop(scope, category = "", q = "", scroll = true) {
  if (adminRoute) return;
  Object.assign(state, emptyFilters, { scope, category, q, page: 1 });
  if (dialog.open) dialog.close();
  $("#primary-nav").classList.remove("open");
  $("#mobile-menu").setAttribute("aria-expanded", "false");
  if (scroll) {
    const key = q ? "shop" : category.toLowerCase() || (scope === "all" ? "shop" : scope.toLowerCase());
    history.replaceState(null, "", `#${key}`);
    $("#shop").scrollIntoView({ block: "start" });
  }
  void renderCatalog();
}

function search() {
  panel("Find your next layer", `<form class="stack" data-form="search">
    <label>Search the catalog<input name="q" type="search" maxlength="100" value="${html(state.q)}" placeholder="Try a puffer, sneakers or watches" autofocus required></label>
    <button type="submit" class="button button-wine">Search products</button>
    <div class="search-suggestions">${["Outerwear", "Knitwear", "Shoes", "Accessories"].map(category => `<button class="button button-plain" type="button" data-category="${category}">${category}</button>`).join("")}</div>
  </form>`, "search");
}

async function productPanel(id) {
  panel("Product details", '<p class="help">Loading product…</p>', "product");
  const expected = content.firstElementChild;
  try {
    const { product, variants } = await api(`/products/${encodeURIComponent(id)}`);
    if (!dialog.open || state.panel !== "product" || content.firstElementChild !== expected) return;
    variants.forEach(item => cache.set(item.id, item));
    variantGroups.set(groupKey(id), variants);
    rememberProduct(product);
    showVariant(product.id);
  } catch (error) {
    if (dialog.open && content.firstElementChild === expected) content.innerHTML = `<p class="notice">${html(error.message)}</p>`;
  }
}

function showVariant(id, previousSize = "", focus = false) {
  const product = cache.get(id);
  const variants = variantGroups.get(groupKey(id)) || [product];
  const fits = Array.from(new Set(variants.map(item => item.department)));
  const fitVariants = variants.filter(item => item.department === product.department);
  const sizes = sizeOptions(product.category);
  const scrollTop = focus ? content.scrollTop : 0;
  const preview = product.sample && !product.imagePath && product.image >= 13 && product.image <= 48;
  panel(product.name, `<div class="quick-shop"><div class="quick-shop-media">
      <img class="panel-image" src="${productImage(product)}" alt="${html(product.name)} in ${html(product.color)}">
      ${preview ? '<canvas class="variant-preview" aria-hidden="true"></canvas><span class="preview-label">Color preview</span>' : ""}
    </div><div class="quick-shop-info">
    <div class="p-summary"><p class="product-category">${html(product.department)} · ${html(product.category)}</p>
      <p class="product-price">${formatPrice(product)}</p><p>${html(product.description)}</p></div>
    ${fits.length > 1 ? `<div class="variant-picker tabs" role="group" aria-label="Department">
      ${fits.map(fit => {
        const match = variants.find(item => item.department === fit && item.color === product.color) || variants.find(item => item.department === fit);
        return `<button class="${fit === product.department ? "selected" : ""}" type="button" data-variant="${html(match.id)}" aria-pressed="${fit === product.department}">${html(fit)}</button>`;
      }).join("")}</div>` : ""}
    <p class="variant-caption" aria-live="polite"><strong>Color</strong> ${html(product.color)}</p>
    ${fitVariants.length > 1 ? `<div class="variant-picker" role="group" aria-label="Choose a color">
      ${fitVariants.map(item => `<button class="swatch-button" type="button" data-variant="${html(item.id)}" aria-label="${html(item.color)}${item.stock ? "" : ", sold out"}" aria-pressed="${item.id === id}" title="${html(item.color)}">${swatch(item.hex)}</button>`).join("")}</div>` : ""}
    ${product.stock ? `<form class="stack product-order" data-form="add" data-id="${html(id)}">
      <label>Size<select name="size" required>${sizes.length > 1 ? '<option value="">Select a size</option>' : ""}${sizes.map(size => `<option${size === previousSize ? " selected" : ""}>${html(size)}</option>`).join("")}</select></label>
      ${product.sample ? '<p class="help sample-note">Sample order · No payment or delivery</p>' : '<p class="help">In stock · Delivery in Bangladesh</p>'}
      <div class="product-actions"><button class="button button-plain" type="submit" value="bag">Add to bag</button><button class="button button-wine" type="submit" value="checkout">${product.sample ? "Test order" : "Buy now"}</button></div>
      <p class="notice" role="alert"></p>
    </form>` : '<p class="notice">This color is sold out.</p>'}
    <button class="text-button save-product-link" type="button" data-save="${html(id)}">${isSaved(id) ? "Remove from saved items" : "Save for later"}</button></div></div>`, "product");
  content.scrollTop = scrollTop;
  if (preview) void paintVariant(content.querySelector(".panel-image"), content.querySelector(".variant-preview"), product.image, product.hex).catch(() => {});
  if (focus) content.querySelector(`${focus}[data-variant][aria-pressed=true]`)?.focus({ preventScroll: true });
}

function toggleSaved(id, button) {
  const index = saved.findIndex(item => groupKey(item.id) === groupKey(id));
  const product = cache.get(id);
  if (index >= 0) saved.splice(index, 1);
  else if (product) saved.push({ id, name: product.name, image: product.image, imagePath: product.imagePath, color: product.color, price: product.price });
  else return;
  save("wt-saved", saved);
  const active = index < 0;
  document.querySelectorAll(".save-button").forEach(element => {
    if (groupKey(element.dataset.save) !== groupKey(id)) return;
    element.classList.toggle("saved", active);
    element.setAttribute("aria-pressed", active);
  });
  if (state.panel === "wishlist" && dialog.open) wishlist();
  if (state.panel === "product" && dialog.open && button) button.textContent = active ? "Remove from saved items" : "Save for later";
  showToast(active ? "Item saved." : "Item removed from saved items.");
}

function wishlist() {
  panel("Saved items", saved.length ? saved.map(item => `<article class="bag-item">
    <img src="${productImage(item)}" alt="" width="76" height="76"><div>
      <button class="product-name" data-product="${html(item.id)}" type="button">${html(item.name)}</button>
      <p>${html(item.color)} · ${money(item.price)}</p></div>
    <button class="text-button" type="button" data-save="${html(item.id)}">Remove</button></article>`).join("") :
    '<p class="empty">Save pieces you like as you shop.</p>', "wishlist");
}

const bagKind = item => item.sample ? "sample" : "shop";
const bagItems = kind => bag.filter(item => bagKind(item) === kind);

function orderTotals(items, sampleOrder = false) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (sampleOrder) return `<div class="totals"><p><span>Sample value</span><span>${money(subtotal)}</span></p><p><span>Amount to pay</span><span>${money(0)}</span></p></div>`;
  const delivery = subtotal >= 6000 || subtotal === 0 ? 0 : 150;
  return `<div class="totals"><p><span>Subtotal</span><span>${money(subtotal)}</span></p>
    <p><span>Delivery</span><span>${delivery ? money(delivery) : "Free"}</span></p>
    <p><span>Total</span><span>${money(subtotal + delivery)}</span></p></div>`;
}

function bagPanel() {
  panel("Shopping bag", bag.length ? ["shop", "sample"].map(kind => {
    const items = bagItems(kind);
    if (!items.length) return "";
    const sample = kind === "sample";
    return `<section class="bag-group"><h3>${sample ? "Sample items" : "Ready to order"} <span class="count-pill">${items.reduce((total, item) => total + item.quantity, 0)}</span></h3>
    ${items.map(item => {
      const index = bag.indexOf(item);
      return `<article class="bag-item">
    <img src="${productImage(item)}" alt="" width="76" height="76"><div>
      <button class="product-name" type="button" data-product="${html(item.id)}">${html(item.name)}</button>
      <p>${item.hex ? swatch(item.hex) : ""} ${html(item.color)} · Size ${html(item.size)}</p>
      <div class="quantity"><button type="button" data-bag="${index}" data-change="-1" aria-label="Decrease quantity for ${html(item.name)}">−</button><span>${item.quantity}</span><button type="button" data-bag="${index}" data-change="1" aria-label="Increase quantity for ${html(item.name)}">+</button></div></div>
    <div><p>${money(item.price * item.quantity)}</p><button class="text-button" type="button" data-bag="${index}" data-change="remove">Remove</button></div></article>`;
    }).join("")}
    ${orderTotals(items, sample)}<button class="button button-wine full-button" type="button" data-action="${sample ? "sample-checkout" : "checkout"}">${sample ? "Continue to test checkout" : "Continue to checkout"}</button></section>`;
  }).join("") :
    '<p class="empty">Your bag is empty.</p><button class="button button-wine" type="button" data-action="close">Continue shopping</button>', "bag");
}

function changeBag(index, change) {
  const item = bag[index];
  if (!item) return;
  if (change === "remove" || item.quantity + Number(change) <= 0) bag.splice(index, 1);
  else {
    const total = bag.filter(line => line.id === item.id).reduce((sum, line) => sum + line.quantity, 0);
    if (change === "1" && total >= 10) return showToast("Limit of 10 per product.");
    item.quantity += Number(change);
  }
  checkoutKey = null;
  refreshBag();
  bagPanel();
}

function phoneField(value = "") {
  return `<label>International phone<input name="phone" type="tel" autocomplete="tel" maxlength="40" placeholder="+880 1XXXXXXXXX" value="${html(value)}" required></label>`;
}

function auth(mode = "login") {
  const register = mode !== "login";
  const setup = mode === "setup";
  panel(setup ? "Set up administrator" : register ? "Create an account" : "Sign in", `<form class="stack" data-form="${mode}">
    ${setup ? '<label>One-time setup code<input name="setupCode" type="password" autocomplete="off" required></label>' : ""}
    ${register ? `<label>Full name<input name="name" autocomplete="name" minlength="2" maxlength="90" required></label>
      <label>Email address<input name="email" type="email" autocomplete="email" maxlength="254" required></label>${phoneField()}` :
      '<label>Email or international phone<input name="identifier" type="text" autocomplete="username" maxlength="254" required autofocus></label>'}
    <label>Password<input name="password" type="password" autocomplete="${register ? "new-password" : "current-password"}" ${register ? `minlength="${setup ? 14 : 10}"` : ""} maxlength="128" required></label>
    ${register ? `<p class="help">Use at least ${setup ? 14 : 10} characters. Include the country code in your phone number.</p>` : ""}
    <p class="notice" role="alert"></p>
    <button type="submit" class="button button-wine">${setup ? "Create administrator" : register ? "Create account" : "Sign in"}</button>
  </form>${!adminRoute ? `<button class="button button-plain" type="button" data-action="${register ? "login" : "register"}">${register ? "Already have an account? Sign in" : "Create a customer account"}</button>` : ""}`, "account");
}

function orderCard(order, showAddress = false) {
  const address = order.address;
  const orderStages = ["Placed", "Processing", "Shipped", "Delivered"];
  const currentStage = orderStages.indexOf(order.status);
  return `<details class="small-card"><summary><strong>${html(order.id)}</strong> · ${html(order.status)} · ${order.is_sample_order ? "Sample" : money(order.total)}</summary>
    <p class="help">${date(order.created)}${order.is_demo ? " · Test order" : ""}</p>
    <p><span class="payment-chip">${order.is_sample_order ? "No charge · No delivery" : `${html(paymentLabels[order.payment_method] || paymentLabels.cod)} · ${html(paymentStates[order.payment_status] || paymentStates.due_on_delivery)}`}</span></p>
    ${!order.is_sample_order && currentStage >= 0 ? `<ol class="order-progress" aria-label="Delivery progress">${orderStages.map((stage, index) => `<li class="${index <= currentStage ? "is-reached" : ""}" ${index === currentStage ? 'aria-current="step"' : ""}>${stage}</li>`).join("")}</ol>` : ""}
    <ul>${order.items.map(item => `<li>${html(item.name)} · ${html(item.color)} · ${html(item.size)} × ${item.quantity}</li>`).join("")}</ul>
    ${!showAddress && order.payment_status === "pending" && order.payment_url ? `<a class="button button-wine" href="${html(order.payment_url)}">Continue payment</a>` : ""}
    ${order.payment_method && order.payment_method !== "cod" && ["pending", "review"].includes(order.payment_status) ? `<button class="button button-plain" type="button" data-check-payment="${html(order.id)}">Check payment status</button>` : ""}
    ${showAddress && !order.is_sample_order ? `<address class="admin-order-address">${html(address.name)} · ${html(address.phone)}<br>${html(address.street)}, ${html(address.city)}, ${html(address.country)} ${html(address.postal)}</address>` : ""}</details>`;
}

async function account() {
  state.pendingCheckout = false;
  if (!state.user) return auth();
  const user = state.user;
  panel("My account", `<p><strong>${html(user.name)}</strong></p><p class="help">${html(user.email)} · ${html(user.phone)}</p>
    <div class="admin-buttons"><button class="button button-plain" type="button" data-action="logout">Sign out</button>
    ${user.role === "admin" ? '<a class="button button-wine" href="/admin">Store admin</a>' : ""}</div>
    <h3>Order history</h3><div id="my-orders"><p class="help">Loading orders…</p></div>`, "account");
  const section = $("#my-orders");
  try {
    const { orders } = await api("/orders");
    section.innerHTML = orders.length ? orders.map(item => orderCard(item)).join("") : '<p class="empty">You have no orders yet.</p>';
  } catch (error) {
    section.innerHTML = `<p class="notice">${html(error.message)}</p>`;
  }
}

async function checkoutPanel(kind = "shop") {
  const lines = bagItems(kind);
  if (!lines.length) return bagPanel();
  if (!state.user) {
    state.pendingCheckout = kind;
    auth();
    content.insertAdjacentHTML("afterbegin", '<p class="checkout-note">Sign in or create an account to finish your order and view it in order history.</p>');
    return;
  }
  const sampleOrder = kind === "sample";
  if (state.checkoutKind !== kind) checkoutKey = null;
  state.checkoutKind = kind;
  panel("Checkout", '<p class="help">Checking current stock and prices…</p>', "checkout");
  const expected = content.firstElementChild;
  try {
    const ids = [...new Set(lines.map(item => item.id))];
    const [results, options] = await Promise.all([
      Promise.allSettled(ids.map(id => api(`/products/${encodeURIComponent(id)}`))),
      sampleOrder ? null : api("/payment-options").catch(() => ({ methods: fallbackMethods, mode: null })),
    ]);
    if (!dialog.open || content.firstElementChild !== expected) return;
    let adjusted = false;
    for (const item of lines) {
      const result = results[ids.indexOf(item.id)];
      if (result.status !== "fulfilled") throw result.reason;
      const product = result.value.product;
      if (product.price !== item.price) {
        item.price = product.price;
        adjusted = true;
      }
      if (Boolean(product.sample) !== sampleOrder) {
        item.sample = Boolean(product.sample);
        refreshBag();
        bagPanel();
        return showToast(`${product.name} moved to ${item.sample ? "sample items" : "shop items"}. Choose checkout again.`);
      }
      if (lines.filter(line => line.id === item.id).reduce((sum, line) => sum + line.quantity, 0) > product.stock) {
        bagPanel();
        return showToast(`Please reduce the quantity for ${product.name}.`);
      }
    }
    if (adjusted) {
      checkoutKey = null;
      refreshBag();
    }
    const user = state.user;
    const review = `<section class="checkout-review"><h3>Order summary</h3>${lines.map(item => `<p><span>${html(item.name)}<small>${html(item.color)} · ${html(item.size)} × ${item.quantity}</small></span><strong>${money(item.price * item.quantity)}</strong></p>`).join("")}</section>`;
    if (sampleOrder) {
      panel("Test checkout", `<form class="stack" data-form="checkout">
        <p class="checkout-note">Try a sample order. No payment or delivery details are needed.</p>
        ${review}${orderTotals(lines, true)}<p class="notice" role="alert"></p>
        <button class="button button-wine" type="submit">Place test order</button>
        <button class="text-button" type="button" data-action="bag">Return to bag</button></form>`, "checkout");
      return;
    }
    panel("Checkout", `<form class="stack" data-form="checkout">
      ${review}<h3 class="checkout-heading">Delivery details</h3>
      ${adjusted ? '<p class="help">Prices have been updated. Review your new total before placing the order.</p>' : ""}
      <label>Recipient’s name<input name="name" autocomplete="name" value="${html(user.name)}" maxlength="90" required></label>
      ${phoneField(user.phone)}
      <label>Street address<input name="street" autocomplete="street-address" maxlength="180" required></label>
      <div class="form-columns"><label>City<input name="city" autocomplete="address-level2" maxlength="80" required></label>
      <label>Postal code<input name="postal" autocomplete="postal-code" maxlength="20"></label></div>
      <label>Delivery country<input name="country" autocomplete="country-name" value="Bangladesh" readonly></label>
      <fieldset class="payment-options"><legend>Payment method</legend>
        ${options.methods.map(method => `<label><input type="radio" name="paymentMethod" value="${html(method.id)}" ${method.id === "cod" ? "checked" : ""} ${method.enabled ? "" : "disabled"}>
            <span>${html(method.label)}</span>${method.enabled ? "" : '<small>Unavailable</small>'}</label>`).join("")}</fieldset>
      <p class="help" data-payment-help>Pay when your order is delivered.</p>
      ${options.mode === "sandbox" ? '<p class="help">Online payments are in sandbox mode.</p>' : ""}
      ${orderTotals(lines)}<p class="notice" role="alert"></p>
      <button class="button button-wine" type="submit">Place order</button>
      <button class="text-button" type="button" data-action="bag">Return to bag</button></form>`, "checkout");
  } catch (error) {
    if (dialog.open && content.firstElementChild === expected) {
      content.innerHTML = `<p class="notice">${html(error.message)}</p><button class="button button-plain" type="button" data-action="bag">Return to bag</button>`;
    }
  }
}

const nextStatus = { Placed: ["Processing", "Cancelled"], Processing: ["Shipped", "Cancelled"], Shipped: ["Delivered"], Delivered: [], Cancelled: [] };

function statusChoices(order) {
  if (order.is_sample_order) return order.status === "Placed" ? ["Cancelled"] : [];
  if (order.payment_method === "cod") return nextStatus[order.status] || [];
  if (order.payment_status === "paid") return (nextStatus[order.status] || []).filter(value => value !== "Cancelled");
  return [];
}

function renderMerchant(data) {
  const mode = data.mode === "sandbox" ? "Sandbox" : "Live";
  return `<h2>Payment settings</h2><p class="help">${data.configured ? `SSLCOMMERZ is connected in ${mode} mode.` : "Connect your SSLCOMMERZ merchant account to accept bKash, Nagad and cards."}</p>
    ${data.writable ? `<form class="stack merchant-form" data-form="merchant">
      <label>Gateway mode<select name="mode"><option value="live" ${data.mode === "live" ? "selected" : ""}>Live</option><option value="sandbox" ${data.mode === "sandbox" ? "selected" : ""}>Sandbox</option></select></label>
      <label>Store ID<input name="storeId" autocomplete="off" maxlength="60" required></label>
      <label>Store Password<input name="storePassword" type="password" autocomplete="new-password" maxlength="128" required></label>
      <p class="help">WearTime verifies your credentials with SSLCOMMERZ before enabling online checkout. This check does not charge money.</p>
      <p class="notice" role="alert"></p><button class="button button-wine" type="submit">Verify and connect</button>
    </form>` : ""}
    <p class="help">IPN URL for your SSLCOMMERZ merchant dashboard</p><p><code>${html(data.origin)}/api/payments/ipn</code></p>`;
}

function showOrderResult(order) {
  if (order.is_sample_order) {
    panel("Test order placed", `<div class="order-success"><p>Reference <strong>${html(order.id)}</strong>. Your sample order is saved in order history.</p>
      ${orderCard(order)}<button class="button button-wine full-button" type="button" data-action="account">View order history</button></div>`, "confirmation");
    content.querySelector("details").open = true;
    return;
  }
  const messages = {
    paid: ["Payment confirmed", "Your payment was verified. You can follow delivery updates from your account."],
    pending: ["Payment pending", "Check your account for updates. If you still need to pay, use the payment link under this order."],
    review: ["Payment under review", "The store is checking this transaction. Please wait for an update before paying again."],
    failed: ["Payment failed", "The gateway could not complete this order. You can return to your bag and try again."],
    cancelled: ["Payment cancelled", "This transaction was cancelled. You can place a new order from your bag."],
    due_on_delivery: ["Order placed", "Pay when your order is delivered. You can follow delivery updates from your account."],
    collected: ["Order delivered", "Payment was recorded by the store."],
  };
  const [title, description] = messages[order.payment_status] || messages.pending;
  panel(title, `<p>${description}</p>${orderCard(order)}
    <button class="button button-wine" type="button" data-action="account">View my orders</button>`, "confirmation");
  content.querySelector("details").open = true;
}

async function checkOrderPayment(id) {
  const prefix = adminRoute ? "/admin" : "";
  const { order } = await api(`${prefix}/orders/${encodeURIComponent(id)}/payment`, "POST");
  if (adminRoute) {
    await renderAdmin();
    showToast(paymentStates[order.payment_status]);
  } else showOrderResult(order);
}

async function paymentReturn() {
  const id = new URLSearchParams(location.search).get("order");
  if (!/^WT-[\dA-F]{16}$/.test(id || "")) return;
  if (!state.user) {
    auth();
    content.insertAdjacentHTML("afterbegin", '<p class="help">Sign in to view your payment status.</p>');
    return;
  }
  panel("Checking payment", '<p class="help">Getting your latest payment status…</p>', "confirmation");
  try { await checkOrderPayment(id); }
  catch (error) { showToast(error.message); }
}

async function renderAdmin() {
  const area = $("#admin");
  area.hidden = false;
  $("#storefront").hidden = true;
  $("#footer").hidden = true;
  $("#primary-nav").hidden = true;
  $(".header-actions").hidden = true;
  $("#mobile-menu").hidden = true;
  document.title = "Store Admin · WearTime";
  const run = ++admin.generation;
  if (state.user?.role !== "admin") {
    area.innerHTML = `<div class="admin-locked"><h1>Store admin</h1>
      <p>${state.user ? "You are signed in as a customer. Sign out to switch to the administrator account." : "Sign in with your administrator account."}</p>
      <div class="admin-buttons"><button type="button" class="button button-wine" data-action="${state.user ? "logout" : "login"}">${state.user ? "Sign out" : "Admin sign in"}</button>
      <a class="button button-plain" href="/">Back to store</a></div><div id="admin-setup-link"></div></div>`;
    if (!state.user) {
      try {
        const { available } = await api("/admin/setup");
        if (run !== admin.generation) return;
        if (available) {
          $("#admin-setup-link").innerHTML = '<a class="text-link" href="/admin/setup">Set up the first administrator</a>';
          if (setupRoute && !dialog.open) auth("setup");
        } else if (setupRoute) $("#admin-setup-link").textContent = "Initial administrator setup is unavailable.";
      } catch (error) {
        if (run === admin.generation) $("#admin-setup-link").textContent = error.message;
      }
    }
    return;
  }
  area.innerHTML = `<h1>Store admin</h1><p class="help">Signed in as ${html(state.user.name)}</p>
    <div id="admin-stats" class="stats"></div>
    <div class="admin-buttons">
      <button type="button" class="button ${admin.tab === "Products" ? "button-wine" : "button-plain"}" data-admin-tab="Products">Products</button>
      <button type="button" class="button ${admin.tab === "Orders" ? "button-wine" : "button-plain"}" data-admin-tab="Orders">Orders</button>
      <button type="button" class="button ${admin.tab === "Payments" ? "button-wine" : "button-plain"}" data-admin-tab="Payments">Payments</button>
      <a class="button button-plain" href="/">View store</a><button type="button" class="button button-plain" data-action="logout">Sign out</button>
    </div>
    <div id="admin-table"><p class="help">Loading ${admin.tab.toLowerCase()}…</p></div>`;
  const parameters = new URLSearchParams({ page: admin.page, limit: 20, q: admin.q });
  try {
    const [metrics, data] = await Promise.all([api("/admin/summary"), api(`/admin/${admin.tab.toLowerCase()}?${parameters}`)]);
    if (run !== admin.generation) return;
    $("#admin-stats").innerHTML = [[metrics.activeProducts, "Active products"], [metrics.lowStock, "Low in stock"], [metrics.orders, "Orders"], [metrics.customers, "Customers"], [money(metrics.value), "Payments received"]]
      .map(([value, label]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join("");
    if (admin.tab === "Payments") {
      $("#admin-table").innerHTML = renderMerchant(data);
      return;
    }
    if (admin.tab === "Products") {
      data.products.forEach(product => cache.set(product.id, product));
      admin.page = data.page;
      $("#admin-table").innerHTML = `<form class="admin-buttons" data-form="admin-search"><label class="sr-only" for="admin-query">Search products</label>
        <input class="admin-search" id="admin-query" type="search" name="q" value="${html(admin.q)}" placeholder="Search by SKU, name or color">
        <button type="submit" class="button button-plain">Search</button><button class="button button-wine" type="button" data-action="add-product">Add product</button></form>
        <p class="help">${data.total} products</p>
        ${data.products.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Product</th><th scope="col">Department</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">Visibility</th><th scope="col">Action</th></tr></thead><tbody>
        ${data.products.map(product => `<tr><td><strong>${html(product.name)}</strong><br><span class="help">${html(product.id)} · ${html(product.color)}</span></td>
        <td>${html(product.department)} · ${html(product.category)}</td><td>${money(product.price)}</td><td>${product.stock}</td>
        <td>${product.active ? product.sample ? "Sample" : "Visible" : "Hidden"}</td><td><button type="button" class="text-button" data-edit="${html(product.id)}">Edit</button></td></tr>`).join("")}
        </tbody></table></div>` : '<p class="empty">No matching products.</p>'}
        <div class="pagination">${pager(data.page, data.pages, true)}</div>`;
    } else {
      $("#admin-table").innerHTML = data.orders.length ? `${data.orders.map(order => `<article class="small-card">
        ${orderCard(order, true)}
        ${statusChoices(order).length ? `<form class="admin-buttons row-control" data-form="status" data-id="${html(order.id)}">
          <label class="sr-only" for="status-${html(order.id)}">Update order ${html(order.id)}</label>
          <select id="status-${html(order.id)}" name="status">${statusChoices(order).map(status => `<option value="${status}">${status === "Delivered" && order.payment_method === "cod" ? "Delivered and cash collected" : status}</option>`).join("")}</select>
          <button type="submit" class="button button-plain">Update</button></form>` : ""}</article>`).join("")}
        <div class="pagination">${pager(data.page, data.hasMore ? data.page + 1 : data.page, true)}</div>` : '<p class="empty">No orders on this page.</p>';
    }
  } catch (error) {
    if (run === admin.generation) $("#admin-table").innerHTML = `<p class="notice">${html(error.message)} <button class="text-button" data-action="reload-admin" type="button">Retry</button></p>`;
  }
}

function editProduct(product) {
  const imageOptions = ["Puffer", "Knit", "Cargo pants", "Sneaker", "Hoodie", "Overshirt", "T-shirt", "Watch", "Menswear", "Womenswear", "Boot", "Scarf",
    ...categories.flatMap(category => category.styles)];
  const defaults = { name: "", department: "Men", category: "Outerwear", price: "", oldPrice: "", stock: 0, color: "", hex: "#39475b", image: 1, description: "", active: true, featured: false, winter: true };
  const item = product || defaults;
  panel(product ? "Edit product" : "Add product", `<form class="stack" data-form="save-product" data-id="${html(item.id)}" data-stock="${item.stock}">
    <label>Product name<input name="name" maxlength="90" value="${html(item.name)}" required></label>
    <div class="form-columns"><label>Department<select name="department">${departments.map(value => `<option ${value === item.department ? "selected" : ""}>${value}</option>`).join("")}</select></label>
    <label>Category<select name="category">${categories.map(({ name }) => `<option ${name === item.category ? "selected" : ""}>${name}</option>`).join("")}</select></label></div>
    <div class="form-columns"><label>Price in BDT<input name="price" type="number" min="1" max="10000000" value="${item.price}" required></label>
    <label>Former price in BDT<input name="oldPrice" type="number" min="1" max="10000000" value="${item.oldPrice ?? ""}"></label></div>
    <div class="form-columns"><label>Color name<input name="color" maxlength="40" value="${html(item.color)}" required></label>
    <label>Color swatch<input name="hex" type="color" value="${html(item.hex)}"></label></div>
    <div class="form-columns"><label>Stock<input name="stock" type="number" min="0" max="100000" value="${item.stock}" required></label>
    <label>Demo image<select name="image">${imageOptions.map((label, i) => `<option value="${i + 1}" ${i + 1 === item.image ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>
    <label>Product photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <p class="help">${item.imagePath ? "A custom photo is attached. Choose a file to replace it." : "Upload JPEG, PNG or WebP up to 2 MB."}</p>
    <label>Description<textarea name="description" maxlength="500" required>${html(item.description)}</textarea></label>
    <label class="inline"><input type="checkbox" name="active" ${item.active ? "checked" : ""}>Show in storefront</label>
    <label class="inline"><input type="checkbox" name="sample" ${item.sample ? "checked" : ""}>Sample only (browsing)</label>
    <label class="inline"><input type="checkbox" name="featured" ${item.featured ? "checked" : ""}>Featured product</label>
    <label class="inline"><input type="checkbox" name="winter" ${item.winter ? "checked" : ""}>Include in winter collection</label>
    <p class="notice" role="alert"></p><button type="submit" class="button button-wine">Save product</button></form>`, "edit-product");
}

const actions = {
  search, account, wishlist, bag: bagPanel, checkout: () => checkoutPanel("shop"),
  "sample-checkout": () => checkoutPanel("sample"), close: () => dialog.close(),
  "reset-filters": () => { Object.assign(state, emptyFilters, { page: 1 }); return renderCatalog(); },
  "clear-recent": () => { recent.splice(0); save("wt-recent", recent); renderRecent(); },
  "shop-help": () => panel("Delivery and ordering", `<div class="checkout-note"><strong>Delivery in Bangladesh</strong><p>Standard delivery costs ৳150. Orders of ৳6,000 or more qualify for free delivery.</p></div>
    <p>Choose your size and color, then open your bag to review your total. You can follow your order from your account.</p>
    <div class="admin-buttons"><button class="button button-wine" type="button" data-action="account">View orders</button><button class="button button-plain" type="button" data-action="payment-methods">Payment methods</button></div>`, "help"),
  "payment-methods": async () => {
    panel("Payment methods", '<p class="help">Loading payment options…</p>', "payment-methods");
    const { methods, mode } = await api("/payment-options");
    if (!dialog.open || state.panel !== "payment-methods") return;
    panel("Payment methods", methods.map(method => `<p class="small-card"><strong>${html(method.label)}</strong>
      <span class="payment-chip">${method.enabled ? method.id !== "cod" && mode === "sandbox" ? "Sandbox" : "Available" : "Unavailable"}</span></p>`).join(""), "payment-methods");
  },
  login: () => auth(), register: () => auth("register"),
  "add-product": () => editProduct(),
  "reload-products": renderCatalog, "reload-admin": renderAdmin,
  logout: async () => {
    await api("/logout", "POST");
    state.user = null;
    state.pendingCheckout = false;
    if (dialog.open) dialog.close();
    if (adminRoute) await renderAdmin();
    showToast("You are signed out.");
  },
};

document.addEventListener("click", event => {
  const target = event.target.closest("[data-shop],[data-category],[data-action],[data-product],[data-save],[data-bag],[data-page],[data-admin-tab],[data-edit],[data-variant],[data-check-payment],[data-clear-filter],#mobile-menu");
  if (!target) return;
  if (target instanceof HTMLAnchorElement && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || adminRoute)) return;
  const data = target.dataset;
  if (data.shop || data.category) {
    event.preventDefault();
    shop(data.shop || "all", data.category || "");
  } else if (data.clearFilter && Object.hasOwn(emptyFilters, data.clearFilter)) {
    state[data.clearFilter] = "";
    state.page = 1;
    void renderCatalog();
  } else if (data.variant) showVariant(data.variant, content.querySelector('select[name="size"]')?.value, target.classList.contains("swatch-button") ? ".swatch-button" : ".tabs button");
  else if (data.checkPayment) {
    target.disabled = true;
    checkOrderPayment(data.checkPayment).catch(error => showToast(error.message)).finally(() => { target.disabled = false; });
  } else if (data.product) void productPanel(data.product);
  else if (data.save) toggleSaved(data.save, target);
  else if (data.bag !== undefined) changeBag(Number(data.bag), data.change);
  else if (data.page) {
    if (adminRoute) {
      admin.page = Number(data.page);
      void renderAdmin();
    } else {
      state.page = Number(data.page);
      void renderCatalog();
      $("#shop").scrollIntoView({ block: "start" });
    }
  } else if (data.adminTab) {
    Object.assign(admin, { tab: data.adminTab, page: 1 });
    history.replaceState(null, "", `#${data.adminTab.toLowerCase()}`);
    void renderAdmin();
  } else if (data.edit) editProduct(cache.get(data.edit));
  else if (target.id === "mobile-menu") {
    const opened = $("#primary-nav").classList.toggle("open");
    target.setAttribute("aria-expanded", opened);
  } else if (actions[data.action]) {
    Promise.resolve(actions[data.action]()).catch(error => showToast(error.message));
  }
});

document.addEventListener("submit", async event => {
  const form = event.target;
  const type = form.dataset.form;
  if (!type) return;
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  const submit = event.submitter || form.querySelector("button[type=submit]");
  const submitText = submit?.textContent;
  const notice = form.querySelector(".notice");
  if (notice) notice.textContent = "";
  if (submit) submit.disabled = true;
  if (submit && type === "checkout") submit.textContent = "Placing order…";
  try {
    if (type === "search") return shop("all", "", input.q.trim());
    if (type === "catalog-search") {
      Object.assign(state, { q: input.q.trim(), page: 1 });
      return await renderCatalog();
    }
    if (type === "filters") {
      Object.keys(emptyFilters).forEach(key => { state[key] = input[key] || ""; });
      state.page = 1;
      $("#filter-panel").open = false;
      return await renderCatalog();
    }
    if (type === "add") {
      const product = cache.get(form.dataset.id);
      if (!product || !sizeOptions(product.category).includes(input.size)) throw new Error("Select a size.");
      const current = bag.filter(line => line.id === product.id).reduce((sum, line) => sum + line.quantity, 0);
      if (current >= Math.min(product.stock, 10)) throw new Error("The selected quantity is unavailable.");
      const item = bag.find(line => line.id === product.id && line.size === input.size);
      if (item) item.quantity++;
      else bag.push({ id: product.id, name: product.name, image: product.image, imagePath: product.imagePath, color: product.color, hex: product.hex, price: product.price, size: input.size, quantity: 1, sample: Boolean(product.sample) });
      checkoutKey = null;
      refreshBag();
      if (submit?.value === "checkout") await checkoutPanel(product.sample ? "sample" : "shop");
      else {
        bagPanel();
        showToast("Added to your shopping bag.");
      }
    } else if (["login", "register", "setup"].includes(type)) {
      const { user } = await api(type === "setup" ? "/admin/setup" : `/${type}`, "POST", input);
      state.user = user;
      if (adminRoute) {
        if (setupRoute) history.replaceState(null, "", "/admin");
        dialog.close();
        await renderAdmin();
      } else if (state.pendingCheckout) {
        const kind = state.pendingCheckout;
        state.pendingCheckout = false;
        await checkoutPanel(kind);
      } else if (paymentRoute) await paymentReturn();
      else await account();
    } else if (type === "checkout") {
      const kind = state.checkoutKind;
      const lines = bagItems(kind);
      if (!lines.length) return bagPanel();
      checkoutKey ||= globalThis.crypto?.randomUUID?.() || String(Date.now()) + String(Math.random()).slice(2);
      const { order } = await api("/orders", "POST", {
        requestKey: checkoutKey, address: input, paymentMethod: input.paymentMethod, sampleOrder: kind === "sample",
        items: lines.map(({ id, quantity, size, price }) => ({ id, quantity, size, price })),
      });
      checkoutKey = null;
      if (order.payment_status !== "failed") {
        bag.splice(0, bag.length, ...bag.filter(item => bagKind(item) !== kind));
        refreshBag();
      }
      if (order.payment_status === "pending" && order.payment_url) {
        location.assign(order.payment_url);
        return;
      }
      showOrderResult(order);
      void renderCatalog();
    } else if (type === "admin-search") {
      Object.assign(admin, { page: 1, q: input.q.trim() });
      await renderAdmin();
    } else if (type === "save-product") {
      const id = form.dataset.id;
      for (const name of ["price", "stock", "image"]) input[name] = Number(input[name]);
      input.oldPrice = input.oldPrice ? Number(input.oldPrice) : null;
      input.expectedStock = Number(form.dataset.stock);
      for (const name of ["active", "winter", "featured", "sample"]) input[name] = input[name] === "on";
      if (input.photo?.size) {
        if (input.photo.size > 2 * 1024 * 1024) throw new Error("Choose a product photo smaller than 2 MB.");
        const response = await fetch("/api/admin/media", { method: "POST", credentials: "same-origin",
          headers: { "Content-Type": input.photo.type }, body: input.photo });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Product photo upload failed.");
        input.imagePath = result.path;
      }
      delete input.photo;
      await api(`/admin/products${id ? `/${encodeURIComponent(id)}` : ""}`, id ? "PUT" : "POST", input);
      dialog.close();
      await renderAdmin();
      showToast("Product saved.");
    } else if (type === "status") {
      await api(`/admin/orders/${encodeURIComponent(form.dataset.id)}`, "PATCH", input);
      await renderAdmin();
      showToast("Order updated.");
    } else if (type === "merchant") {
      await api("/admin/payments", "POST", input);
      await renderAdmin();
      showToast("SSLCOMMERZ connected.");
    }
  } catch (error) {
    if (notice) notice.textContent = error.message;
    else showToast(error.message);
  } finally {
    if (submit) {
      submit.disabled = false;
      if (type === "checkout") submit.textContent = submitText;
    }
  }
});

dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener("close", () => { state.pendingCheckout = false; });
content.addEventListener("change", event => {
  if (event.target.name !== "paymentMethod") return;
  const form = event.target.form;
  const online = event.target.value !== "cod";
  form.elements.postal.required = online;
  form.querySelector("[data-payment-help]").textContent = online ? "You’ll continue to SSLCOMMERZ to pay." : "Pay when your order is delivered.";
  form.querySelector('button[type="submit"]').textContent = online ? "Continue to payment" : "Place order";
});
$("#category-filter").innerHTML = '<option value="">All categories</option>' + categories.map(({ name }) => `<option>${name}</option>`).join("");
$("#color-filter").innerHTML = '<option value="">Any color</option>' + colors.map(([name]) => `<option>${name}</option>`).join("");
const sizes = [...new Set(categories.flatMap(category => sizeOptions(category.name)))];
$("#size-filter").innerHTML = '<option value="">Any size</option>' + sizes.map(size => `<option>${size}</option>`).join("");
$("#price-filter").innerHTML = '<option value="">Any price</option>' + priceBands.map(({ id, label }) => `<option value="${id}">${label}</option>`).join("");
$("#filters-form").elements.buyable.value = "1";
$("#category-rail").innerHTML = categories.map(({ name, image: photo }) => `<a href="#${name.toLowerCase()}" class="category-card" data-category="${name}">
  <img src="${image(photo)}" alt="" width="384" height="384" loading="lazy"><span>${name}</span></a>`).join("");
renderRecent();
$("#sort-filter").addEventListener("change", event => {
  Object.assign(state, { sort: event.target.value, page: 1 });
  void renderCatalog();
});
refreshBag();

if (adminRoute) {
  $("#storefront").hidden = true;
  $("#admin").hidden = false;
  $("#admin").textContent = "Loading store admin…";
}
api("/account").then(data => { state.user = data.user; }).catch(error => {
  if (!adminRoute) showToast(error.message);
}).finally(() => {
  if (adminRoute) void renderAdmin();
  else if (paymentRoute) void paymentReturn();
});

if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const watch = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("in-view");
      watch.unobserve(entry.target);
    }
  }, { threshold: .14 });
  document.querySelectorAll(".category-card,.edits > a,.benefits > div,.section-heading,.footer-inner > div").forEach(node => {
    node.classList.add("motion");
    watch.observe(node);
  });
}

if (!adminRoute) {
  const rawHash = location.hash.slice(1).toLowerCase();
  const category = categories.find(item => item.name.toLowerCase() === rawHash)?.name;
  const department = departments.find(item => item.toLowerCase() === rawHash);
  if (category || department || ["winter", "shop", "sale"].includes(rawHash)) shop(department || (rawHash === "winter" || rawHash === "sale" ? rawHash : "all"), category || "");
  else void renderCatalog();
}
