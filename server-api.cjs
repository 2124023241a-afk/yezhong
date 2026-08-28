// 自托管 API サーバー（任意デプロイ）。端内（業種AI）から全ボードデータを
// POST で受け取り、取引先・会計システム・BI 向けに CSV として公開する。
// データはサーバー側に保持されるため、ユーザーが自前で運用する場合のみ使う。
//
// 起動: node server-api.cjs        (API_TOKEN 環境変数でトークン設定)
// 例:   API_TOKEN=secret node server-api.cjs

const http = require("http");
const PORT = Number(process.env.API_PORT || 4174);
const TOKEN = process.env.API_TOKEN || "dev-token";
const MAX_BODY_BYTES = 64 * 1024 * 1024;

let latest = null;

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

function toCsv(rows) {
  if (!Array.isArray(rows) || !rows.length) return "";
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r || {})))];
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\r\n");
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const send = (code, body, type) => {
    res.writeHead(code, {
      "Content-Type": type || "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(type === "text/csv; charset=utf-8" ? body : JSON.stringify(body));
  };

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST",
      "Access-Control-Allow-Headers": "Content-Type, X-API-Token",
    });
    res.end();
    return;
  }

  const authed = req.headers["x-api-token"] === TOKEN;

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
    return send(200, { ok: true, boards: latest ? Object.keys(latest) : [] });
  }

  send(404, { error: "not found" });
});

server.listen(PORT, () => {
  console.log(`業種AI API server listening on :${PORT} (token: ${TOKEN === "dev-token" ? "dev-token" : "configured"})`);
});