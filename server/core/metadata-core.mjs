import { createRateLimiter, parseJsonBody } from "./http-core.mjs";

export const METADATA_MAX_BODY_BYTES = 32768;
export const METADATA_ALLOWED_KEYS = new Set([
  "id",
  "schemaVersion",
  "appVersion",
  "installId",
  "createdAt",
  "fingerprint",
  "correctionFields",
  "formatChanges",
  "industry",
]);

export function metadataConfigured() {
  return process.env.METADATA_ENABLED === "1"
    && !!process.env.SUPABASE_URL
    && !!process.env.SUPABASE_SERVICE_ROLE_KEY
    && !!process.env.SUPABASE_METADATA_TABLE;
}

export function sanitizeMetadata(record) {
  if (!record || typeof record !== "object") return null;
  for (const key of Object.keys(record)) {
    if (!METADATA_ALLOWED_KEYS.has(key)) return null;
  }
  const fingerprint = record.fingerprint;
  if (!fingerprint || typeof fingerprint !== "object") return null;
  if (typeof fingerprint.pageWidth !== "number" || typeof fingerprint.pageHeight !== "number") return null;
  if (!Array.isArray(fingerprint.cells) || fingerprint.cells.some((cell) => typeof cell !== "number")) return null;
  return {
    id: typeof record.id === "string" ? record.id.slice(0, 80) : `meta-${Date.now()}`,
    schema_version: Number(record.schemaVersion) || 1,
    app_version: typeof record.appVersion === "string" ? record.appVersion.slice(0, 80) : "invoice",
    install_id: typeof record.installId === "string" ? record.installId.slice(0, 120) : "unknown",
    created_at: typeof record.createdAt === "string" ? record.createdAt.slice(0, 80) : new Date().toISOString(),
    fingerprint: {
      pageWidth: fingerprint.pageWidth,
      pageHeight: fingerprint.pageHeight,
      blockCount: Number(fingerprint.blockCount) || 0,
      cells: fingerprint.cells.slice(0, 512),
      hasStamp: fingerprint.hasStamp === true,
    },
    correction_fields: Array.isArray(record.correctionFields)
      ? record.correctionFields.filter((field) => typeof field === "string").slice(0, 100)
      : [],
    format_changes: Array.isArray(record.formatChanges)
      ? record.formatChanges.filter((change) => typeof change === "string").slice(0, 20)
      : [],
    industry: typeof record.industry === "string" && record.industry.trim()
      ? record.industry.trim().slice(0, 80)
      : null,
  };
}

export async function writeMetadata(record) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const table = process.env.SUPABASE_METADATA_TABLE;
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

export async function deleteMetadata(installId) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const table = process.env.SUPABASE_METADATA_TABLE;
  const res = await fetch(
    `${base}/rest/v1/${table}?install_id=eq.${encodeURIComponent(installId)}`,
    {
      method: "DELETE",
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: "return=minimal",
      },
    }
  );
  return res.ok;
}

export async function processMetadataRequest({ method, body = null, installId = "" }) {
  if (!metadataConfigured()) {
    return { status: 200, json: { ok: true, disabled: true } };
  }
  if (method === "DELETE") {
    if (!installId || installId.length > 120 || !installId.startsWith("install-")) {
      return { status: 400, json: { ok: false, error: "installId is required" } };
    }
    try {
      const ok = await deleteMetadata(installId);
      return ok
        ? { status: 200, json: { ok: true } }
        : { status: 502, json: { ok: false, error: "Metadata store rejected the delete" } };
    } catch {
      return { status: 502, json: { ok: false, error: "Metadata store is unreachable" } };
    }
  }
  if (method === "POST") {
    const record = sanitizeMetadata(body);
    if (!record) {
      return { status: 400, json: { ok: false, error: "Payload contains unsupported fields" } };
    }
    try {
      const ok = await writeMetadata(record);
      return ok
        ? { status: 200, json: { ok: true } }
        : { status: 502, json: { ok: false, error: "Metadata store rejected the record" } };
    } catch {
      return { status: 502, json: { ok: false, error: "Metadata store is unreachable" } };
    }
  }
  return { status: 405, json: { ok: false, error: "Method not allowed" } };
}

export { createRateLimiter, parseJsonBody };
