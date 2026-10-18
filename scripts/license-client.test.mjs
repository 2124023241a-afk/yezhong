import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    store.set(key, String(value));
  },
  removeItem: (key) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

const license = await import("../src/lib/license.ts");
const originalFetch = globalThis.fetch;

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

beforeEach(() => {
  store.clear();
  globalThis.fetch = originalFetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("license client activates a key and returns the resolved plan", async () => {
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return jsonResponse({
      activated: true,
      valid: true,
      plan: "pro",
      instanceId: "inst-1",
    });
  };

  const result = await license.activateLicense("KEY-123");

  assert.equal(captured.url, "/api/license");
  assert.equal(captured.init.method, "POST");
  assert.deepEqual(JSON.parse(captured.init.body), {
    action: "activate",
    key: "KEY-123",
    instance: "shorui-ai-web",
  });
  assert.equal(result.valid, true);
  assert.equal(result.plan, "pro");
  assert.equal(result.instanceId, "inst-1");
  assert.equal(result.error, undefined);
});

test("license client surfaces invalid-key and product-mismatch errors", async () => {
  globalThis.fetch = async () =>
    jsonResponse(
      { valid: false, error: "Invalid license key" },
      { ok: false, status: 400 }
    );
  const invalid = await license.activateLicense("BAD-KEY");
  assert.equal(invalid.valid, false);
  assert.equal(invalid.error, "Invalid license key");

  globalThis.fetch = async () =>
    jsonResponse(
      { valid: false, error: "License does not belong to this product" },
      { ok: false, status: 403 }
    );
  const mismatch = await license.activateLicense("OTHER-PRODUCT");
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.error, "License does not belong to this product");
});

test("license client handles malformed, inactive, and offline responses", async () => {
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new Error("not json");
    },
  });
  const malformed = await license.activateLicense("KEY");
  assert.equal(malformed.valid, false);
  assert.equal(malformed.error, "License service returned an invalid response");

  globalThis.fetch = async () => jsonResponse({ activated: false, valid: false });
  const inactive = await license.activateLicense("KEY");
  assert.equal(inactive.valid, false);
  assert.equal(inactive.error, "License is not active");

  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  const offline = await license.activateLicense("KEY");
  assert.equal(offline.valid, false);
  assert.equal(offline.error, "Network error while checking license");
});

test("license client validates and deactivates with the stored instance", async () => {
  const requests = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (body.action === "validate") {
      return jsonResponse({
        valid: true,
        plan: "invoice_pro",
        instanceId: "inst-2",
      });
    }
    return jsonResponse({ valid: false, deactivated: true });
  };

  const validated = await license.validateLicense("KEY-456", "inst-2");
  assert.equal(validated.valid, true);
  assert.equal(validated.plan, "invoice_pro");
  assert.equal(validated.instanceId, "inst-2");

  const deactivated = await license.deactivateLicense("KEY-456", "inst-2");
  assert.equal(deactivated.valid, true);
  assert.equal(deactivated.error, undefined);
  assert.deepEqual(requests, [
    { action: "validate", key: "KEY-456", instanceId: "inst-2" },
    { action: "deactivate", key: "KEY-456", instanceId: "inst-2" },
  ]);
});

test("license storage keeps valid plans and rejects unknown plans", () => {
  license.storeLicense("KEY-789", "inst-9");
  license.storeLicensePlan("invoice_pro");

  assert.equal(license.getStoredLicenseKey(), "KEY-789");
  assert.equal(license.getStoredInstanceId(), "inst-9");
  assert.equal(license.getStoredLicensePlan(), "invoice_pro");

  localStorage.setItem("ft-license-plan", "enterprise");
  assert.equal(license.getStoredLicensePlan(), null);
});

test("license grace expires and clearStoredLicense removes all local state", () => {
  license.storeLicense("KEY", "inst");
  license.storeLicensePlan("pro");
  license.storeLicenseGrace(Date.now() + 60_000);
  license.storeTokenBalance(50);
  license.storeInvoiceTokenBalance(25);

  assert.equal(license.hasLicenseGrace(), true);
  assert.equal(license.getStoredTokenBalance(), 50);
  assert.equal(license.getStoredInvoiceTokenBalance(), 25);

  localStorage.setItem("ft-license-grace-until", String(Date.now() - 1));
  assert.equal(license.hasLicenseGrace(), false);

  license.clearStoredLicense();
  assert.equal(license.getStoredLicenseKey(), null);
  assert.equal(license.getStoredInstanceId(), null);
  assert.equal(license.getStoredLicensePlan(), null);
  assert.equal(license.getStoredTokenBalance(), 0);
  assert.equal(license.getStoredInvoiceTokenBalance(), 0);
  assert.equal(license.hasLicenseGrace(), false);
});

test("token balances reject unsigned direct edits", () => {
  license.storeTokenBalance(50);
  assert.equal(license.getStoredTokenBalance(), 50);

  localStorage.setItem("ft-token-balance", JSON.stringify({ v: 9999, c: "invalid" }));
  assert.equal(license.getStoredTokenBalance(), 0);

  license.storeInvoiceTokenBalance(25);
  localStorage.setItem("ft-invoice-token-balance", JSON.stringify({ v: 9999, c: "invalid" }));
  assert.equal(license.getStoredInvoiceTokenBalance(), 0);
});
