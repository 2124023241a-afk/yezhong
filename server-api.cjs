// セルフホスト API サーバー（任意デプロイ）。業種AI から対象ボードデータを
// POST で受け取り、取引先・会計システム・BI 向けに CSV として公開する。
// データはサーバー側に保持されるため、ユーザーが自前で運用する場合のみ使う。
//
// 起動: API_TOKEN=<32文字以上のランダム値> node server-api.cjs
// 公開先を指定する場合のみ API_HOST=0.0.0.0 と
// API_ALLOWED_ORIGINS=https://example.com を設定する。

const http = require("http");
const crypto = require("crypto");

const MAX_BODY_BYTES = 64 * 1024 * 1024;
const DEFAULT_PORT = 4174;
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_ALLOWED_ORIGINS = [
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
];

function parseAllowedOrigins(value) {
  const entries = value === undefined ? DEFAULT_ALLOWED_ORIGINS : String(value).split(",");
  const origins = new Set();
  for (const entry of entries) {
    const raw = entry.trim().replace(/\/$/, "");
    if (!raw) continue;
    if (raw === "*") throw new Error("API_ALLOWED_ORIGINS must list exact origins; '*' is not allowed");
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(`Invalid API_ALLOWED_ORIGINS entry: ${entry.trim()}`);
    }
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.origin !== raw) {
      throw new Error(`API_ALLOWED_ORIGINS entry must be an origin without a path: ${entry.trim()}`);
    }
    origins.add(raw);
  }
  return origins;
}

function loadConfig(env = process.env) {
  const token = typeof env.API_TOKEN === "string" ? env.API_TOKEN.trim() : "";
  if (!token || token === "dev-token") {
    throw new Error("API_TOKEN is required; the development fallback token was removed");
  }
  if (token.length < 16) {
    throw new Error("API_TOKEN must be at least 16 characters");
  }

  const port = env.API_PORT === undefined ? DEFAULT_PORT : Number(env.API_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("API_PORT must be an integer between 1 and 65535");
  }

  const host = typeof env.API_HOST === "string" && env.API_HOST.trim()
    ? env.API_HOST.trim()
    : DEFAULT_HOST;
  return {
    token,
    port,
    host,
    allowedOrigins: parseAllowedOrigins(env.API_ALLOWED_ORIGINS),
  };
}

function tokenMatches(presented, expected) {
  if (typeof presented !== "string") return false;
  const left = Buffer.from(presented);
  const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function readBody(req, res, cb) {
  let body = "";
  let size = 0;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_BODY_BYTES) {
      res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "payload too large" }));
      req.destroy();
      return;
    }
    body += c;
  });
  req.on("end", () => cb(body));
}

function csvCell(value) {
  const text = String(value ?? "");
  const neutralized = /^[=+@]/.test(text) || /^-(?![0-9])/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(neutralized) ? '"' + neutralized.replace(/"/g, '""') + '"' : neutralized;
}

function toCsv(rows) {
  if (!Array.isArray(rows) || !rows.length) return "";
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r || {})))];
  return [keys.map(csvCell).join(","), ...rows.map((r) => keys.map((k) => csvCell(r[k])).join(","))].join("\r\n");
}

function createServer(config) {
  let latest = null;
  const allowedOrigins = config.allowedOrigins instanceof Set
    ? config.allowedOrigins
    : parseAllowedOrigins(config.allowedOrigins);

  return http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    const allowedOrigin = allowedOrigins.has(origin) ? origin : "";
    const send = (code, body, type) => {
      const headers = {
        "Content-Type": type || "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        Vary: "Origin",
      };
      if (allowedOrigin) headers["Access-Control-Allow-Origin"] = allowedOrigin;
      res.writeHead(code, headers);
      res.end(type === "text/csv; charset=utf-8" ? body : JSON.stringify(body));
    };

    if (req.method === "OPTIONS") {
      if (!allowedOrigin) return send(403, { error: "origin not allowed" });
      res.writeHead(204, {
        "Access-Control-Allow-Origin": allowedOrigin,
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type, X-API-Token",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      });
      res.end();
      return;
    }

    const presentedToken = Array.isArray(req.headers["x-api-token"])
      ? req.headers["x-api-token"][0]
      : req.headers["x-api-token"];
    const authed = tokenMatches(presentedToken, config.token);

    if (req.method === "POST" && url.pathname === "/api/sync") {
      if (!authed) return send(401, { error: "unauthorized" });
      readBody(req, res, (body) => {
        try {
          const parsed = JSON.parse(body);
          latest = parsed;
          send(200, { ok: true, boards: Object.keys(parsed || {}) });
        } catch {
          send(400, { error: "invalid json" });
        }
      });
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/export/")) {
      if (!authed) return send(401, { error: "unauthorized" });
      const board = url.pathname.split("/").pop().replace(/\.csv$/i, "");
      const data = latest ? latest[board] : null;
      if (!Array.isArray(data)) return send(404, { error: "no data for board: " + board });
      send(200, toCsv(data), "text/csv; charset=utf-8");
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/bank/import") {
      if (!authed) return send(401, { error: "unauthorized" });
      readBody(req, res, (body) => {
        try {
          const parsed = JSON.parse(body);
          const rows = Array.isArray(parsed.rows) ? parsed.rows : parsed;
          latest = latest || {};
          latest.bank = rows;
          send(200, { ok: true, count: Array.isArray(rows) ? rows.length : 0 });
        } catch {
          send(400, { error: "invalid json" });
        }
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/bank/latest") {
      if (!authed) return send(401, { error: "unauthorized" });
      const rows = latest ? latest.bank : null;
      if (!Array.isArray(rows)) return send(404, { error: "no bank data" });
      send(200, { rows });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/health") {
      if (!authed) return send(401, { error: "unauthorized" });
      return send(200, { ok: true, boards: latest ? Object.keys(latest) : [] });
    }

    send(404, { error: "not found" });
  });
}

function start() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const server = createServer(config);
  server.listen(config.port, config.host, () => {
    console.log(`業種AI API server listening on ${config.host}:${config.port}`);
  });
  return server;
}

if (require.main === module) start();

module.exports = {
  createServer,
  csvCell,
  loadConfig,
  parseAllowedOrigins,
  start,
  toCsv,
  tokenMatches,
};
