import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, parseJsonBody } from "../server/core/http-core.mjs";
import {
  boardProductMap,
  isAllowedProduct,
  processLicense,
  resolveBoardEntitlements,
  resolvePlan,
} from "../server/core/license-core.mjs";
import {
  metadataDeleteTokenHash,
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
import {
  analyticsAdminToken,
  processAnalyticsRequest,
} from "../server/core/analytics-core.mjs";
import serverApi from "../server-api.cjs";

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

test("board product mappings accept both separators and multiple product ids", () => {
  setEnv({
    CREEM_BOARD_PRODUCT_IDS:
      "construction=prod-build-a|prod-build-b,care:prod-care,unknown=prod-bad,retail=",
  });

  const map = boardProductMap();
  assert.deepEqual(map.construction, ["prod-build-a", "prod-build-b"]);
  assert.deepEqual(map.care, ["prod-care"]);
  assert.deepEqual(map.accounting, []);
  assert.deepEqual(map.retail, []);
  assert.equal("unknown" in map, false);

  assert.deepEqual(resolveBoardEntitlements({ product_id: "prod-build-b" }), [
    "construction",
  ]);
  assert.deepEqual(resolveBoardEntitlements({ product_id: "prod-care" }), ["care"]);
  assert.deepEqual(resolveBoardEntitlements({ product_id: "prod-bad" }), []);
  assert.deepEqual(resolveBoardEntitlements({ product_id: "" }), []);

  assert.equal(resolvePlan({ product_id: "prod-care" }), "board");
  assert.equal(isAllowedProduct({ product_id: "prod-build-a" }), true);
  assert.equal(isAllowedProduct({ product_id: "prod-bad" }), false);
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

test("processLicense returns board entitlements and clears them on deactivation", async () => {
  setEnv({
    CREEM_API_KEY: "secret",
    CREEM_API_BASE: "https://api.creem.test/v1",
    CREEM_BOARD_PRODUCT_IDS: "construction=prod-build,care=prod-care",
  });
  let response = {
    status: "active",
    product_id: "prod-care",
    instance: [{ id: "inst-board" }],
  };
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => response };
  };

  const activated = await processLicense({ action: "activate", key: "board-key" });
  assert.equal(activated.status, 200);
  assert.equal(activated.json.valid, true);
  assert.equal(activated.json.plan, "board");
  assert.deepEqual(activated.json.boards, ["care"]);
  assert.equal(activated.json.instanceId, "inst-board");

  response = { status: "inactive" };
  const deactivated = await processLicense({
    action: "deactivate",
    key: "board-key",
    instanceId: "inst-board",
  });
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.json.deactivated, true);
  assert.equal(deactivated.json.valid, false);
  assert.equal(deactivated.json.plan, null);
  assert.deepEqual(deactivated.json.boards, []);
  assert.deepEqual(requests[1].body, {
    key: "board-key",
    instance_id: "inst-board",
  });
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

test("processLicense validates configuration before calling Creem", async () => {
  setEnv({ CREEM_API_KEY: undefined, CREEM_PRODUCT_IDS: "prod-pro" });
  const noKey = await processLicense({ action: "activate", key: "x" });
  assert.equal(noKey.status, 503);
  assert.equal(noKey.json.error, "License service is not configured");

  setEnv({
    CREEM_API_KEY: "secret",
    CREEM_PRODUCT_IDS: undefined,
    CREEM_TOKEN_PRODUCT_IDS: undefined,
    CREEM_INVOICE_PRODUCT_IDS: undefined,
    CREEM_INVOICE_TOKEN_PRODUCT_IDS: undefined,
  });
  const noProducts = await processLicense({ action: "activate", key: "x" });
  assert.equal(noProducts.status, 503);
  assert.equal(noProducts.json.error, "License products are not configured");
});

test("isAllowedProduct rejects every product when no product ids are configured", () => {
  setEnv({
    CREEM_PRODUCT_IDS: undefined,
    CREEM_TOKEN_PRODUCT_IDS: undefined,
    CREEM_INVOICE_PRODUCT_IDS: undefined,
    CREEM_INVOICE_TOKEN_PRODUCT_IDS: undefined,
  });
  assert.equal(isAllowedProduct({ product_id: "prod-pro" }), false);
});

test("processLicense maps validate and deactivate to the correct Creem endpoints", async () => {
  setEnv({
    CREEM_API_KEY: "secret",
    CREEM_PRODUCT_IDS: "prod-pro",
    CREEM_API_BASE: "https://api.creem.test/v1",
  });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: "active",
        product_id: "prod-pro",
        instance: [{ id: "inst-1" }],
      }),
    };
  };

  const activated = await processLicense({
    action: "validate",
    key: " KEY ",
    instance: "PC-A",
  });
  assert.equal(calls[0].url, "https://api.creem.test/v1/licenses/activate");
  assert.deepEqual(calls[0].body, { key: "KEY", instance_name: "PC-A" });
  assert.equal(activated.json.valid, true);

  const validated = await processLicense({
    action: "validate",
    key: "KEY",
    instanceId: "inst-1",
  });
  assert.equal(calls[1].url, "https://api.creem.test/v1/licenses/validate");
  assert.deepEqual(calls[1].body, { key: "KEY", instance_id: "inst-1" });
  assert.equal(validated.json.valid, true);

  const deactivated = await processLicense({
    action: "deactivate",
    key: "KEY",
    instanceId: "inst-1",
  });
  assert.equal(calls[2].url, "https://api.creem.test/v1/licenses/deactivate");
  assert.deepEqual(calls[2].body, { key: "KEY", instance_id: "inst-1" });
  assert.equal(deactivated.json.valid, false);
  assert.equal(deactivated.json.deactivated, true);

  const missingInstance = await processLicense({ action: "deactivate", key: "KEY" });
  assert.equal(missingInstance.status, 400);
  assert.equal(missingInstance.json.error, "Instance ID is required");
  assert.equal(calls.length, 3);
});

test("processLicense maps provider outages and inactive keys", async () => {
  setEnv({
    CREEM_API_KEY: "secret",
    CREEM_PRODUCT_IDS: "prod-pro",
    CREEM_API_BASE: "https://api.creem.test/v1",
  });

  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ error: "provider down" }),
  });
  const providerDown = await processLicense({ action: "activate", key: "x" });
  assert.equal(providerDown.status, 502);
  assert.equal(providerDown.json.error, "provider down");

  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  const unreachable = await processLicense({ action: "activate", key: "x" });
  assert.equal(unreachable.status, 502);
  assert.equal(unreachable.json.error, "License provider is unreachable");

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: "inactive", product_id: "prod-pro" }),
  });
  const inactive = await processLicense({
    action: "validate",
    key: "x",
    instanceId: "inst-1",
  });
  assert.equal(inactive.status, 200);
  assert.equal(inactive.json.valid, false);
  assert.equal(inactive.json.activated, false);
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
  const input = {
    id: "meta-1",
    schemaVersion: 2,
    appVersion: "1.0",
    installId: "install-abc",
    deleteToken: "a".repeat(64),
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
  };
  const record = sanitizeMetadata(input);
  assert.equal(record.install_id, "install-abc");
  assert.equal(record.delete_token_hash, metadataDeleteTokenHash("install-abc", "a".repeat(64)));
  assert.equal(record.fingerprint.cells.length, 3);
  assert.equal(record.correction_fields[0], "field-a");
  assert.equal(sanitizeMetadata({ unsupported: true }), null);
  assert.equal(sanitizeMetadata({ ...input, deleteToken: undefined }), null);
});

test("metadata delete requires an install-bound delete token", async () => {
  setEnv({
    METADATA_ENABLED: "1",
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_METADATA_TABLE: "invoice_metadata",
  });
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return { ok: true, status: 204 };
  };

  const missing = await processMetadataRequest({
    method: "DELETE",
    installId: "install-abc",
  });
  assert.equal(missing.status, 401);
  assert.equal(calls, 0);

  const deleteToken = "b".repeat(64);
  let capturedUrl = "";
  globalThis.fetch = async (url) => {
    calls++;
    capturedUrl = url;
    return { ok: true, status: 204 };
  };
  const allowed = await processMetadataRequest({
    method: "DELETE",
    installId: "install-abc",
    deleteToken,
  });
  assert.equal(allowed.status, 200);
  assert.equal(calls, 1);
  assert.match(capturedUrl, /install_id=eq\.install-abc/);
  assert.match(capturedUrl, new RegExp(`delete_token_hash=eq\\.${metadataDeleteTokenHash("install-abc", deleteToken)}`));
  assert.ok(!capturedUrl.includes(deleteToken));
});

test("shared files are disabled when Supabase is not configured", async () => {
  setEnv({
    SUPABASE_URL: undefined,
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    SUPABASE_SHARED_FILES_TABLE: undefined,
    SUPABASE_SHARED_FILES_BUCKET: undefined,
    SUPABASE_SHARED_FILES_ACCESS_KEY: undefined,
  });
  assert.equal(sharedFilesConfigured(), false);
  const result = await processSharedFilesRequest({ method: "GET", body: null, query: {} });
  assert.deepEqual(result.json, { ok: true, disabled: true });
});

test("shared files require an access key in addition to Supabase configuration", () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
    SUPABASE_SHARED_FILES_ACCESS_KEY: undefined,
  });
  assert.equal(sharedFilesConfigured(), false);
  setEnv({ SUPABASE_SHARED_FILES_ACCESS_KEY: "sekrit-123" });
  assert.equal(sharedFilesConfigured(), true);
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
  const queryOnly = await processSharedFilesRequest({
    method: "GET",
    body: null,
    query: { company: "C", department: "D" },
    headers: { key: "sekrit-123" },
  });
  assert.equal(queryOnly.status, 401);
  const wrong = await processSharedFilesRequest({
    method: "GET",
    body: null,
    query: { company: "C", department: "D" },
    headers: { "x-shared-files-key": "nope" },
  });
  assert.equal(wrong.status, 401);
  assert.equal(calls, 0);
  const allowed = await processSharedFilesRequest({
    method: "GET",
    body: null,
    query: { company: "C", department: "D" },
    headers: { "X-Shared-Files-Key": "sekrit-123" },
  });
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
  const result = await downloadSharedFile("f1", "会社A", "営業部");
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.url, "https://db.supabase.test/object/sign/token");
  assert.equal(result.json.fileName, "a.pdf");
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /id=eq\.f1/);
  assert.match(calls[0].url, /company=eq\.%E4%BC%9A%E7%A4%BEA/);
  assert.match(calls[0].url, /department=eq\.%E5%96%B6%E6%A5%AD%E9%83%A8/);
});

test("shared file download does not reveal files from another tenant", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  let capturedUrl = "";
  globalThis.fetch = async (url) => {
    capturedUrl = url;
    return { ok: true, status: 200, json: async () => [], text: async () => "" };
  };
  const result = await downloadSharedFile("f1", "会社B", "総務部");
  assert.equal(result.status, 404);
  assert.match(capturedUrl, /company=eq\.%E4%BC%9A%E7%A4%BEB/);
  assert.match(capturedUrl, /department=eq\.%E7%B7%8F%E5%8B%99%E9%83%A8/);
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
  const result = await deleteSharedFile("f1", "did-9", "会社A", "営業部");
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(calls.length, 4);
  assert.match(calls[0].url, /select=storage_path/);
  assert.match(calls[0].url, /\/rest\/v1\/shared_files/);
  assert.match(calls[0].url, /company=eq\.%E4%BC%9A%E7%A4%BEA/);
  assert.match(calls[0].url, /department=eq\.%E5%96%B6%E6%A5%AD%E9%83%A8/);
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

test("shared file delete stops when no matching tenant row exists", async () => {
  setEnv({
    SUPABASE_URL: "https://db.supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_SHARED_FILES_TABLE: "shared_files",
    SUPABASE_SHARED_FILES_BUCKET: "shared",
  });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init?.method });
    return { ok: true, status: 200, json: async () => [], text: async () => "" };
  };
  const result = await deleteSharedFile("f1", "did-9", "会社B", "総務部");
  assert.equal(result.status, 404);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /company=eq\.%E4%BC%9A%E7%A4%BEB/);
  assert.match(calls[0].url, /department=eq\.%E7%B7%8F%E5%8B%99%E9%83%A8/);
});

test("analytics admin authentication only accepts request headers", async () => {
  const adminToken = "admin-token-that-is-long-enough";
  setEnv({
    ANALYTICS_ENABLED: "1",
    ANALYTICS_DATA_FILE: "missing-analytics-test.jsonl",
    ANALYTICS_ADMIN_TOKEN: adminToken,
  });
  assert.equal(
    analyticsAdminToken(new Headers({ Authorization: `Bearer ${adminToken}` })),
    adminToken
  );
  assert.equal(
    analyticsAdminToken({ "x-analytics-token": adminToken }),
    adminToken
  );
  assert.equal(
    analyticsAdminToken({ authorization: [`Bearer ${adminToken}`] }),
    adminToken
  );

  const queryOnly = await processAnalyticsRequest({
    method: "GET",
    headers: { token: adminToken },
  });
  assert.equal(queryOnly.status, 401);

  const wrongToken = await processAnalyticsRequest({
    method: "GET",
    headers: { authorization: "Bearer wrong-token" },
  });
  assert.equal(wrongToken.status, 401);

  const allowed = await processAnalyticsRequest({
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.json.ok, true);
});

test("self-hosted API config rejects weak tokens and wildcard origins", () => {
  assert.throws(() => serverApi.loadConfig({}), /API_TOKEN is required/);
  assert.throws(() => serverApi.loadConfig({ API_TOKEN: "dev-token" }), /development fallback/);
  assert.throws(() => serverApi.loadConfig({ API_TOKEN: "short" }), /at least 16 characters/);
  assert.throws(
    () => serverApi.loadConfig({ API_TOKEN: "a".repeat(32), API_ALLOWED_ORIGINS: "*" }),
    /exact origins/
  );
  const config = serverApi.loadConfig({
    API_TOKEN: "a".repeat(32),
    API_ALLOWED_ORIGINS: "https://app.example.test",
  });
  assert.equal(config.host, "127.0.0.1");
  assert.deepEqual([...config.allowedOrigins], ["https://app.example.test"]);
});

test("self-hosted API CSV neutralizes spreadsheet formulas", () => {
  const csv = serverApi.toCsv([
    { "=header": "=HYPERLINK(\"https://example.test\")", amount: "-100" },
  ]);
  assert.ok(csv.includes("'=header"));
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("-100"));
});

test("self-hosted API enforces bearer token and origin allowlist", async () => {
  const server = serverApi.createServer({
    token: "a".repeat(32),
    allowedOrigins: new Set(["https://app.example.test"]),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const unauthorized = await fetch(`${baseUrl}/api/bank/latest`);
    assert.equal(unauthorized.status, 401);

    const unauthorizedHealth = await fetch(`${baseUrl}/api/health`);
    assert.equal(unauthorizedHealth.status, 401);

    const deniedPreflight = await fetch(`${baseUrl}/api/sync`, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example.test" },
    });
    assert.equal(deniedPreflight.status, 403);
    assert.equal(deniedPreflight.headers.get("access-control-allow-origin"), null);

    const allowedPreflight = await fetch(`${baseUrl}/api/sync`, {
      method: "OPTIONS",
      headers: { Origin: "https://app.example.test" },
    });
    assert.equal(allowedPreflight.status, 204);
    assert.equal(
      allowedPreflight.headers.get("access-control-allow-origin"),
      "https://app.example.test"
    );

    const synced = await fetch(`${baseUrl}/api/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Token": "a".repeat(32) },
      body: JSON.stringify({ sales: [{ customer: "=cmd|' /C calc'!A0" }] }),
    });
    assert.equal(synced.status, 200);

    const exported = await fetch(`${baseUrl}/api/export/sales.csv`, {
      headers: { "X-API-Token": "a".repeat(32) },
    });
    assert.equal(exported.status, 200);
    assert.ok((await exported.text()).includes("'=cmd"));

    const health = await fetch(`${baseUrl}/api/health`, {
      headers: { "X-API-Token": "a".repeat(32) },
    });
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true, boards: ["sales"] });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
