/**
 * KDS Kiosk — Main logic
 * Firebase listener, button handlers, print calls
 */

// Firebase will be initialized when firebase.js exists
let db = null;
let ordersRef = null;

const ORDERS_PATH = "chatham_sandwich/orders";
const MAKE_BY_WINDOW_MS = 25 * 60 * 1000;
const FILTER_INTERVAL_MS = 30 * 1000;

const DEFAULT_BEVERAGES = [
  "Fresh-Squeezed Lemonade",
  "Home-Brewed Unsweetened Iced Tea",
  "Half & Half (Arnold Palmer)",
  "Iced Coffee",
  "Coffee/Tea/Hot Chocolate",
];

const DEFAULT_SOUPS = [
  "Chicken Pasta Soup",
  "Vegetable Lentil",
];

const LOGIN_EMAIL = "mb.codingtest@gmail.com";

function getSettings() {
  const testMode = localStorage.getItem("kds_test_mode") === "true";
  const defaultZpl = `^XA
^FO50,30^ADN,36,20^FD{itemName}^FS
^FO50,80^ADN,28,15^FDOrder #{orderNumber}^FS
^XZ`;
  const defaultEscpos = "^^^** {title} **\n---\n{items}\n===";
  return {
    serverUrl: localStorage.getItem("kds_server_url") || "",
    escposPrinter: localStorage.getItem("kds_escpos_printer") || "",
    stickerPrinter: localStorage.getItem("kds_sticker_printer") || "",
    beverages: parseList(localStorage.getItem("kds_beverages")) || DEFAULT_BEVERAGES,
    soups: parseList(localStorage.getItem("kds_soups")) || DEFAULT_SOUPS,
    testMode,
    zplTemplate: localStorage.getItem("kds_zpl_template") || defaultZpl,
    escposTemplate: localStorage.getItem("kds_escpos_template") || defaultEscpos,
  };
}

function applyTemplate(template, data) {
  let out = template;
  for (const [key, value] of Object.entries(data)) {
    const val = value == null ? "" : String(value);
    out = out.replace(new RegExp("\\{\\{" + key + "\\}\\}", "g"), val);
    out = out.replace(new RegExp("\\{" + key + "\\}", "g"), val);
  }
  return out;
}

function parseList(str) {
  if (!str || !str.trim()) return null;
  return str
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function showToast(message, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.hidden = false;
  setTimeout(() => {
    el.hidden = true;
  }, 3000);
}

function isOrderInWindow(order) {
  const makeBy = order?.make_by;
  if (!makeBy || typeof makeBy !== "number") return false;
  const now = Date.now();
  return makeBy >= now && makeBy <= now + MAKE_BY_WINDOW_MS;
}

function getFilteredOrders(ordersSnapshot) {
  const orders = {};
  const data = ordersSnapshot.val();
  if (!data) {
    console.log("[KDS] Firebase: no data at", ORDERS_PATH);
    return orders;
  }
  const now = Date.now();
  const maxMakeBy = now + MAKE_BY_WINDOW_MS;
  for (const [orderId, order] of Object.entries(data)) {
    if (!order || typeof order !== "object") continue;
    const makeBy = order.make_by ?? order.makeBy ?? order.make_by_time;
    if (makeBy == null) continue;
    const makeByMs = typeof makeBy === "number" ? (makeBy < 1e12 ? makeBy * 1000 : makeBy) : Number(makeBy);
    if (!Number.isFinite(makeByMs)) continue;
    if (makeByMs <= maxMakeBy) {
      orders[orderId] = order;
    }
  }
  console.log("[KDS] Firebase: raw orders", Object.keys(data).length, "filtered", Object.keys(orders).length);
  return orders;
}

function getItemName(item) {
  return (item?.name ?? item?.itemName ?? item?.displayName ?? item?.title ?? "").toString().trim();
}

function getOrderType(order) {
  const raw = (order?.order_type ?? order?.orderType ?? order?.type ?? "").toString().trim();
  return raw.toLowerCase();
}

function getOrderItems(order) {
  return order?.order_items ?? order?.orderItems ?? order?.items ?? {};
}

function getItemType(item) {
  return (item?.item_type ?? item?.itemType ?? item?.category ?? "").toString().trim();
}

function collectItems(orders, filterFn) {
  const items = [];
  for (const [orderId, order] of Object.entries(orders)) {
    const orderType = getOrderType(order);
    const orderItems = getOrderItems(order);
    if (!orderItems || typeof orderItems !== "object") continue;
    for (const [fingerprint, item] of Object.entries(orderItems)) {
      if (!item || typeof item !== "object") continue;
      if (!filterFn(item, orderType)) continue;
      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const name = getItemName(item);
      const rawMods = item?.display_modifiers ?? item?.displayModifiers ?? item?.modifiers ?? [];
      const display_modifiers = Array.isArray(rawMods)
        ? rawMods.map((m) => (typeof m === "string" ? m : m?.name ?? "")).filter(Boolean)
        : [];
      for (let i = 0; i < qty; i++) {
        items.push({
          orderId,
          fingerprint,
          name,
          orderNumber: orderId,
          printed: item.printed === true,
          display_modifiers,
        });
      }
    }
  }
  return items;
}

function getBeverageItems(orders, beverageNames) {
  const set = new Set(beverageNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  return collectItems(orders, (item) => {
    const name = getItemName(item).toLowerCase();
    return name && (set.has(name) || [...set].some((s) => name.includes(s) || s.includes(name)));
  });
}

function getSoupItems(orders, soupNames) {
  const set = new Set(soupNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  return collectItems(orders, (item) => {
    const name = getItemName(item).toLowerCase();
    return name && (set.has(name) || [...set].some((s) => name.includes(s) || s.includes(name)));
  });
}

function getSnacksTakeoutItems(orders) {
  const itemType = (i) => getItemType(i).toLowerCase();
  const isTakeout = (ot) => /to\s*go|take\s*out|takeout|togo|pickup/.test(ot);
  return collectItems(orders, (item, orderType) =>
    itemType(item).includes("snack") && isTakeout(orderType)
  );
}

function getSnacksDeliveryItems(orders) {
  const itemType = (i) => getItemType(i).toLowerCase();
  const isDelivery = (ot) => /delivery|deliver/.test(ot);
  return collectItems(orders, (item, orderType) =>
    itemType(item).includes("snack") && isDelivery(orderType)
  );
}

function allPrinted(items) {
  if (items.length === 0) return true;
  return items.every((i) => i.printed);
}

function logItemsReadyToPrint(beverages, soups, snacksTakeout, snacksDelivery) {
  const format = (items) => {
    const unprinted = items.filter((i) => !i.printed);
    if (unprinted.length === 0) return "—";
    const counts = {};
    for (const i of unprinted) {
      const key = i.orderId + "\0" + i.name;
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([key, qty]) => {
        const [oid, name] = key.split("\0");
        return `${qty}x ${name} (Order #${oid})`;
      })
      .join(", ");
  };
  const b = format(beverages);
  const s = format(soups);
  const st = format(snacksTakeout);
  const sd = format(snacksDelivery);
  if (b !== "—" || s !== "—" || st !== "—" || sd !== "—") {
    console.log("[KDS] Items ready to print:", {
      Beverages: b,
      Soups: s,
      "Snacks Takeout": st,
      "Snacks Delivery": sd,
    });
  }
}

const BUTTON_LABELS = {
  "btn-beverages": "Beverages",
  "btn-soups": "Soups",
  "btn-snacks-takeout": "Snacks Takeout",
  "btn-snacks-delivery": "Snacks Delivery",
};

function updateButtonStates(orders) {
  const s = getSettings();
  const beverages = getBeverageItems(orders, s.beverages);
  const soups = getSoupItems(orders, s.soups);
  const snacksTakeout = getSnacksTakeoutItems(orders);
  const snacksDelivery = getSnacksDeliveryItems(orders);

  logItemsReadyToPrint(beverages, soups, snacksTakeout, snacksDelivery);

  const count = (items) => items.filter((i) => !i.printed).length;
  setButtonState("btn-beverages", allPrinted(beverages), count(beverages));
  setButtonState("btn-soups", allPrinted(soups), count(soups));
  setButtonState("btn-snacks-takeout", allPrinted(snacksTakeout), count(snacksTakeout));
  setButtonState("btn-snacks-delivery", allPrinted(snacksDelivery), count(snacksDelivery));
}

function setButtonState(id, done, count) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.classList.toggle("done", done);
  const labelEl = btn.querySelector(".btn-label");
  if (labelEl) {
    const base = BUTTON_LABELS[id] || id;
    labelEl.textContent = count > 0 ? `${base} (${count})` : base;
  }
}

const PREVIEW_DURATION_MS = 4000;

function showImagePreview(imageSrc) {
  let overlay = document.getElementById("print-preview-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "print-preview-overlay";
    overlay.className = "print-preview-overlay";
    overlay.innerHTML = '<img class="print-preview-img" alt="Print preview">';
    overlay.hidden = true;
    document.body.appendChild(overlay);
  }
  const img = overlay.querySelector("img");
  img.src = imageSrc;
  overlay.hidden = false;
  setTimeout(() => {
    overlay.hidden = true;
    img.src = "";
  }, PREVIEW_DURATION_MS);
}

async function tryShowPrintPreview(res) {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await res.json();
    const imageSrc =
      data.image ?? data.imageData ?? data.preview ?? data.data ?? data.url;
    if (imageSrc) {
      const src =
        typeof imageSrc === "string" && !imageSrc.startsWith("data:")
          ? "data:image/png;base64," + imageSrc
          : imageSrc;
      showImagePreview(src);
    }
  } else if (contentType.startsWith("image/")) {
    const blob = await res.blob();
    const src = URL.createObjectURL(blob);
    showImagePreview(src);
    setTimeout(() => URL.revokeObjectURL(src), PREVIEW_DURATION_MS);
  }
}

async function printZplLabels(items) {
  const s = getSettings();
  if (!s.serverUrl) {
    showToast("Configure print server in Settings", true);
    return false;
  }
  const base = s.serverUrl.replace(/\/$/, "");
  const url = s.testMode ? base + "/api/print-dummy/zpl" : base + "/api/print/zpl";
  let lastRes = null;
  const template = s.zplTemplate;
  for (const item of items) {
    const zpl = applyTemplate(template, {
      itemName: item.name,
      orderNumber: item.orderNumber,
    });
    const body = s.testMode ? { zpl } : { printerName: s.stickerPrinter, zpl };
    if (!s.testMode && !s.stickerPrinter) {
      showToast("Configure sticker printer in Settings", true);
      return false;
    }
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      showToast("Print failed: " + (await res.text()), true);
      return false;
    }
    lastRes = res;
  }
  if (s.testMode && lastRes) {
    await tryShowPrintPreview(lastRes.clone());
  }
  return true;
}

async function printEscpos(items, station) {
  const s = getSettings();
  if (!s.serverUrl) {
    showToast("Configure print server in Settings", true);
    return false;
  }
  if (!s.testMode && !s.escposPrinter) {
    showToast("Configure ESC/POS printer in Settings", true);
    return false;
  }
  const data = {
    station,
    items: items.map((i) => ({
      name: i.name,
      display_modifiers: i.display_modifiers ?? [],
    })),
  };
  const base = s.serverUrl.replace(/\/$/, "");
  const url = s.testMode ? base + "/api/print-dummy/escpos" : base + "/api/print/escpos";
  const body = {
    template: s.escposTemplate,
    data,
  };
  if (!s.testMode) body.printerName = s.escposPrinter;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    showToast("Print failed: " + (await res.text()), true);
    return false;
  }
  if (s.testMode) {
    await tryShowPrintPreview(res.clone());
  }
  return true;
}

async function markItemsPrinted(updates) {
  if (!db) return;
  const ref = db.ref(ORDERS_PATH);
  try {
    await ref.update(updates);
  } catch (e) {
    showToast("Failed to update Firebase: " + e.message, true);
  }
}

function buildPrintedUpdates(items) {
  const updates = {};
  for (const item of items) {
    updates[`${item.orderId}/order_items/${item.fingerprint}/printed`] = true;
  }
  return updates;
}

function applyPrintedLocally(orders, items) {
  for (const item of items) {
    const order = orders[item.orderId];
    const orderItems = order?.order_items ?? order?.orderItems ?? order?.items;
    if (orderItems?.[item.fingerprint]) {
      orderItems[item.fingerprint].printed = true;
    }
  }
}

async function handleBeverages() {
  if (typeof firebase === "undefined" || !firebase.database) {
    showToast("Firebase not loaded. Add firebase.js", true);
    return;
  }
  const orders = window.__kdsOrders || {};
  const s = getSettings();
  const items = getBeverageItems(orders, s.beverages).filter((i) => !i.printed);
  if (items.length === 0) {
    showToast("No beverages to print");
    return;
  }
  const ok = await printZplLabels(items);
  if (ok) {
    const updates = buildPrintedUpdates(items);
    await markItemsPrinted(updates);
    applyPrintedLocally(orders, items);
    updateButtonStates(orders);
    showToast("Printed " + items.length + " label(s)");
  }
}

async function handleSoups() {
  if (typeof firebase === "undefined" || !firebase.database) {
    showToast("Firebase not loaded. Add firebase.js", true);
    return;
  }
  const orders = window.__kdsOrders || {};
  const s = getSettings();
  const items = getSoupItems(orders, s.soups).filter((i) => !i.printed);
  if (items.length === 0) {
    showToast("No soups to print");
    return;
  }
  const ok = await printZplLabels(items);
  if (ok) {
    const updates = buildPrintedUpdates(items);
    await markItemsPrinted(updates);
    applyPrintedLocally(orders, items);
    updateButtonStates(orders);
    showToast("Printed " + items.length + " label(s)");
  }
}

async function handleSnacksTakeout() {
  if (typeof firebase === "undefined" || !firebase.database) {
    showToast("Firebase not loaded. Add firebase.js", true);
    return;
  }
  const orders = window.__kdsOrders || {};
  const items = getSnacksTakeoutItems(orders).filter((i) => !i.printed);
  if (items.length === 0) {
    showToast("No snacks takeout to print");
    return;
  }
  const ok = await printEscpos(items, "Take Out");
  if (ok) {
    const updates = buildPrintedUpdates(items);
    await markItemsPrinted(updates);
    applyPrintedLocally(orders, items);
    updateButtonStates(orders);
    showToast("Printed " + items.length + " item(s)");
  }
}

async function handleSnacksDelivery() {
  if (typeof firebase === "undefined" || !firebase.database) {
    showToast("Firebase not loaded. Add firebase.js", true);
    return;
  }
  const orders = window.__kdsOrders || {};
  const items = getSnacksDeliveryItems(orders).filter((i) => !i.printed);
  if (items.length === 0) {
    showToast("No snacks delivery to print");
    return;
  }
  const ok = await printEscpos(items, "Delivery");
  if (ok) {
    const updates = buildPrintedUpdates(items);
    await markItemsPrinted(updates);
    applyPrintedLocally(orders, items);
    updateButtonStates(orders);
    showToast("Printed " + items.length + " item(s)");
  }
}

function setupDatabase() {
  if (!db) return;
  if (ordersRef) return;
  ordersRef = db.ref(ORDERS_PATH);
  console.log("[KDS] Firebase listening at", ORDERS_PATH);
  ordersRef.on(
    "value",
    (snapshot) => {
      const orders = getFilteredOrders(snapshot);
      window.__kdsOrders = orders;
      updateButtonStates(orders);
    },
    (err) => {
      console.error("[KDS] Firebase listener error:", err);
      showToast("Firebase error: " + (err?.message || "check console"), true);
    }
  );
  setInterval(() => {
    if (ordersRef && window.__kdsOrders !== undefined) {
      updateButtonStates(window.__kdsOrders);
    }
  }, FILTER_INTERVAL_MS);
}

let loginPassword = "";

function updatePasswordDisplay() {
  const el = document.getElementById("login-password-display");
  el.textContent = loginPassword ? "•".repeat(loginPassword.length) : "••••••";
}

async function doLogin() {
  const errEl = document.getElementById("login-error");
  errEl.hidden = true;
  if (!loginPassword) {
    errEl.textContent = "Enter password";
    errEl.hidden = false;
    return;
  }
  try {
    await firebase.auth().signInWithEmailAndPassword(LOGIN_EMAIL, loginPassword);
    loginPassword = "";
    updatePasswordDisplay();
  } catch (e) {
    errEl.textContent = e?.message || "Login failed";
    errEl.hidden = false;
  }
}

function initAuth() {
  if (typeof firebase === "undefined" || !firebase.database) {
    document.getElementById("login-screen").hidden = false;
    return;
  }
  const config = window.firebaseConfig;
  if (!config || !config.apiKey || config.apiKey === "YOUR_API_KEY") {
    document.getElementById("login-screen").hidden = false;
    return;
  }
  if (!firebase.apps.length) {
    firebase.initializeApp(config);
  }
  const auth = firebase.auth();
  auth.onAuthStateChanged((user) => {
    const loginScreen = document.getElementById("login-screen");
    const kioskScreen = document.getElementById("kiosk-screen");
    if (user) {
      loginScreen.hidden = true;
      kioskScreen.hidden = false;
      db = firebase.database();
      setupDatabase();
    } else {
      loginScreen.hidden = false;
      kioskScreen.hidden = true;
    }
  });
  document.querySelectorAll(".keypad-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.key;
      if (key === "back") {
        loginPassword = loginPassword.slice(0, -1);
      } else if (key === "enter") {
        doLogin();
        return;
      } else {
        loginPassword += key;
      }
      updatePasswordDisplay();
    });
  });
  document.getElementById("sign-out-link").addEventListener("click", (e) => {
    e.preventDefault();
    auth.signOut();
  });
}

function addTouchFeedback(el) {
  if (!el) return;
  const opts = { passive: true };
  el.addEventListener("touchstart", () => el.classList.add("touch-pressed"), opts);
  el.addEventListener("touchend", () => el.classList.remove("touch-pressed"), opts);
  el.addEventListener("touchcancel", () => el.classList.remove("touch-pressed"), opts);
}

function init() {
  const btnBeverages = document.getElementById("btn-beverages");
  const btnSoups = document.getElementById("btn-soups");
  const btnSnacksTakeout = document.getElementById("btn-snacks-takeout");
  const btnSnacksDelivery = document.getElementById("btn-snacks-delivery");

  btnBeverages.addEventListener("click", handleBeverages);
  btnSoups.addEventListener("click", handleSoups);
  btnSnacksTakeout.addEventListener("click", handleSnacksTakeout);
  btnSnacksDelivery.addEventListener("click", handleSnacksDelivery);

  addTouchFeedback(btnBeverages);
  addTouchFeedback(btnSoups);
  addTouchFeedback(btnSnacksTakeout);
  addTouchFeedback(btnSnacksDelivery);
  document.querySelectorAll(".keypad-btn").forEach(addTouchFeedback);

  initAuth();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
