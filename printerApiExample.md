### JavaScript / fetch

```js
// ESC/POS receipt
await fetch("http://192.168.1.10:3001/api/print/escpos", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    printerName: "registerback",
    template: "^^^** {{title}} **\n---\n^{{items}}\n===",
    data: { title: "Order #42", items: "2x Coffee, 1x Croissant" },
  }),
});

// ZPL label
await fetch("http://192.168.1.10:3001/api/print/zpl", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    printerName: "zebra-label",
    zpl: "^XA^FO50,50^ADN,36,20^FDOrder #42^FS^XZ",
  }),
});