/**
 * KDS Settings — Form, localStorage, printer fetch
 */

const DEFAULT_BEVERAGES = [
  "Fresh-Squeezed Lemonade",
  "Home-Brewed Unsweetened Iced Tea",
  "Half & Half (Arnold Palmer)",
  "Iced Coffee",
  "Coffee/Tea/Hot Chocolate",
].join("\n");

const DEFAULT_SOUPS = ["Chicken Pasta Soup", "Vegetable Lentil"].join("\n");

const DEFAULT_ZPL_TEMPLATE = `^XA
^FO50,30^ADN,36,20^FD{itemName}^FS
^FO50,80^ADN,28,15^FDOrder #{orderNumber}^FS
^XZ`;

const DEFAULT_ESCPOS_TEMPLATE = `^^^** {{station}} **
---
{{#each items}}
{{name}}
{{#each display_modifiers}}
{{this}}
{{/each}}
{{/each}}
===`;

const STORAGE_KEYS = {
  serverUrl: "kds_server_url",
  escposPrinter: "kds_escpos_printer",
  stickerPrinter: "kds_sticker_printer",
  beverages: "kds_beverages",
  soups: "kds_soups",
  testMode: "kds_test_mode",
  zplTemplate: "kds_zpl_template",
  escposTemplate: "kds_escpos_template",
};

function loadSettings() {
  document.getElementById("test-mode").checked =
    localStorage.getItem(STORAGE_KEYS.testMode) === "true";
  document.getElementById("server-url").value =
    localStorage.getItem(STORAGE_KEYS.serverUrl) || "";
  document.getElementById("escpos-printer").value =
    localStorage.getItem(STORAGE_KEYS.escposPrinter) || "";
  document.getElementById("sticker-printer").value =
    localStorage.getItem(STORAGE_KEYS.stickerPrinter) || "";
  document.getElementById("beverages-list").value =
    localStorage.getItem(STORAGE_KEYS.beverages) || DEFAULT_BEVERAGES;
  document.getElementById("soups-list").value =
    localStorage.getItem(STORAGE_KEYS.soups) || DEFAULT_SOUPS;
  document.getElementById("zpl-template").value =
    localStorage.getItem(STORAGE_KEYS.zplTemplate) || DEFAULT_ZPL_TEMPLATE;
  document.getElementById("escpos-template").value =
    localStorage.getItem(STORAGE_KEYS.escposTemplate) || DEFAULT_ESCPOS_TEMPLATE;
}

function saveSettings() {
  localStorage.setItem(
    STORAGE_KEYS.testMode,
    document.getElementById("test-mode").checked ? "true" : "false"
  );
  localStorage.setItem(
    STORAGE_KEYS.serverUrl,
    document.getElementById("server-url").value.trim()
  );
  localStorage.setItem(
    STORAGE_KEYS.escposPrinter,
    document.getElementById("escpos-printer").value
  );
  localStorage.setItem(
    STORAGE_KEYS.stickerPrinter,
    document.getElementById("sticker-printer").value
  );
  localStorage.setItem(
    STORAGE_KEYS.beverages,
    document.getElementById("beverages-list").value.trim()
  );
  localStorage.setItem(
    STORAGE_KEYS.soups,
    document.getElementById("soups-list").value.trim()
  );
  localStorage.setItem(
    STORAGE_KEYS.zplTemplate,
    document.getElementById("zpl-template").value.trim()
  );
  localStorage.setItem(
    STORAGE_KEYS.escposTemplate,
    document.getElementById("escpos-template").value.trim()
  );
}

function setStatus(message, isError = false) {
  const el = document.getElementById("settings-status");
  el.textContent = message;
  el.className = "status" + (isError ? " error" : "");
}

async function fetchPrinters() {
  const urlInput = document.getElementById("server-url");
  const serverUrl = urlInput.value.trim();
  if (!serverUrl) {
    setStatus("Enter print server URL first", true);
    return;
  }
  const base = serverUrl.replace(/\/$/, "");
  const fetchUrl = base + "/api/printers";
  console.log("[KDS] Fetching printers from", fetchUrl);
  setStatus("Loading printers…");
  try {
    const res = await fetch(fetchUrl);
    console.log("[KDS] Response:", res.status, res.statusText);
    if (!res.ok) {
      const text = await res.text();
      console.error("[KDS] Error response body:", text);
      let msg = res.status + " " + res.statusText;
      try {
        const errBody = JSON.parse(text);
        if (errBody.error) msg += " — " + errBody.error;
      } catch (_) {}
      throw new Error(msg);
    }
    const data = await res.json();
    console.log("[KDS] Parsed data:", data);
    const printers = Array.isArray(data) ? data : (Array.isArray(data.printers) ? data.printers : []);
    if (printers.length === 0) {
      throw new Error("No printers found (response: " + JSON.stringify(data).slice(0, 100) + ")");
    }
    const options = printers.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
    const escpos = document.getElementById("escpos-printer");
    const sticker = document.getElementById("sticker-printer");
    const escposVal = escpos.value;
    const stickerVal = sticker.value;
    escpos.innerHTML = '<option value="">— Select —</option>' + options;
    sticker.innerHTML = '<option value="">— Select —</option>' + options;
    if (escposVal) escpos.value = escposVal;
    if (stickerVal) sticker.value = stickerVal;
    setStatus("Loaded " + printers.length + " printer(s)");
    console.log("[KDS] Loaded printers:", printers);
  } catch (e) {
    console.error("[KDS] Fetch error:", e);
    setStatus("Could not load printers: " + e.message, true);
  }
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function init() {
  loadSettings();
  document.getElementById("settings-form").addEventListener("submit", (e) => {
    e.preventDefault();
    saveSettings();
    setStatus("Settings saved");
  });
  document.getElementById("refresh-printers").addEventListener("click", fetchPrinters);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
