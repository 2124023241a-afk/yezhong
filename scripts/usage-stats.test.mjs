// 利用実績（usageStats）の集計口径テスト
import test from "node:test";
import assert from "node:assert/strict";
import {
  correctionRate,
  correctionsPerDocument,
  importSuccessRate,
  loadUsageStats,
  recordImportUsage,
  recordUsage,
  reverseImportUsage,
} from "../src/lib/invoice/usageStats.ts";

function mockStorage() {
  const store = {};
  globalThis.localStorage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
  };
  return store;
}

test("usageStats: 旧 v1 データは書類単位の修正率を null にする", () => {
  const store = mockStorage();
  store["gyoshuai.usageStats.v1"] = JSON.stringify({
    version: 1,
    processed: 10,
    corrected: 4,
    backups: 1,
    closes: 0,
  });

  const stats = loadUsageStats();
  assert.equal(stats.correctionDocsTracked, false);
  assert.equal(stats.corrected, 4);
  assert.equal(correctionRate(stats), null);
});

test("usageStats: 修正ゼロの新規データは 0% と表示できる", () => {
  mockStorage();
  recordUsage("processed", 4);

  const stats = loadUsageStats();
  assert.equal(stats.correctionDocsTracked, true);
  assert.equal(stats.correctedDocs, 0);
  assert.equal(correctionRate(stats), 0);
});

test("usageStats: 項目修正回数と修正書類数を分けて数える", () => {
  mockStorage();
  recordUsage("processed", 2);
  recordUsage("corrected", { field: "category", firstForDocument: true });
  recordUsage("corrected", { field: "taxRate", firstForDocument: false });

  const stats = loadUsageStats();
  assert.equal(stats.corrected, 2);
  assert.equal(stats.correctedDocs, 1);
  assert.equal(stats.fieldCorrections.category, 1);
  assert.equal(stats.fieldCorrections.taxRate, 1);
  assert.equal(correctionRate(stats), 0.5);
  assert.equal(correctionsPerDocument(stats), 1);
});

test("usageStats: 一括修正は変更件数と新規修正書類数を一度に記録する", () => {
  mockStorage();
  recordUsage("processed", 3);
  recordUsage("corrected", { field: "paymentMethod", count: 3, documents: 2 });

  const stats = loadUsageStats();
  assert.equal(stats.corrected, 3);
  assert.equal(stats.correctedDocs, 2);
  assert.equal(stats.fieldCorrections.paymentMethod, 3);
  assert.equal(correctionsPerDocument(stats), 1);
});

test("usageStats: CSV 成功率は重複スキップを失敗に含めない", () => {
  mockStorage();
  assert.equal(importSuccessRate(loadUsageStats()), null);

  recordImportUsage(8, 3, 2);
  const stats = loadUsageStats();
  assert.deepEqual(stats.imports, { imported: 8, skipped: 3, failed: 2 });
  assert.equal(importSuccessRate(stats), 0.8);
});

test("usageStats: CSV 取込の取消は処理数と取込実績を同じ月から差し引く", () => {
  mockStorage();
  const at = new Date("2026-08-15T12:00:00.000Z");
  recordUsage("processed", 7, at);
  recordImportUsage(5, 2, 1, at);

  reverseImportUsage(5, 2, 1, 5, at);
  const stats = loadUsageStats();
  assert.equal(stats.processed, 2);
  assert.deepEqual(stats.imports, { imported: 0, skipped: 0, failed: 0 });
  assert.equal(stats.monthly["2026-08"].processed, 2);
  assert.deepEqual(stats.monthly["2026-08"].imports, { imported: 0, skipped: 0, failed: 0 });
});

test("usageStats: CSV 取込の取消は実績値を 0 未満にしない", () => {
  mockStorage();
  const at = new Date("2026-08-15T12:00:00.000Z");
  recordUsage("processed", 2, at);
  recordImportUsage(1, 1, 0, at);

  reverseImportUsage(9, 9, 9, 9, at);
  const stats = loadUsageStats();
  assert.equal(stats.processed, 0);
  assert.deepEqual(stats.imports, { imported: 0, skipped: 0, failed: 0 });
  assert.equal(stats.monthly["2026-08"].processed, 0);
});
