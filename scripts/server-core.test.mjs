import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, parseJsonBody } from "../server/core/http-core.mjs";
import { isAllowedProduct, processLicense, resolvePlan } from "../server/core/license-core.mjs";
import {
  processMetadataRequest,
  sanitizeMetadata,
} from "../server/core/metadata-core.mjs";
import {
  processSharedFilesRequest,
  sharedFilesConfigured,
  uploadSharedFile,
  listSharedFiles,
  downloadSharedFile,
  deleteSharedFile,
} from "../server/core/shared-files-core.mjs";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

function setEnv(values) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    process.env[key] = value;
  }
  globalThis.fetch = ORIGINAL_FETCH;
}

afterEach(() => {
  restoreEnv();
});

test("parseJsonBody handles valid, oversized, and malformed payloads", () => {
  assert.equal(parseJsonBody('{"a":1}', 100).ok, true);
  assert.equal(parseJsonBody("x".repeat(101), 100).status, 413);
  assert.equal(parseJsonBody("{", 100).status, 400);
});

test("createRateLimiter enforces per-key windows", () => {
  const isLimited = createRateLimiter(2);
  assert.equal(isLimited("ip-1"), false);
  assert.equal(isLimited("ip-1"), false);
  assert.equal(isLimited("ip-1"), true);
  assert.equal(isLimited("ip-2"), false);
});

test("resolvePlan and isAllowedProduct honor invoice product ids", () => {
  setEnv({
    CREEM_PRODUCT_IDS: "prod-pro",
    CREEM_TOKEN_PRODUCT_IDS: "prod-token",
    CREEM_INVOICE_PRODUCT_IDS: "prod-invoice",
    CREEM_INVOICE_TOKEN_PRODUCT_IDS: "prod-invoice-token",
  });
  assert.equal(resolvePlan({ product_id: "prod-invoice" }), "invoice_pro");
  assert.equal(resolvePlan({ product_id: "prod-invoice-token" }), "invoice_tokens");
  assert.equal(resolvePlan({ product_id: "prod-token" }), "tokens");
  assert.equal(resolvePlan({ product_id: "prod-pro" }), "pro");
  assert.equal(isAllowedProduct({ product_id: "prod-invoice" }), true);
  assert.equal(isAllowedProduct({ product_id: "other" }), false);
});

test("processLicense rejects invalid actions and missing keys", async () => {
  setEnv({ CREEM_API_KEY: "key", CREEM_PRODUCT_IDS: "prod-pro" });
  const actionResult = await processLicense({ action: "unknown", key: "x" });
  assert.equal(actionResult.status, 400);
  const keyResult = await processLicense({ action: "activate", key: " " });
  assert.equal(keyResult.status, 400);
});

test("processLicense calls Creem and returns the resolved plan", async () => {
  setEnv({
    CREEM_API_KEY: "secret",
    CREEM_API_BASE: "https://api.creem.test/v1",
    CREEM_INVOICE_PRODUCT_IDS: "prod-invoice",
  });
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: "active",
        product_id: "prod-invoice",
        instance: [{ id: "inst-1" }],
      }),
    };
  };
  const result = await processLicense({
    action: "activate",
    key: "license-key",
    instance: "社内PC",
  });
  assert.equal(captured.url, "https://api.creem.test/v1/licenses/activate");
  assert.equal(JSON.parse(captured.init.body).instance_name, "社内PC");
  assert.equal(result.status, 200);
  assert.equal(result.json.valid, true);
  assert.equal(result.json.plan, "invoice_pro");
  assert.equal(result.json.instanceId, "inst-1");
});

test("processLicense surfaces provider and product errors", async () => {
  setEnv({
    CREEM_API_KEY: "secret",
    CREEM_PRODUCT_IDS: "prod-pro",
    CREEM_API_BASE: "https://api.creem.test/v1",
  });
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: "bad key" }),
  });
  const providerError = await processLicense({ action: "activate", key: "x" });
  assert.equal(providerError.status, 400);
  assert.equal(providerError.json.error, "bad key");

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: "active", product_id: "not-owned" }),
  });
  const productError = await processLicense({ action: "activate", key: "x" });
  assert.equal(productError.status, 403);
});

test("metadata is disabled when Supabase is not configured", async () => {
  setEnv({
    METADATA_ENABLED: undefined,
    SUPABASE_URL: undefined,
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    SUPABASE_METADATA_TABLE: undefined,
  });
  const result = await processMetadataRequest({ method: "POST", body: {} });
  assert.deepEqual(result.json, { ok: true, disabled: true });
});

test("sanitizeMetadata accepts only known fields", () => {
  const record = sanitizeMetadata({
    id: "meta-1",
    schemaVersion: 2,
    appVersion: "1.0",
    installId: "install-abc",
    createdAt: "2026-08-15T00:00:00.000Z",
    fingerprint: {
      pageWidth: 100,
      pageHeight: 200,
      cells: [1, 2, 3],
      blockCount: 4,
      hasStamp: true,
    },
    correctionFields: ["field-a"],
    formatChanges: ["change-a"],
    industry: "IT",
  });
  assert.equal(record.install_id, "install-abc");
  assert.equal(record.fingerprint.cells.length, 3);
  assert.equal(record.correction_fields[0], "field-a");
  assert.equal(sanitizeMetadata({ unsupported: true }), null);
});

test("shared files are disabled when Supabase is not configured", async () => {
  setEnv({
    SUPABASE_URL: undefined,
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    SUPABASE_SHARED_FILES_TABLE: undefined,
    SUPABASE_SHARED_FILES_BUCKET: undefined,
  });
  assert.equal(sharedFilesConfigured(), false);
  const result = await processSharedFilesRequest({ method: "GET", body: null, query: {} });
  assert.deepEqual(result.json, { ok: true, disabled: true });
});

test("shared file upload requires company, department, fileName and data", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  const noGroup = await uploadSharedFile({ fileName: "a.pdf", dataBase64: Buffer.from("hi").toString("base64") });
  assert.equal(noGroup.status, 400);
  const noData = await uploadSharedFile({ company: "C", department: "D", fileName: "a.pdf" });
  assert.equal(noData.status, 400);
  const emptyFile = await uploadSharedFile({ company: "C", department: "D", fileName: "a.pdf", dataBase64: "" });
  assert.equal(emptyFile.status, 400);
});

test("shared files require the configured access key", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
    SUPABASE_SHARED_FILES_ACCESS_KEY: "sekrit-123",
  });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, status: 200, json: async () => [], text: async () => "" }; };
  const denied = await processSharedFilesRequest({ method: "GET", body: null, query: { company: "C", department: "D" } });
  assert.equal(denied.status, 401);
  const wrong = await processSharedFilesRequest({ method: "GET", body: null, query: { company: "C", department: "D", key: "nope" } });
  assert.equal(wrong.status, 401);
  assert.equal(calls, 0);
  const allowed = await processSharedFilesRequest({ method: "GET", body: null, query: { company: "C", department: "D", key: "sekrit-123" } });
  assert.equal(allowed.status, 200);
  assert.ok(calls >= 1);
});

test("shared file upload rejects traversal segments in group names", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, status: 200, json: async () => [], text: async () => "" }; };
  const payload = Buffer.from("hi").toString("base64");
  const badCompany = await uploadSharedFile({ company: "..", department: "経理部", fileName: "a.pdf", dataBase64: payload });
  assert.equal(badCompany.status, 400);
  const badDept = await uploadSharedFile({ company: "会社A", department: "../secret", fileName: "a.pdf", dataBase64: payload });
  assert.equal(badDept.status, 400);
  const embedded = await uploadSharedFile({ company: "会社..A", department: "経理部", fileName: "a.pdf", dataBase64: payload });
  assert.equal(embedded.status, 400);
  assert.equal(calls, 0);
  const ok = await uploadSharedFile({ company: "会社A", department: "経理部", fileName: "a.pdf", dataBase64: payload });
  assert.equal(ok.status, 200);
});

test("shared file upload writes to Supabase storage and table", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init?.method, body: init?.body });
    return {
      ok: true,
      status: 200,
      json: async () => [],
      text: async () => "",
    };
  };
  const payload = Buffer.from("hello-file").toString("base64");
  const result = await uploadSharedFile({
    company: "株式会社テスト",
    department: "経理部",
    fileName: "請求書 2026.pdf",
    mimeType: "application/pdf",
    dataBase64: payload,
    did: "did-123",
  });
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/storage\/v1\/object\/shared\//);
  assert.match(calls[0].url, /%E6%A0%AA%E5%BC%8F%E4%BC%9A%E7%A4%BE%E3%83%86%E3%82%B9%E3%83%88/);
  assert.match(calls[1].url, /\/rest\/v1\/shared_files$/);
  const tableBody = JSON.parse(calls[1].body);
  assert.equal(tableBody.file_name, "請求書 2026.pdf");
  assert.equal(tableBody.company, "株式会社テスト");
  assert.equal(tableBody.department, "経理部");
  assert.equal(tableBody.size, "hello-file".length);
});

test("shared file list queries by company and department", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  let capturedUrl = "";
  globalThis.fetch = async (url, _init) => {
    capturedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => [
        { id: "f1", file_name: "a.pdf", mime_type: "application/pdf", size: 5, uploader: "u", created_at: "2026-08-15T00:00:00Z", storage_path: "p" },
      ],
    };
  };
  const result = await listSharedFiles("会社A", "営業部");
  assert.equal(result.status, 200);
  assert.equal(result.json.files.length, 1);
  assert.equal(result.json.files[0].fileName, "a.pdf");
  assert.match(capturedUrl, /company=eq\.%E4%BC%9A%E7%A4%BEA/);
  assert.match(capturedUrl, /department=eq\.%E5%96%B6%E6%A5%AD%E9%83%A8/);
});

test("shared file download returns a signed URL", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init?.method, body: init?.body });
    if (url.includes("/storage/v1/object/sign/")) {
      return { ok: true, status: 200, json: async () => ({ signedURL: "/object/sign/token" }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => [{ id: "f1", file_name: "a.pdf", mime_type: "application/pdf", size: 5, storage_path: "p/a.pdf" }],
    };
  };
  const result = await downloadSharedFile("f1");
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.url, "https://db.supabase.test/object/sign/token");
  assert.equal(result.json.fileName, "a.pdf");
  assert.equal(calls.length, 2);
});

test("shared file delete removes storage object, records audit, and removes row", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init?.method, body: init?.body });
    if (url.includes("select=storage_path")) {
      return { ok: true, status: 200, json: async () => [{ storage_path: "p/a.pdf", audit_log: [{ action: "upload", actor: "did-1", at: "2026-08-01T00:00:00Z" }] }] };
    }
    return { ok: true, status: 200, json: async () => [], text: async () => "" };
  };
  const result = await deleteSharedFile("f1", "did-9");
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(calls.length, 4);
  assert.match(calls[0].url, /select=storage_path/);
  assert.match(calls[0].url, /\/rest\/v1\/shared_files/);
  assert.equal(calls[1].method, "DELETE");
  assert.match(calls[1].url, /\/storage\/v1\/object\/shared\//);
  assert.equal(calls[2].method, "PATCH");
  assert.match(calls[2].url, /\/rest\/v1\/shared_files/);
  const patchBody = JSON.parse(calls[2].body);
  assert.equal(patchBody.audit_log.length, 2);
  assert.equal(patchBody.audit_log[1].action, "delete");
  assert.equal(patchBody.audit_log[1].actor, "did-9");
  assert.equal(calls[3].method, "DELETE");
  assert.match(calls[3].url, /\/rest\/v1\/shared_files/);
});
