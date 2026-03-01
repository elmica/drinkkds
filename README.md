# KDS (Kiosk Display System)

A kiosk app for a restaurant bar that displays pending orders from Firebase and prints labels/receipts via a local print server. Designed for a **Raspberry Pi** in Chromium kiosk mode. Supports **480x320** (3.5") and **800x480** (7") touchscreens.

## Setup

### 1. Firebase

1. Copy `firebase.example.js` to `firebase.js`:
   ```bash
   cp firebase.example.js firebase.js
   ```
2. Edit `firebase.js` and add your Firebase Realtime Database config.
3. Enable **Email/Password** in Firebase Console → Authentication → Sign-in method.
4. Create a user in Authentication → Users (e.g. `mb.codingtest@gmail.com`) with a numeric password.

### 2. Serve the app (with print API proxy)

Use the included server to avoid CORS when calling the print API:

```bash
npm install
PRINT_SERVER_URL=http://192.168.1.10:3001 npm start
```

Replace `http://192.168.1.10:3001` with your print server URL. The proxy forwards `/api/*` to it.

**Alternative** (no proxy, requires print server to send CORS headers):

```bash
python3 -m http.server 8080
# or: npx serve -p 8080
```

Open `http://localhost:8080` (or your Pi's IP) in a browser.

### 3. Configure settings

Go to `http://localhost:8080/settings.html` and set:

- **Print server URL** — Use `http://localhost:8080` when using the proxy (same origin). Otherwise use your print server URL directly (print server must support CORS).
- **ESC/POS printer** — for snacks receipts (click "Refresh printers" after entering server URL)
- **Sticker/Zebra printer** — for beverage and soup labels
- **Beverages list** — item names to match (one per line)
- **Soups list** — item names to match (one per line)

Settings are stored in `localStorage` and persist across refreshes.

### 4. Raspberry Pi kiosk mode

To run in Chromium kiosk mode on a Pi:

```bash
chromium-browser --kiosk --noerrdialogs --disable-infobars \
  --check-for-update-interval=31536000 \
  http://YOUR_PI_IP:8080/
```

Or add to autostart for boot-to-kiosk.

**Screen sizes:** The app auto-detects viewport size and scales for 480x320 (3.5") or 800x480 (7") displays.

## Data source

- **Firebase path:** `/chatham_sandwich/orders/{order_number}`
- **Filter:** Only orders with `make_by` within the next 25 minutes are shown.
- **Order items:** Matched by `name` (beverages/soups) or `item_type === "Snack Drinks"` + `order_type` (snacks).

## Print API

The app expects a local print server with:

- `GET /api/printers` — returns array of printer names
- `POST /api/print/zpl` — `{ "printerName": "...", "zpl": "..." }`
- `POST /api/print/escpos` — `{ "printerName": "...", "template": "...", "data": { ... } }`

## File structure

```
/
├── index.html         # Kiosk UI (480x320)
├── settings.html      # Settings page
├── firebase.js        # Firebase config (create from firebase.example.js)
├── firebase.example.js
├── app.js             # Main kiosk logic
├── settings.js        # Settings page logic
├── styles.css         # Shared styles
├── server.js          # Dev server with print API proxy (avoids CORS)
├── package.json
└── README.md
```
# drinkkds
