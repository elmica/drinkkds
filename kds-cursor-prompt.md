# KDS (Kiosk Display System) — Cursor Project Prompt

I want to build a **Kiosk Display System (KDS)** for a restaurant bar, designed to run on a **Raspberry Pi with a 480x320 touchscreen** in Chromium kiosk mode. There will also be a **settings page** accessible from other computers on the network.

---

## Data Source

**Firebase Realtime Database.** Firebase config will be in a `firebase.js` file in the project directory. Orders live at:
```
/chatham_sandwich/orders/{order_number}
```

Each order has:
- `make_by` — timestamp (ms). **Only show orders where `make_by` is within the next 25 minutes from now**
- `order_type` — e.g. `"To Go"`, `"Delivery"`
- `order_items` — map of items, keyed by fingerprint e.g. `142241_FreshSqueezedLemonade`

Each order item has:
- `name` — display name e.g. `"Fresh-Squeezed Lemonade"`
- `key` — cleaned string used in DB URL e.g. `"FreshSqueezedLemo"`
- `quantity` — number of units
- `item_type` — category string e.g. `"Snack Drinks"`, `"Cold"`
- `printed` — boolean, whether it's been handled
- `working` — boolean
- `station` — e.g. `"Sandwich1"`
- `order_type` inherited from parent order

---

## Kiosk Page (480x320)

Show **4 large buttons**, one per category. Each button shows a checkmark when all relevant items across all pending orders are done.

---

### Button 1 — Beverages

Items matched by **name** against a configurable list (stored in settings). Default list:
- Fresh-Squeezed Lemonade
- Home-Brewed Unsweetened Iced Tea
- Half & Half (Arnold Palmer)
- Iced Coffee
- Coffee/Tea/Hot Chocolate

**On tap:**
1. Gather all unprinted units across all matching orders (respecting `quantity` — e.g. quantity 3 = 3 labels)
2. Print **one ZPL label per unit** in a batch to the Zebra printer, each label includes the drink name and order number
3. Mark all printed items as `printed: true` in Firebase
4. Button shows ✓

---

### Button 2 — Soups

Items matched by **name** against a separate configurable list (stored in settings). Default list:
- Chicken Pasta Soup
- Vegetable Lentil

**On tap:** Same behavior as Beverages — batch print all unprinted soup units across all orders, one ZPL label per unit, then mark all as `printed: true` in Firebase.

---

### Button 3 — Snacks Takeout

Items where `item_type === "Snack Drinks"` and parent order `order_type` is `"To Go"`.

**On tap:** Shows a grouped list of all pending snack drinks for takeout orders. A **"Print All"** button sends a single ESC/POS receipt to the Epson printer listing all items. Marks all as `printed: true` in Firebase after printing.

---

### Button 4 — Snacks Delivery

Same as Snacks Takeout but `order_type === "Delivery"`.

---

## Printing

Uses a local print server API. Base URL is configurable in settings.

### ZPL — Zebra label printer (Beverages & Soups)
```
POST {serverUrl}/api/print/zpl
Content-Type: application/json

{
  "printerName": "{stickerPrinter}",
  "zpl": "..."
}
```
ZPL template will be provided. Use placeholders for `itemName` and `orderNumber`.

### ESC/POS — Epson receipt printer (Snacks)
```
POST {serverUrl}/api/print/escpos
Content-Type: application/json

{
  "printerName": "{escposPrinter}",
  "template": "...",
  "data": { ... }
}
```
ESC/POS template will be provided. Use placeholders for the items list.

The API also exposes `GET /api/printers` which returns available printer names — use this in settings to populate the printer dropdowns.

---

## Settings Page (accessible from any device on the network)

Reachable at `/settings.html`. No password required.

- **Print server URL** — text input, e.g. `http://192.168.1.10:3001`
- **ESC/POS printer** — dropdown populated from `GET /api/printers`
- **Sticker/Zebra printer** — dropdown populated from `GET /api/printers`
- **Beverages list** — editable list of item names (add/remove)
- **Soups list** — editable list of item names (add/remove)

Settings are persisted in **localStorage** so they survive page refreshes.

---

## Tech Stack

- Vanilla HTML + CSS + JavaScript (no framework)
- Firebase JS SDK (Realtime Database) with realtime listeners
- `fetch()` for print API calls
- Two pages: `index.html` (kiosk) and `settings.html`
- Firebase config in `firebase.js`

---

## File Structure

```
/
├── index.html         # Kiosk UI (480x320)
├── settings.html      # Settings page
├── firebase.js        # Firebase config (not committed)
├── app.js             # Main kiosk logic
├── settings.js        # Settings page logic
├── styles.css         # Shared styles
└── README.md
```

---

## To Start

1. Scaffold the file structure
2. Set up the Firebase realtime listener filtering orders by `make_by` within the next 25 minutes, refreshing the window as time passes
3. Build the 4-button kiosk layout optimized for 480x320 touch — large tap targets, no hover states, high contrast
4. Build the settings page with printer dropdowns that fetch available printers from `GET /api/printers`
