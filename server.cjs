const http = require("http");
const fs = require("fs");
const path = require("path");

require("./scripts/check-env.cjs").assertConfig("server");

const ROOT = process.env.STATIC_ROOT || path.join(__dirname, "dist");
const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self' https: http: data: blob:; worker-src 'self' blob:; child-src blob:; object-src 'none'; base-uri 'self'; form-action 'self' https: http:; frame-ancestors 'self'; manifest-src 'self'",
};

const licenseRate = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  if (licenseRate.size > 10000) {
    for (const [key, value] of licenseRate) {
      if (now - value.start > 60000) licenseRate.delete(key);
    }
  }
  const current = licenseRate.get(ip) || { count: 0, start: now };
  if (now - current.start > 60000) {
    current.count = 0;
    current.start = now;
  }
  current.count++;
  licenseRate.set(ip, current);
  return current.count > 30;
}

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(data),
  });
  res.end(data);
}

function splitEnvList(value) {
  return (value || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

function isAllowedProduct(data) {
  const allowed = [
    ...splitEnvList(process.env.CREEM_PRODUCT_IDS),
    ...splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS),
  ];
  if (!allowed.length) return true;
  return allowed.includes(String(data?.product_id));
}

function resolvePlan(data) {
  const tokenProductIds = splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS);
  if (tokenProductIds.length && tokenProductIds.includes(String(data?.product_id))) {
    return "tokens";
  }
  return "pro";
}

function extractInstance(data) {
  const instance = Array.isArray(data?.instance) ? data.instance[0] : data?.instance;
  return instance?.id || "";
}

function providerError(data, fallback) {
  return data?.error?.message || data?.message || data?.error || fallback;
}

async function handleLicense(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { valid: false, error: "Method not allowed" });
    return;
  }
  if (isRateLimited(req.socket.remoteAddress || "unknown")) {
    sendJson(res, 429, { valid: false, error: "Too many license requests. Try again later." });
    return;
  }
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey) {
    sendJson(res, 503, { valid: false, error: "License service is not configured" });
    return;
  }
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 65536) {
      sendJson(res, 413, { valid: false, error: "Request body is too large" });
      return;
    }
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    sendJson(res, 400, { valid: false, error: "Invalid request body" });
    return;
  }
  let { action, key, instance, instanceId } = body || {};
  if (!["activate", "validate", "deactivate"].includes(action)) {
    sendJson(res, 400, { valid: false, error: "Unsupported action" });
    return;
  }
  if (typeof key !== "string" || !key.trim()) {
    sendJson(res, 400, { valid: false, error: "License key is required" });
    return;
  }
  const payload = { key: key.trim() };
  if (action === "activate") {
    payload.instance_name = typeof instance === "string" && instance.trim()
      ? instance.trim()
      : "format-toolkit-web";
  }
  if (action === "validate") {
    if (typeof instanceId === "string" && instanceId) {
      payload.instance_id = instanceId;
    } else {
      // Without a stored instance, establish one so the key keeps working.
      action = "activate";
      payload.instance_name = typeof instance === "string" && instance.trim()
        ? instance.trim()
        : "format-toolkit-web";
    }
  }
  if (action === "deactivate") {
    if (typeof instanceId !== "string" || !instanceId) {
      sendJson(res, 400, { valid: false, error: "Instance ID is required" });
      return;
    }
    payload.instance_id = instanceId;
  }

  let data;
  try {
    const apiBase = process.env.CREEM_API_BASE || "https://api.creem.io/v1";
    const lsRes = await fetch(`${apiBase}/licenses/${action}`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    data = await lsRes.json().catch(() => ({}));
    if (!lsRes.ok) {
      sendJson(res, lsRes.status >= 500 ? 502 : 400, {
        valid: false,
        error: providerError(data, "License provider error"),
      });
      return;
    }
  } catch {
    sendJson(res, 502, { valid: false, error: "License provider is unreachable" });
    return;
  }

  if (action !== "deactivate" && !isAllowedProduct(data)) {
    sendJson(res, 403, { valid: false, error: "License does not belong to this product" });
    return;
  }
  sendJson(res, 200, {
    activated: action === "activate" && data.status === "active",
    deactivated: action === "deactivate",
    valid: action !== "deactivate" && data.status === "active",
    instanceId: extractInstance(data) || instanceId || "",
    plan: action === "deactivate" ? "pro" : resolvePlan(data),
    error: providerError(data, ""),
  });
}

function cacheHeaders(filePath) {
  if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.json")) {
    return "no-cache";
  }
  if (filePath.includes(path.sep + "assets" + path.sep)) {
    return "public, max-age=31536000, immutable";
  }
  return "no-cache";
}

function resolveStaticPath(url) {
  const root = path.resolve(ROOT);
  let decoded;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    return null;
  }
  const target = path.resolve(root, "." + decoded);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

const server = http.createServer((req, res) => {
  const pathname = req.url.split("?")[0];
  if (pathname === "/api/license") {
    handleLicense(req, res).catch((err) => {
      sendJson(res, 500, { valid: false, error: err.message || "License server error" });
    });
    return;
  }
  let url = pathname;
  if (url === "/") url = "/index.html";
  const filePath = resolveStaticPath(url);
  if (!filePath) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end("Forbidden");
    return;
  }
  try {
    const data = fs.readFileSync(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": cacheHeaders(filePath),
    });
    res.end(data);
  } catch {
    // SPA fallback
    try {
      const data = fs.readFileSync(path.join(ROOT, "index.html"));
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/html", "Cache-Control": "no-cache" });
      res.end(data);
    } catch {
      res.writeHead(404, SECURITY_HEADERS);
      res.end("Not Found");
    }
  }
});

const PORT = Number(process.env.PORT || 5173);
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
