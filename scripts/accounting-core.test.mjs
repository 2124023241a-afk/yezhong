import test from "node:test";
import assert from "node:assert/strict";
import { csvCell, amountNumber } from "../src/lib/invoice/csv.ts";
import { buildInvoiceSummary, invoiceSummaryCsv, journalPreviewRows } from "../src/lib/invoice/summary.ts";

function mkItem(issuer, amount, issueDate, direction = "income") {
  return {
    id: "i" + Math.random().toString(36).slice(2, 8),
    batchId: "b1",
    clientId: "default",
    fileName: "x",
    fileType: "image",
    status: "confirmed",
    ocrText: "",
    fields: { direction, issuer, amount, total: amount, subtotal: amount, tax: "0", issueDate, taxRate: "10%", docType: "invoice" },
    confidence: {},
  };
}

test("csvCell は式注入を中和する", () => {
  assert.ok(csvCell("=SUM(A1)").startsWith("'"));
  assert.ok(csvCell("+cmd").startsWith("'"));
  assert.ok(csvCell("@link").startsWith("'"));
  assert.ok(csvCell("-notNumber").startsWith("'"));
  assert.equal(csvCell("1000"), "1000");
});

test("csvCell はカンマ・引用符をクォートする", () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('a"b'), '"a""b"');
});

test("amountNumber は数値文字列から抽出", () => {
  assert.equal(amountNumber("1,234"), 1234);
  assert.equal(amountNumber("5000"), 5000);
  assert.equal(amountNumber(""), 0);
});

test("buildInvoiceSummary は件数を集計する", () => {
  const items = [
    mkItem("A", "10000", "2026-08-01", "income"),
    mkItem("B", "3000", "2026-08-02", "expense"),
    mkItem("C", "5000", "2026-08-03", "income"),
  ];
  const s = buildInvoiceSummary(items);
  assert.equal(s.total.count, 3);
  assert.equal(s.total.total, 18000);
});

test("invoiceSummaryCsv は月別・発行元を出力", () => {
  const s = buildInvoiceSummary([mkItem("A", "10000", "2026-08-01", "income")]);
  const csv = invoiceSummaryCsv(s);
  assert.ok(csv.includes("月別"));
  assert.ok(csv.includes("発行元"));
});

test("journalPreviewRows は借方/貸方と金額を付与", () => {
  const rows = journalPreviewRows([
    mkItem("A", "10000", "2026-08-01", "income"),
    mkItem("B", "3000", "2026-08-02", "expense"),
  ]);
  assert.equal(rows.length, 2);
  assert.equal(typeof rows[0].debitAccount, "string");
  assert.equal(rows[0].amount, 10000);
});