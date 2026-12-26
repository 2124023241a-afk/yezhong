import test, { beforeEach } from "node:test";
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

const subscriptions = await import("../src/lib/subscriptions.ts");

const ENTITLEMENTS_KEY = "ft-board-entitlements";
const LEGACY_KEY = "ft-board-subs";

beforeEach(() => {
  store.clear();
});

test("board entitlements keep only known unique board ids", () => {
  assert.deepEqual(subscriptions.normalizeBoardEntitlements(null), []);
  assert.deepEqual(subscriptions.normalizeBoardEntitlements("care"), []);
  assert.deepEqual(
    subscriptions.normalizeBoardEntitlements([
      "care",
      "unknown",
      "care",
      42,
      "retail",
      "",
      null,
    ]),
    ["care", "retail"]
  );
});

test("board entitlements round-trip through storage", () => {
  assert.deepEqual(subscriptions.loadBoardEntitlements(), []);

  subscriptions.storeBoardEntitlements(["construction", "care", "construction"]);
  assert.equal(
    localStorage.getItem(ENTITLEMENTS_KEY),
    JSON.stringify(["construction", "care"])
  );
  assert.deepEqual(subscriptions.loadBoardEntitlements(), ["construction", "care"]);
  assert.equal(subscriptions.hasBoardAccess("care"), true);
  assert.equal(subscriptions.hasBoardAccess("retail"), false);

  subscriptions.storeBoardEntitlements([]);
  assert.equal(localStorage.getItem(ENTITLEMENTS_KEY), null);
  assert.deepEqual(subscriptions.loadBoardEntitlements(), []);
});

test("board entitlements add and remove without duplicates", () => {
  subscriptions.addBoardEntitlement("logistics");
  subscriptions.addBoardEntitlement("retail");
  subscriptions.addBoardEntitlement("logistics");
  assert.deepEqual(subscriptions.loadBoardEntitlements(), ["logistics", "retail"]);

  subscriptions.removeBoardEntitlement("logistics");
  assert.deepEqual(subscriptions.loadBoardEntitlements(), ["retail"]);

  subscriptions.clearBoardEntitlements();
  assert.deepEqual(subscriptions.loadBoardEntitlements(), []);
});

test("legacy local subscription flags never grant board access", () => {
  localStorage.setItem(LEGACY_KEY, JSON.stringify({ care: true, retail: true }));

  assert.deepEqual(subscriptions.loadBoardEntitlements(), []);
  assert.equal(subscriptions.hasBoardAccess("care"), false);
  assert.equal(localStorage.getItem(LEGACY_KEY), null);
});

test("malformed entitlement JSON is treated as no access", () => {
  localStorage.setItem(ENTITLEMENTS_KEY, "{not-json");

  assert.deepEqual(subscriptions.loadBoardEntitlements(), []);
  assert.equal(subscriptions.hasBoardAccess("accounting"), false);
});

test("clearBoardEntitlements removes both new and legacy keys", () => {
  localStorage.setItem(ENTITLEMENTS_KEY, JSON.stringify(["care"]));
  localStorage.setItem(LEGACY_KEY, JSON.stringify({ care: true }));

  subscriptions.clearBoardEntitlements();

  assert.equal(localStorage.getItem(ENTITLEMENTS_KEY), null);
  assert.equal(localStorage.getItem(LEGACY_KEY), null);
});
