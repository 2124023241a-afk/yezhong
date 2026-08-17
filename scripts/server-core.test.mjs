import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, parseJsonBody } from "../server/core/http-core.mjs";
import { isAllowedProduct, processLicense, resolvePlan } from "../server/core/license-core.mjs";
import {
  processMetadataRequest,
  sanitizeMetadata,
} from "../server/core/metadata-core.mjs";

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
