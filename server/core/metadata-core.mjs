import { createHash } from "node:crypto";
import { createRateLimiter, parseJsonBody } from "./http-core.mjs";

export const METADATA_MAX_BODY_BYTES = 32768;
export const METADATA_DELETE_TOKEN_HEADER = "x-metadata-delete-token";
export const METADATA_ALLOWED_KEYS = new Set([
  "id",
  "schemaVersion",
  "appVersion",
  "installId",
  "deleteToken",
  "createdAt",
  "fingerprint",
  "correctionFields",
  "formatChanges",
  "industry",
]);

const METADATA_DELETE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function metadataConfigured() {
  return process.env.METADATA_ENABLED === "1"
    && !!process.env.SUPABASE_URL
    && !!process.env.SUPABASE_SERVICE_ROLE_KEY
    && !!process.env.SUPABASE_METADATA_TABLE;
}

function normalizeInstallId(value) {
  if (typeof value !== "string") return "";
  const installId = value.trim();
  return installId.length <= 120 && installId.startsWith("install-") ? installId : "";
}

function normalizeDeleteToken(value) {
  if (typeof value !== "string") return "";
  const token = value.trim();
  return METADATA_DELETE_TOKEN_PATTERN.test(token) ? token : "";
}

export function metadataDeleteTokenHash(installId, deleteToken) {
  const normalizedInstallId = normalizeInstallId(installId);
  const normalizedToken = normalizeDeleteToken(deleteToken);
  if (!normalizedInstallId || !normalizedToken) return "";
  return createHash("sha256")
    .update(`metadata-delete-v1\0${normalizedInstallId}\0${normalizedToken}`, "utf8")
    .digest("hex");
}

export function sanitizeMetadata(record) {
  if (!record || typeof record !== "object") return null;
  for (const key of Object.keys(record)) {
    if (!METADATA_ALLOWED_KEYS.has(key)) return null;
  }
  const installId = normalizeInstallId(record.installId);
  const deleteTokenHash = metadataDeleteTokenHash(installId, record.deleteToken);
  if (!installId || !deleteTokenHash) return null;
  const fingerprint = record.fingerprint;
  if (!fingerprint || typeof fingerprint !== "object") return null;
  if (typeof fingerprint.pageWidth !== "number" || typeof fingerprint.pageHeight !== "number") return null;
  if (!Array.isArray(fingerprint.cells) || fingerprint.cells.some((cell) => typeof cell !== "number")) return null;
  return {
    id: typeof record.id === "string" ? record.id.slice(0, 80) : `meta-${Date.now()}`,
    schema_version: Number(record.schemaVersion) || 1,
    app_version: typeof record.appVersion === "string" ? record.appVersion.slice(0, 80) : "invoice",
    install_id: installId,
    delete_token_hash: deleteTokenHash,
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

export async function deleteMetadata(installId, deleteToken) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, "");
  const table = process.env.SUPABASE_METADATA_TABLE;
  const deleteTokenHash = metadataDeleteTokenHash(installId, deleteToken);
  if (!deleteTokenHash) return false;
  const res = await fetch(
    `${base}/rest/v1/${table}?install_id=eq.${encodeURIComponent(installId)}&delete_token_hash=eq.${deleteTokenHash}`,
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

export async function processMetadataRequest({
  method,
  body = null,
  installId = "",
  deleteToken = "",
}) {
  if (!metadataConfigured()) {
    return { status: 200, json: { ok: true, disabled: true } };
  }
  if (method === "DELETE") {
    const normalizedInstallId = normalizeInstallId(installId);
    if (!normalizedInstallId) {
      return { status: 400, json: { ok: false, error: "installId is required" } };
    }
    if (!normalizeDeleteToken(deleteToken)) {
      return { status: 401, json: { ok: false, error: "Metadata delete token is required" } };
    }
    try {
      const ok = await deleteMetadata(normalizedInstallId, deleteToken);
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
