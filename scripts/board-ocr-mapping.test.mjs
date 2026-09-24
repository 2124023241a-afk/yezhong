import test from "node:test";
import assert from "node:assert/strict";
import {
  mapCareBillingOcr,
  mapConstructionCostOcr,
  mapLogisticsOcr,
  mapRetailOcr,
} from "../src/lib/boardOcrMapping.ts";

function result(overrides = {}) {
  const fields = {
    docType: "invoice",
    issuer: "テスト商事株式会社",
    invoiceNumber: "INV-001",
    issueDate: "2026-04-10",
    dueDate: "",
    subtotal: "10000",
    tax: "1000",
    total: "11000",
    registrationNumber: "T1234567890123",
    paymentMethod: "",
    bankInfo: "",
    notes: "",
    receiptNumber: "",
    amount: "11000",
    taxIncluded: "",
    itemName: "",
    category: "",
    direction: "expense",
    taxRate: "10%",
    ...overrides.fields,
  };
  return {
    text: overrides.text || "請求書 合計 11,000円",
    clientName: fields.issuer,
    date: fields.issueDate,
    amount: Number(fields.total || fields.amount) || 0,
    notes: fields.notes,
    fields,
    confidence: {},
    sourcePositions: {},
  };
}

test("物流OCRは運賃の明示がある場合だけ運賃へ割り当てる", () => {
  const mapped = mapLogisticsOcr(result({ text: "配送料金 合計 11,000円 荷主: 株式会社青空商店" }));
  assert.equal(mapped.kind, "fare");
  assert.equal(mapped.fare, 11000);
  assert.equal(mapped.clientName, "株式会社青空商店");
});

test("物流OCRは用途不明の請求額を運賃にしない", () => {
  const mapped = mapLogisticsOcr(result({ text: "保守サポート 月額 11,000円" }));
  assert.equal(mapped.kind, "other");
  assert.equal(mapped.fare, undefined);
  assert.match(mapped.notes, /用途を確認/);
});

test("物流OCRは燃料費と給油量を分離して読み取る", () => {
  const mapped = mapLogisticsOcr(result({ text: "軽油 20.5L 燃料費 合計 3,200円" }));
  assert.equal(mapped.kind, "fuel");
  assert.equal(mapped.fuel, 3200);
  assert.equal(mapped.fuelLiters, 20.5);
});

test("小売OCRは支払方法・税区分・明示された経費分類だけを返す", () => {
  const mapped = mapRetailOcr(result({
    text: "電気料金 領収書 クレジット支払 10% 合計 11,000円",
    fields: { docType: "receipt", paymentMethod: "クレジット支払", taxRate: "10%" },
  }));
  assert.equal(mapped.amount, 11000);
  assert.equal(mapped.payMethod, "card");
  assert.equal(mapped.category, "utility");
  assert.equal(mapped.taxRate, "10");
});

test("建設OCRは材料費を原価候補にし契約金額とは分離する", () => {
  const mapped = mapConstructionCostOcr(result({ text: "生コンクリート 材料費 請求書 合計 110,000円" }));
  assert.equal(mapped.category, "material");
  assert.equal(mapped.amount, 110000);
  assert.equal(mapped.vendor, "テスト商事株式会社");
});

test("建設OCRは用途語の近くの金額を総額より優先する", () => {
  const mapped = mapConstructionCostOcr(result({
    text: "材料費 12,000円 現場経費 3,000円 請求書 合計 110,000円",
  }));
  assert.equal(mapped.category, "material");
  assert.equal(mapped.amount, 12000);
});

test("建設OCRは用途不明の票面総額を原価金額にしない", () => {
  const mapped = mapConstructionCostOcr(result({ text: "ご請求書 合計 110,000円" }));
  assert.equal(mapped.category, "other");
  assert.equal(mapped.amount, undefined);
});

test("介護OCRは加算資料を請求書本文ではなく請求資料として分類する", () => {
  const mapped = mapCareBillingOcr(result({ text: "処遇改善加算 体制届 添付資料 令和8年4月" }));
  assert.equal(mapped.category, "addition");
  assert.equal(mapped.amount, 11000);
});

test("介護OCRは資料区分が不明な場合に票面総額を自動分類しない", () => {
  const mapped = mapCareBillingOcr(result({ text: "ご案内 合計 11,000円" }));
  assert.equal(mapped.category, "other");
  assert.equal(mapped.amount, undefined);
});
