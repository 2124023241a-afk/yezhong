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
  ".gz": "application/gzip",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-eval' blob: data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self' https: http: data: blob:; worker-src 'self' blob:; child-src blob:; object-src 'none'; base-uri 'self'; form-action 'self' https: http:; frame-ancestors 'self'; manifest-src 'self'",
};

// Used only by npm run ocr-audit to measure actual bytes served to the OCR
// worker. Off by default; each served /ocr/ file is logged as path + bytes.
const ocrByteLog = process.env.OCR_BYTE_LOG || "";

const licenseRate = new Map();

function isRateLimited(ip, limit = 30) {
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
  return current.count > limit;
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

function sendApiError(res, label, error) {
  console.error(`[api] ${label}:`, error);
  const isLicense = label === "license";
  sendJson(res, 500, isLicense
    ? { valid: false, error: "Internal server error" }
    : { ok: false, error: "Internal server error" });
}

let licenseCorePromise;
function getLicenseCore() {
  licenseCorePromise ||= import("./server/core/license-core.mjs");
  return licenseCorePromise;
}

async function handleLicense(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { valid: false, error: "Method not allowed" });
    return;
  }
  const core = await getLicenseCore();
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw, "utf8") > core.LICENSE_MAX_BODY_BYTES) {
      sendJson(res, 413, { valid: false, error: "Request body is too large" });
      return;
    }
  }
  const parsed = core.parseJsonBody(raw, core.LICENSE_MAX_BODY_BYTES);
  if (!parsed.ok) {
    sendJson(res, parsed.status, { valid: false, error: parsed.error });
    return;
  }
  if (isRateLimited(req.socket.remoteAddress || "unknown")) {
    sendJson(res, 429, { valid: false, error: "Too many license requests. Try again later." });
    return;
  }
  const result = await core.processLicense(parsed.body);
  sendJson(res, result.status, result.json);
}

let metadataCorePromise;
function getMetadataCore() {
  metadataCorePromise ||= import("./server/core/metadata-core.mjs");
  return metadataCorePromise;
}

let analyticsCorePromise;
function getAnalyticsCore() {
  analyticsCorePromise ||= import("./server/core/analytics-core.mjs");
  return analyticsCorePromise;
}

async function handleAnalytics(req, res) {
  if (!["POST", "GET"].includes(req.method)) {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  if (isRateLimited("analytics:" + (req.socket.remoteAddress || "unknown"), 120)) {
    sendJson(res, 429, { ok: false, error: "Too many analytics requests. Try again later." });
    return;
  }
  const core = await getAnalyticsCore();
  let body = null;
  if (req.method === "POST") {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > core.ANALYTICS_MAX_BODY_BYTES) {
        sendJson(res, 413, { ok: false, error: "Request body is too large" });
        return;
      }
    }
    const parsed = core.parseJsonBody(raw, core.ANALYTICS_MAX_BODY_BYTES);
    if (!parsed.ok) {
      sendJson(res, parsed.status, { ok: false, error: parsed.error });
      return;
    }
    body = parsed.body;
  }
  const result = await core.processAnalyticsRequest({
    method: req.method,
    body,
    headers: req.headers,
  });
  sendJson(res, result.status, result.json);
}

async function handleMetadata(req, res) {
  if (!["POST", "DELETE"].includes(req.method)) {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  if (isRateLimited("meta:" + (req.socket.remoteAddress || "unknown"), 120)) {
    sendJson(res, 429, { ok: false, error: "Too many metadata requests. Try again later." });
    return;
  }
  const core = await getMetadataCore();
  let body = null;
  if (req.method === "POST") {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > core.METADATA_MAX_BODY_BYTES) {
        sendJson(res, 413, { ok: false, error: "Request body is too large" });
        return;
      }
    }
    const parsed = core.parseJsonBody(raw, core.METADATA_MAX_BODY_BYTES);
    if (!parsed.ok) {
      sendJson(res, parsed.status, { ok: false, error: parsed.error });
      return;
    }
    body = parsed.body;
  }
  const url = new URL(req.url, "http://localhost");
  const installId = url.searchParams.get("installId") || "";
  const deleteTokenHeader = req.headers["x-metadata-delete-token"];
  const deleteToken = Array.isArray(deleteTokenHeader) ? deleteTokenHeader[0] || "" : deleteTokenHeader || "";
  const result = await core.processMetadataRequest({ method: req.method, body, installId, deleteToken });
  sendJson(res, result.status, result.json);
}

let sharedFilesCorePromise;
function getSharedFilesCore() {
  sharedFilesCorePromise ||= import("./server/core/shared-files-core.mjs");
  return sharedFilesCorePromise;
}

async function handleSharedFiles(req, res) {
  if (!["POST", "GET", "DELETE"].includes(req.method)) {
    sendJson(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  if (isRateLimited("sf:" + (req.socket.remoteAddress || "unknown"), 120)) {
    sendJson(res, 429, { ok: false, error: "Too many shared file requests. Try again later." });
    return;
  }
  const core = await getSharedFilesCore();
  let body = null;
  if (req.method === "POST") {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > core.SHARED_FILES_MAX_BODY_BYTES) {
        sendJson(res, 413, { ok: false, error: "Request body is too large" });
        return;
      }
    }
    const parsed = core.parseJsonBody(raw, core.SHARED_FILES_MAX_BODY_BYTES);
    if (!parsed.ok) {
      sendJson(res, parsed.status, { ok: false, error: parsed.error });
      return;
    }
    body = parsed.body;
  }
  const url = new URL(req.url, "http://localhost");
  const query = {
    action: url.searchParams.get("action") || "",
    id: url.searchParams.get("id") || "",
    company: url.searchParams.get("company") || "",
    department: url.searchParams.get("department") || "",
    did: url.searchParams.get("did") || "",
  };
  const result = await core.processSharedFilesRequest({
    method: req.method,
    body,
    query,
    headers: req.headers,
  });
  sendJson(res, result.status, result.json);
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
      sendApiError(res, "license", err);
    });
    return;
  }
  if (pathname === "/api/metadata") {
    handleMetadata(req, res).catch((err) => {
      sendApiError(res, "metadata", err);
    });
    return;
  }
  if (pathname === "/api/shared-files") {
    handleSharedFiles(req, res).catch((err) => {
      sendApiError(res, "shared-files", err);
    });
    return;
  }
  if (pathname === "/api/analytics") {
    handleAnalytics(req, res).catch((err) => {
      sendApiError(res, "analytics", err);
    });
    return;
  }
  if (pathname.startsWith("/api/")) {
    sendJson(res, 404, { ok: false, error: "Not found" });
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
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      const wantsHtml = (req.headers.accept || "").includes("text/html");
      const isNavigation = path.extname(pathname) === "";
      if (!wantsHtml || !isNavigation) {
        res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      sendStaticFile(path.join(ROOT, "index.html"), 200);
      return;
    }
    sendStaticFile(filePath, 200);
  });

  function sendStaticFile(target, status) {
    fs.stat(target, (statError, stat) => {
      if (statError || !stat.isFile()) {
        res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      if (ocrByteLog && pathname.startsWith("/ocr/")) {
        try {
          fs.appendFileSync(ocrByteLog, `${pathname}\t${stat.size}\n`);
        } catch {}
      }
      const ext = path.extname(target);
      res.writeHead(status, {
        ...SECURITY_HEADERS,
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Content-Length": stat.size,
        "Cache-Control": cacheHeaders(target),
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      const stream = fs.createReadStream(target);
      stream.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(500, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        }
        res.end("Internal Server Error");
      });
      stream.pipe(res);
    });
  }
});

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "127.0.0.1";
server.listen(PORT, HOST, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
