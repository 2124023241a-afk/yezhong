import test from "node:test";
import assert from "node:assert/strict";
import { parseBankCsv, autoReconcile, buildReconcileCsv } from "../src/lib/invoice/payment.ts";
import { suggestJournal, DEFAULT_MASTER } from "../src/lib/invoice/journals.ts";
import { buildProposalHtml } from "../src/lib/proposal.ts";

function mkItem(amount, direction = "income", status = "confirmed") {
  return {
    id: "i" + Math.random().toString(36).slice(2, 8),
    batchId: "b1",
    clientId: "default",
    fileName: "x",
    fileType: "image",
    status,
    ocrText: "",
    fields: {
      direction,
      amount: String(amount),
      total: String(amount),
      subtotal: String(amount),
      issuer: "株式会社A",
      issueDate: "2026-08-01",
      taxRate: "10%",
      docType: "invoice",
    },
    confidence: {},
    paymentStatus: "unpaid",
  };
}

test("parseBankCsv は日付・金額・取引先を抽出", () => {
  const rows = parseBankCsv("2026/08/15,株式会社A,50000\n2026/08/16,株式会社B,30000\n");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].amount, 50000);
  assert.equal(rows[0].name, "株式会社A");
});

test("parseBankCsv はマイナス・非金額行を無視", () => {
  const rows = parseBankCsv("2026/08/15,出金,-5000\n備考行\n2026/08/16,入金,12000\n");
  const positives = rows.filter((r) => r.amount > 0);
  assert.equal(positives.length, 1);
  assert.equal(positives[0].amount, 12000);
});

test("autoReconcile は金額一致で未収と照合し、残りを未照合にする", () => {
  const items = [mkItem(50000), mkItem(30000)];
  const rows = [
    { date: "2026/08/15", amount: 50000, name: "A" },
    { date: "2026/08/16", amount: 99999, name: "X" },
  ];
  const { matched, unmatched } = autoReconcile(items, rows);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].amount, 50000);
  assert.equal(unmatched.length, 1);
});

test("autoReconcile は支払済みや未確認を対象外にする", () => {
  const paid = { ...mkItem(50000), paymentStatus: "paid" };
  const review = { ...mkItem(30000), status: "review" };
  const { matched } = autoReconcile([paid, review], [{ date: "2026/08/15", amount: 50000, name: "A" }]);
  assert.equal(matched.length, 0);
});

test("buildReconcileCsv neutralizes spreadsheet formulas", () => {
  const csv = buildReconcileCsv([
    { itemId: "i1", date: "2026/08/15", amount: 50000, source: "=HYPERLINK(\"https://example.test\")" },
  ]);
  assert.ok(csv.includes("'=HYPERLINK"));
});

test("suggestJournal は収入・支出の借方/貸方を提案", () => {
  const income = suggestJournal({ direction: "income", amount: 1000 }, DEFAULT_MASTER);
  assert.equal(income.debit, "売掛金");
  assert.equal(income.credit, "売上高");

  const expense = suggestJournal({ direction: "expense", amount: 500, category: "shiiire", paymentMethod: "cash" }, DEFAULT_MASTER);
  assert.equal(expense.debit, "仕入");
  assert.equal(expense.credit, "現金");
});

test("suggestJournal はユーザー編集したマスタを反映", () => {
  const master = {
    ...DEFAULT_MASTER,
    incomeDebit: "未収金",
    expenseCategories: { ...DEFAULT_MASTER.expenseCategories, travel: "旅費" },
  };
  const income = suggestJournal({ direction: "income", amount: 1000 }, master);
  assert.equal(income.debit, "未収金");
  const expense = suggestJournal({ direction: "expense", amount: 1, category: "travel", paymentMethod: "cash" }, master);
  assert.equal(expense.debit, "旅費");
});

test("buildProposalHtml は顧客タイプ別の内容を含む", () => {
  const accounting = buildProposalHtml("accounting");
  assert.ok(accounting.includes("記帳代行・税理士事務所向け"));
  assert.ok(accounting.includes("freee"));
  assert.ok(accounting.includes("選ばれる理由"));

  const care = buildProposalHtml("care");
  assert.ok(care.includes("標準では端末内に保存"));
  assert.ok(care.includes("外部連携は利用者が明示した場合のみ"));
  assert.ok(care.includes("加算"));
});
