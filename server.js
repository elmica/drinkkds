/**
 * KDS dev server with print API proxy.
 * Proxies /api/* to the print server to avoid CORS.
 *
 * Usage:
 *   PRINT_SERVER_URL=http://192.168.1.10:3001 node server.js
 *
 * Then in KDS settings, use: http://localhost:8080
 */

const express = require("express");
const path = require("path");

const PORT = process.env.PORT || 8080;
const PRINT_SERVER_URL = process.env.PRINT_SERVER_URL || "";

const app = express();

// Parse JSON for proxy (POST body)
app.use("/api", express.json({ limit: "1mb" }));

// Proxy /api/* to the print server
app.use("/api", async (req, res) => {
  if (!PRINT_SERVER_URL) {
    res.status(502).json({
      error: "PRINT_SERVER_URL not set. Run: PRINT_SERVER_URL=http://your-print-server:3001 node server.js",
    });
    return;
  }
  const url = PRINT_SERVER_URL.replace(/\/$/, "") + req.originalUrl;
  console.log("[Proxy]", req.method, req.originalUrl, "->", url);
  try {
    const opts = {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
      },
    };
    if (req.method !== "GET" && req.method !== "HEAD" && req.body) {
      opts.body = JSON.stringify(req.body);
    }
    const proxyRes = await fetch(url, opts);
    const contentType = proxyRes.headers.get("content-type") || "application/json";
    const isBinary = contentType.startsWith("image/");
    const data = isBinary ? await proxyRes.arrayBuffer() : await proxyRes.text();
    console.log("[Proxy]", req.originalUrl, "->", proxyRes.status, isBinary ? "(binary)" : "");
    res.status(proxyRes.status).contentType(contentType);
    res.send(isBinary ? Buffer.from(data) : data);
  } catch (err) {
    console.error("[Proxy] Error:", err.message);
    res.status(502).json({ error: "Print server unreachable: " + err.message });
  }
});

// Serve static files
app.use(express.static(path.join(__dirname)));

app.listen(PORT, () => {
  console.log(`KDS server at http://localhost:${PORT}`);
  if (PRINT_SERVER_URL) {
    console.log(`Print API proxy → ${PRINT_SERVER_URL}`);
  } else {
    console.log("Print API proxy disabled (set PRINT_SERVER_URL)");
  }
});
