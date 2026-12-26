// フィールド学習（fieldLearning）の単体テスト
import test from "node:test";
import assert from "node:assert/strict";
import { recordFieldValue, getLearnedValue, getLearnedFields, clearLearned } from "../src/lib/invoice/fieldLearning.ts";

function mockStorage() {
  const store = {};
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
}

test("fieldLearning: 2回以上で最頻値を返す", () => {
  mockStorage();
  recordFieldValue("c1", "株式会社A", "category", "消耗品費");
  recordFieldValue("c1", "株式会社A", "category", "消耗品費");
  recordFieldValue("c1", "株式会社A", "category", "旅費交通費");
  const learned = getLearnedValue("c1", "株式会社A", "category");
  assert.equal(learned?.value, "消耗品費");
  assert.equal(learned?.count, 2);
});

test("fieldLearning: 1回のみは閾値未満で null", () => {
  mockStorage();
  recordFieldValue("c1", "B社", "category", "消耗品費");
  assert.equal(getLearnedValue("c1", "B社", "category"), null);
});

test("fieldLearning: クライアントごとに分離", () => {
  mockStorage();
  recordFieldValue("c1", "A社", "taxRate", "10");
  recordFieldValue("c1", "A社", "taxRate", "10");
  recordFieldValue("c2", "A社", "taxRate", "8");
  recordFieldValue("c2", "A社", "taxRate", "8");
  assert.equal(getLearnedValue("c1", "A社", "taxRate")?.value, "10");
  assert.equal(getLearnedValue("c2", "A社", "taxRate")?.value, "8");
});

test("fieldLearning: 学習対象外のフィールドは無視", () => {
  mockStorage();
  recordFieldValue("c1", "A社", "total", "1000");
  recordFieldValue("c1", "A社", "total", "1000");
  assert.equal(getLearnedValue("c1", "A社", "total"), null);
});

test("fieldLearning: 5つの学習対象項目をまとめて返す", () => {
  mockStorage();
  const expected = {
    category: "消耗品費",
    taxRate: "10%",
    paymentMethod: "クレジット",
    itemName: "事務用品",
    bankInfo: "三井住友銀行 普通 1234567",
  };
  for (const [field, value] of Object.entries(expected)) {
    recordFieldValue("c1", "A社", field, value);
    recordFieldValue("c1", "A社", field, value);
  }
  const fields = getLearnedFields("c1", "A社");
  assert.equal(fields.length, 5);
  assert.deepEqual(
    Object.fromEntries(fields.map((entry) => [entry.field, entry.value])),
    expected
  );
});

test("fieldLearning: clearLearned で消去できる", () => {
  mockStorage();
  recordFieldValue("c1", "A社", "category", "消耗品費");
  recordFieldValue("c1", "A社", "category", "消耗品費");
  clearLearned("c1", "A社");
  assert.equal(getLearnedValue("c1", "A社", "category"), null);
});
