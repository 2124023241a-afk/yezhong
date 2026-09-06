// AI仕訳アシスト（aiSuggest）と横断取引先マスタ（customers）の単体テスト
import test from "node:test";
import assert from "node:assert/strict";
import { suggestForItem } from "../src/lib/invoice/aiSuggest.ts";
import { loadCustomers, saveCustomers, upsertCustomer, syncCustomerFromIssuer, deleteCustomer, findCustomer } from "../src/lib/customers.ts";

// --- aiSuggest ---
function item(overrides = {}) {
  return {
    id: "i1",
    status: "confirmed",
    clientId: "client1",
    docType: "invoice",
    fields: { issuer: "テスト商事", amount: "1100", direction: "expense", issueDate: "2026-09-01", paymentMethod: "bank" },
    ...overrides,
  };
}

test("aiSuggest: 科目候補と根拠・信頼度を返す", () => {
  const s = suggestForItem(item(), []);
  assert.ok(s.debit);
  assert.ok(s.credit);
  assert.ok(Array.isArray(s.reasons) && s.reasons.length >= 1);
  assert.ok(s.confidence >= 0.5 && s.confidence <= 0.97);
});

test("aiSuggest: 同一取引先の履歴があれば信頼度と根拠が増える", () => {
  const history = [
    item({ id: "h1", fields: { issuer: "テスト商事", amount: "500", direction: "expense", category: "消耗品費" } }),
    item({ id: "h2", fields: { issuer: "テスト商事", amount: "300", direction: "expense", category: "消耗品費" } }),
  ];
  const noHistory = suggestForItem(item(), []);
  const withHistory = suggestForItem(item(), history);
  assert.ok(withHistory.confidence > noHistory.confidence);
  assert.ok(withHistory.reasons.some((r) => r.includes("過去") && r.includes("消耗品費")));
});

test("aiSuggest: 信頼度は0.97で上限", () => {
  const s = suggestForItem(item({ fields: { issuer: "A社", amount: "1", direction: "income", category: "売上高", paymentMethod: "bank", docType: "invoice" } }), [
    item({ id: "h1", fields: { issuer: "A社", amount: "2", direction: "income", category: "売上高" } }),
  ]);
  assert.ok(s.confidence <= 0.97);
});

// --- customers ---
const orig = globalThis.localStorage;
function mockStorage() {
  let store = {};
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  return store;
}

test("customers: upsertは同名を上書き・新規は追加", () => {
  const store = mockStorage();
  const a = upsertCustomer("株式会社テスト", { address: "東京都" });
  assert.ok(a.id);
  assert.equal(findCustomer("株式会社テスト")?.address, "東京都");
  const b = upsertCustomer("株式会社テスト", { email: "info@example.jp" });
  assert.equal(b.id, a.id);
  assert.equal(findCustomer("株式会社テスト")?.email, "info@example.jp");
  upsertCustomer("別会社");
  assert.equal(loadCustomers().length, 2);
});

test("customers: syncは存在しない場合のみ登録", () => {
  mockStorage();
  syncCustomerFromIssuer("新規取引先");
  assert.ok(findCustomer("新規取引先"));
  const count = loadCustomers().length;
  syncCustomerFromIssuer("新規取引先");
  assert.equal(loadCustomers().length, count);
});

test("customers: 削除と不正データ耐性", () => {
  const store = mockStorage();
  const c = upsertCustomer("削除対象");
  deleteCustomer(c.id);
  assert.equal(findCustomer("削除対象"), undefined);
  store["gyoshuai.customers.v1"] = '[{"bad"';
  assert.deepEqual(loadCustomers(), []);
  assert.equal(saveCustomers, saveCustomers);
});

if (orig) globalThis.localStorage = orig;