import { createRateLimiter, parseJsonBody } from "./http-core.mjs";
import { createHash, timingSafeEqual } from "node:crypto";

export const SHARED_FILES_MAX_BODY_BYTES = 16 * 1024 * 1024;
export const SHARED_FILES_MAX_NAME = 200;
export const SHARED_FILES_MAX_GROUP = 80;

export function sharedFilesConfigured() {
  return !!process.env.SUPABASE_URL
    && !!process.env.SUPABASE_SERVICE_ROLE_KEY
    && !!process.env.SUPABASE_SHARED_FILES_TABLE
    && !!process.env.SUPABASE_SHARED_FILES_BUCKET
    && !!process.env.SUPABASE_SHARED_FILES_ACCESS_KEY;
}

function sanitizeGroup(value) {
  let text = typeof value === "string" ? value.trim().slice(0, SHARED_FILES_MAX_GROUP) : "";
  // Reject path separators, control characters, and any traversal segment so
  // the value cannot escape its company/department directory level.
  text = text.replace(/[\\/]/g, "_");
  if (text === "." || text === ".." || text.includes("..")) return "";
  let out = "";
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code >= 32) out += char;
  }
  return out.trim().slice(0, SHARED_FILES_MAX_GROUP);
}

function sanitizeFileName(value) {
  const text = typeof value === "string" ? value.trim().slice(0, SHARED_FILES_MAX_NAME) : "";
  if (!text) return "";
  const safe = text.replace(/[\\/:*?"<>]/g, "_").replace(/[?]/g, "_").replace(/#/g, "_").replace(/%/g, "_");
  let out = "";
  for (const char of safe) {
    const code = char.charCodeAt(0);
    if (code >= 32) out += char;
  }
  return out;
}

function supabaseBase() {
  return process.env.SUPABASE_URL.replace(/\/+$/, "");
}

async function supabaseFetch(path, options = {}) {
  const url = `${supabaseBase()}${path}`;
  const headers = {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    ...(options.headers || {}),
  };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase request failed (${res.status})${text ? ": " + text.slice(0, 120) : ""}`);
  }
  return res;
}

function tablePath(company, department) {
  return `${encodeURIComponent(company)}/${encodeURIComponent(department)}`;
}

function storageObjectPath(company, department, fileName, id) {
  return `${tablePath(company, department)}/${id}-${fileName}`;
}

export async function uploadSharedFile(record) {
  const company = sanitizeGroup(record.company);
  const department = sanitizeGroup(record.department);
  const fileName = sanitizeFileName(record.fileName);
  if (!company || !department || !fileName) {
    return { status: 400, json: { ok: false, error: "company, department and fileName are required" } };
  }
  if (typeof record.dataBase64 !== "string" || !record.dataBase64) {
    return { status: 400, json: { ok: false, error: "dataBase64 is required" } };
  }
  let data;
  try {
    data = Buffer.from(record.dataBase64, "base64");
  } catch {
    return { status: 400, json: { ok: false, error: "dataBase64 is invalid" } };
  }
  if (data.length === 0 || data.length > 10 * 1024 * 1024) {
    return { status: 400, json: { ok: false, error: "File must be between 1 byte and 10MB" } };
  }
  const id = globalThis.crypto?.randomUUID?.() || `sf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const storagePath = storageObjectPath(company, department, fileName, id);
  const bucket = process.env.SUPABASE_SHARED_FILES_BUCKET;
  const table = process.env.SUPABASE_SHARED_FILES_TABLE;
  const actor = typeof record.did === "string" ? record.did.trim().slice(0, 120) : "";
  const now = new Date().toISOString();
  try {
    await supabaseFetch(`/storage/v1/object/${bucket}/${storagePath}`, {
      method: "POST",
      body: data,
    });
    await supabaseFetch(`/rest/v1/${table}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        id,
        company,
        department,
        file_name: fileName,
        mime_type: typeof record.mimeType === "string" ? record.mimeType.trim().slice(0, 100) : "application/octet-stream",
        size: data.length,
        uploader: actor,
        storage_path: storagePath,
        audit_log: [{ action: "upload", actor, at: now }],
      }),
    });
    return { status: 200, json: { ok: true, id, fileName, size: data.length, uploadedAt: now } };
  } catch (error) {
    return { status: 502, json: { ok: false, error: error.message || "Shared files store is unreachable" } };
  }
}

export async function listSharedFiles(company, department) {
  const companyText = sanitizeGroup(company);
  const departmentText = sanitizeGroup(department);
  if (!companyText || !departmentText) {
    return { status: 400, json: { ok: false, error: "company and department are required" } };
  }
  const table = process.env.SUPABASE_SHARED_FILES_TABLE;
  const params = new URLSearchParams({
    select: "id,company,department,file_name,mime_type,size,uploader,created_at,storage_path",
    "company": `eq.${companyText}`,
    "department": `eq.${departmentText}`,
    order: "created_at.desc",
    limit: "200",
  });
  try {
    const res = await supabaseFetch(`/rest/v1/${table}?${params.toString()}`);
    const rows = await res.json().catch(() => []);
    const files = Array.isArray(rows)
      ? rows
          .filter((row) => row && typeof row === "object" && row.id && row.file_name)
          .map((row) => ({
            id: row.id,
            fileName: row.file_name,
            mimeType: row.mime_type || "application/octet-stream",
            size: Number(row.size) || 0,
            uploader: row.uploader || "",
            createdAt: row.created_at || "",
          }))
      : [];
    return { status: 200, json: { ok: true, files } };
  } catch (error) {
    return { status: 502, json: { ok: false, error: error.message || "Shared files store is unreachable" } };
  }
}

export async function downloadSharedFile(id, company, department) {
  const fileId = typeof id === "string" ? id.trim().slice(0, 120) : "";
  const companyText = sanitizeGroup(company);
  const departmentText = sanitizeGroup(department);
  if (!fileId || !companyText || !departmentText) {
    return { status: 400, json: { ok: false, error: "id, company and department are required" } };
  }
  const table = process.env.SUPABASE_SHARED_FILES_TABLE;
  const params = new URLSearchParams({
    id: `eq.${fileId}`,
    company: `eq.${companyText}`,
    department: `eq.${departmentText}`,
    select: "*",
    limit: "1",
  });
  try {
    const res = await supabaseFetch(`/rest/v1/${table}?${params.toString()}`);
    const rows = await res.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || !row.storage_path) {
      return { status: 404, json: { ok: false, error: "File not found" } };
    }
    const bucket = process.env.SUPABASE_SHARED_FILES_BUCKET;
    const sign = await supabaseFetch(`/storage/v1/object/sign/${bucket}/${row.storage_path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: 600 }),
    });
    const signed = await sign.json().catch(() => null);
    if (!signed || !signed.signedURL) {
      return { status: 502, json: { ok: false, error: "Failed to create download link" } };
    }
    return {
      status: 200,
      json: {
        ok: true,
        url: `${supabaseBase()}${signed.signedURL}`,
        fileName: row.file_name,
        mimeType: row.mime_type || "application/octet-stream",
        size: Number(row.size) || 0,
        createdAt: row.created_at || "",
      },
    };
  } catch (error) {
    return { status: 502, json: { ok: false, error: error.message || "Shared files store is unreachable" } };
  }
}

export async function deleteSharedFile(id, queryDid = "", company, department) {
  const fileId = typeof id === "string" ? id.trim().slice(0, 120) : "";
  const companyText = sanitizeGroup(company);
  const departmentText = sanitizeGroup(department);
  if (!fileId || !companyText || !departmentText) {
    return { status: 400, json: { ok: false, error: "id, company and department are required" } };
  }
  const table = process.env.SUPABASE_SHARED_FILES_TABLE;
  const bucket = process.env.SUPABASE_SHARED_FILES_BUCKET;
  const params = new URLSearchParams({
    id: `eq.${fileId}`,
    company: `eq.${companyText}`,
    department: `eq.${departmentText}`,
    select: "storage_path,audit_log",
    limit: "1",
  });
  try {
    const res = await supabaseFetch(`/rest/v1/${table}?${params.toString()}`);
    const rows = await res.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || !row.storage_path) {
      return { status: 404, json: { ok: false, error: "File not found" } };
    }
    try {
      await supabaseFetch(`/storage/v1/object/${bucket}/${row.storage_path}`, { method: "DELETE" });
    } catch {
      // Object may already be gone; continue removing the row.
    }
    const actor = typeof queryDid === "string" ? queryDid.trim().slice(0, 120) : "";
    const audit = Array.isArray(row?.audit_log) ? [...row.audit_log] : [];
    audit.push({ action: "delete", actor, at: new Date().toISOString() });
    await supabaseFetch(`/rest/v1/${table}?id=eq.${encodeURIComponent(fileId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ audit_log: audit }),
    });
    await supabaseFetch(`/rest/v1/${table}?id=eq.${encodeURIComponent(fileId)}`, { method: "DELETE" });
    return { status: 200, json: { ok: true } };
  } catch (error) {
    return { status: 502, json: { ok: false, error: error.message || "Shared files store is unreachable" } };
  }
}

function sharedFilesAccessKey() {
  return typeof process.env.SUPABASE_SHARED_FILES_ACCESS_KEY === "string"
    ? process.env.SUPABASE_SHARED_FILES_ACCESS_KEY
    : "";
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

function sharedFilesAccessKeyMatches(provided, expected) {
  if (!provided || !expected) return false;
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

export async function processSharedFilesRequest({ method, body = null, query = {}, headers = null }) {
  if (!sharedFilesConfigured()) {
    return { status: 200, json: { ok: true, disabled: true } };
  }
  // Every request must present the configured access key in addition to the
  // company/department namespace.
  const accessKey = sharedFilesAccessKey();
  const presented = headerValue(headers, "x-shared-files-key").slice(0, 4096);
  if (!sharedFilesAccessKeyMatches(presented, accessKey)) {
    return { status: 401, json: { ok: false, error: "Invalid or missing access key" } };
  }
  if (method === "POST") {
    return uploadSharedFile(body || {});
  }
  if (method === "GET") {
    const action = typeof query.action === "string" ? query.action : "list";
    if (action === "download") {
      return downloadSharedFile(query.id, query.company, query.department);
    }
    return listSharedFiles(query.company, query.department);
  }
  if (method === "DELETE") {
    return deleteSharedFile(
      query.id,
      typeof query.did === "string" ? query.did : "",
      query.company,
      query.department,
    );
  }
  return { status: 405, json: { ok: false, error: "Method not allowed" } };
}

export { createRateLimiter, parseJsonBody };
