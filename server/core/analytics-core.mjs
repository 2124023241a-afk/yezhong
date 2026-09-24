import { createRateLimiter, parseJsonBody } from "./http-core.mjs";
import { createHash, timingSafeEqual } from "node:crypto";

export const ANALYTICS_MAX_BODY_BYTES = 65536;

export const ANALYTICS_ALLOWED_EVENTS = new Set([
  "checkout_clicked",
  "checkout_success",
  "conversion_error",
  "conversion_success",
  "feedback_submitted",
  "file_selected",
  "invoice_backup",
  "invoice_backup_encrypted",
  "invoice_cover_pdf",
  "invoice_draft_all_csv",
  "invoice_draft_convert",
  "invoice_draft_csv",
  "invoice_email_copy",
  "invoice_export",
  "invoice_files_selected",
  "invoice_payment_toggle",
  "invoice_pdf_created",
  "issuer_master_batch_apply",
  "license_activated",
  "template_saved",
  "tool_opened",
  "upgrade_opened",
]);

export const ANALYTICS_ALLOWED_KEYS = new Set([
  "name",
  "ts",
  "did",
  "tool",
  "count",
  "sizeMB",
  "plan",
  "format",
  "source",
  "paid",
  "docType",
  "from",
  "to",
]);

function supabaseAnalyticsConfigured() {
  return !!process.env.SUPABASE_URL
    && !!process.env.SUPABASE_SERVICE_ROLE_KEY
    && !!process.env.SUPABASE_ANALYTICS_TABLE;
}

function analyticsFilePath() {
  if (process.env.ANALYTICS_DATA_FILE) return process.env.ANALYTICS_DATA_FILE;
  if (process.env.ANALYTICS_DATA_DIR) {
    return process.env.ANALYTICS_DATA_DIR.replace(/[\\/]+$/, "") + "/events.jsonl";
  }
  return "";
}

function analyticsBackend() {
  if (process.env.ANALYTICS_ENABLED !== "1") return "none";
  if (supabaseAnalyticsConfigured()) return "supabase";
  if (analyticsFilePath()) return "file";
  return "none";
}

function headerValue(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") {
    const value = headers.get(name);
    return value == null ? "" : String(value).trim();
  }
  const lowerName = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== lowerName) continue;
    if (Array.isArray(value)) return value.length ? String(value[0]).trim() : "";
    return value == null ? "" : String(value).trim();
  }
  return "";
}

export function analyticsAdminToken(headers) {
  const authorization = headerValue(headers, "authorization");
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization);
  if (bearer) return bearer[1].trim().slice(0, 4096);
  return headerValue(headers, "x-analytics-token").slice(0, 4096);
}

function analyticsTokenMatches(provided, expected) {
  if (!provided || !expected) return false;
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

export function analyticsConfigured() {
  return analyticsBackend() !== "none";
}

export function sanitizeAnalyticsEvent(event) {
  if (!event || typeof event !== "object") return null;
  const name = event.name;
  if (typeof name !== "string" || !ANALYTICS_ALLOWED_EVENTS.has(name)) return null;
  const out = {
    name,
    ts: typeof event.ts === "string" && event.ts ? event.ts.slice(0, 40) : new Date().toISOString(),
  };
  const did = typeof event.did === "string" ? event.did.trim().slice(0, 120) : "";
  if (did) out.did = did;
  for (const key of ["tool", "format", "plan", "source", "docType", "from", "to"]) {
    const value = event[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 40);
  }
  for (const key of ["count", "sizeMB"]) {
    const value = event[key];
    if (typeof value === "number" && Number.isFinite(value)) out[key] = Math.round(value);
  }
  if (typeof event.paid === "boolean") out.paid = event.paid;
  return out;
}

export function aggregateStats(events) {
  const byEvent = {};
  const byDay = {};
  const byTool = {};
  const devices = new Set();
  let total = 0;
  for (const event of events || []) {
    if (!event || typeof event !== "object") continue;
    const name = typeof event.name === "string" && event.name ? event.name : "unknown";
    byEvent[name] = (byEvent[name] || 0) + 1;
    const day = String(event.ts || "").slice(0, 10);
    if (day) byDay[day] = (byDay[day] || 0) + 1;
    if (typeof event.did === "string" && event.did) devices.add(event.did);
    if (typeof event.tool === "string" && event.tool) {
      const key = `${name}:${event.tool}`;
      byTool[key] = (byTool[key] || 0) + 1;
    }
    total++;
  }
  return {
    total,
    uniqueDevices: devices.size,
    byEvent,
    byDay: Object.fromEntries(Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0]))),
    byTool: Object.fromEntries(
      Object.entries(byTool).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    ),
  };
}

async function appendAnalyticsFile(record) {
  const { appendFile, mkdir } = await import("node:fs/promises");
  const { dirname } = await import("node:path");
  const filePath = analyticsFilePath();
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });
  await appendFile(filePath, JSON.stringify(record) + "\n", "utf8");
  return true;
}

async function writeAnalyticsSupabase(record) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const table = process.env.SUPABASE_ANALYTICS_TABLE;
  const res = await fetch(`${base}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(record),
  });
  return res.ok;
}

export async function writeAnalyticsEvent(record) {
  const backend = analyticsBackend();
  if (backend === "file") return appendAnalyticsFile(record);
  if (backend === "supabase") return writeAnalyticsSupabase(record);
  return false;
}

async function readAnalyticsFile() {
  const { readFile } = await import("node:fs/promises");
  const filePath = analyticsFilePath();
  const events = [];
  try {
    const raw = await readFile(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line);
        const record = sanitizeAnalyticsEvent(parsed);
        if (record) events.push(record);
      } catch {
        // Skip malformed lines.
      }
    }
  } catch {
    // Missing file means no events yet.
  }
  return events;
}

async function readAnalyticsSupabase() {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const table = process.env.SUPABASE_ANALYTICS_TABLE;
  const res = await fetch(`${base}/rest/v1/${table}?select=*&limit=10000`, {
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error("Analytics store is unreachable");
  const rows = await res.json().catch(() => []);
  return rows.map((row) => sanitizeAnalyticsEvent(row)).filter(Boolean);
}

export async function readAnalyticsEvents() {
  const backend = analyticsBackend();
  if (backend === "file") return readAnalyticsFile();
  if (backend === "supabase") return readAnalyticsSupabase();
  return [];
}

export async function processAnalyticsRequest({ method, body = null, headers = null }) {
  if (!analyticsConfigured()) {
    return { status: 200, json: { ok: true, disabled: true } };
  }
  if (method === "POST") {
    const events = Array.isArray(body) ? body : [body];
    let accepted = 0;
    let rejected = 0;
    for (const raw of events) {
      const record = sanitizeAnalyticsEvent(raw);
      if (!record) {
        rejected++;
        continue;
      }
      try {
        if (await writeAnalyticsEvent(record)) accepted++;
        else rejected++;
      } catch {
        return { status: 502, json: { ok: false, error: "Analytics store is unreachable" } };
      }
    }
    if (accepted === 0 && rejected > 0) {
      return { status: 400, json: { ok: false, error: "No supported events in payload" } };
    }
    return { status: 200, json: { ok: true, accepted, rejected } };
  }
  if (method === "GET") {
    const adminToken = process.env.ANALYTICS_ADMIN_TOKEN;
    if (!analyticsTokenMatches(analyticsAdminToken(headers), adminToken)) {
      return { status: 401, json: { ok: false, error: "Unauthorized" } };
    }
    try {
      const events = await readAnalyticsEvents();
      return { status: 200, json: { ok: true, stats: aggregateStats(events) } };
    } catch {
      return { status: 502, json: { ok: false, error: "Analytics store is unreachable" } };
    }
  }
  return { status: 405, json: { ok: false, error: "Method not allowed" } };
}

export { createRateLimiter, parseJsonBody };
