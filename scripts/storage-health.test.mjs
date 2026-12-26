import test from "node:test";
import assert from "node:assert/strict";
import {
  computeStorageHealth,
  formatBytes,
  STORAGE_CRITICAL_RATIO,
  STORAGE_WARNING_RATIO,
  summarizeDataSafety,
} from "../src/lib/storageHealth.ts";

test("storage health: 80% 未満は正常", () => {
  assert.equal(computeStorageHealth(79, 100, true).status, "normal");
});

test("storage health: 80% 以上は警告、92% 以上は重大", () => {
  assert.equal(computeStorageHealth(STORAGE_WARNING_RATIO * 100, 100, true).status, "warning");
  assert.equal(computeStorageHealth(STORAGE_CRITICAL_RATIO * 100, 100, true).status, "critical");
});

test("storage health: API 非対応や不正値は unknown", () => {
  assert.equal(computeStorageHealth(10, 0, null).status, "unknown");
  assert.equal(computeStorageHealth(null, 100, null).status, "unknown");
  assert.equal(computeStorageHealth(10, 100, null, false).status, "unknown");
});

test("storage health: バイト数を読みやすく整形する", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1024), "1.00 KB");
  assert.equal(formatBytes(1024 * 1024 * 1.5), "1.50 MB");
});

test("data safety: normal storage without persistence is attention", () => {
  const health = computeStorageHealth(20, 100, false);
  assert.equal(summarizeDataSafety(health), "attention");
});

test("data safety: persisted normal storage is normal", () => {
  const health = computeStorageHealth(20, 100, true);
  assert.equal(summarizeDataSafety(health), "normal");
});

test("data safety: warning and critical storage are attention", () => {
  assert.equal(summarizeDataSafety(computeStorageHealth(80, 100, true)), "attention");
  assert.equal(summarizeDataSafety(computeStorageHealth(95, 100, true)), "attention");
});

test("data safety: unsupported or unknown storage is unknown", () => {
  assert.equal(summarizeDataSafety(null), "unknown");
  assert.equal(summarizeDataSafety(computeStorageHealth(null, null, null)), "unknown");
});
