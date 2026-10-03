// 帳票検証層（fieldValidation）の単体テスト
import test from "node:test";
import assert from "node:assert/strict";
import { confirmGate, validateInvoice } from "../src/lib/invoice/fieldValidation.ts";

function fields(overrides = {}) {
  return {
    docType: "invoice",
    issuer: "株式会社テスト",
    invoiceNumber: "INV-1",
    issueDate: "2026-08-10",
    dueDate: "2026-08-31",
    subtotal: "10000",
    tax: "1000",
    total: "11000",
    registrationNumber: "T1234567890123",
    ...overrides,
  };
}

test("validation: 整合の取れた帳票は ok", () => {
  const r = validateInvoice(fields(), {});
  assert.equal(r.ok, true);
  assert.equal(r.errors, 0);
});

test("validation: 合計=小計+税 の不一致を検出", () => {
  const r = validateInvoice(fields({ total: "12000" }), {});
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.field === "total" && i.level === "error"));
});

test("validation: 登録番号の形式不正を検出", () => {
  const r = validateInvoice(fields({ registrationNumber: "12345" }), {});
  assert.ok(r.issues.some((i) => i.field === "registrationNumber" && i.level === "error"));
});

test("validation: 不正な日付を検出", () => {
  const r = validateInvoice(fields({ issueDate: "2026/99/99" }), {});
  assert.ok(r.issues.some((i) => i.field === "issueDate" && i.level === "error"));
});

test("validation: 支払期限が発行日より前なら warn", () => {
  const r = validateInvoice(fields({ dueDate: "2026-08-01" }), {});
  assert.ok(r.issues.some((i) => i.field === "dueDate" && i.level === "warn"));
});

test("validation: 必須項目欠落を error", () => {
  const r = validateInvoice(fields({ issuer: "", total: "" }), {});
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.field === "issuer" && i.level === "error"));
});

test("validation: 低信頼度フィールドを warn", () => {
  const r = validateInvoice(fields(), { total: 40 });
  assert.ok(r.issues.some((i) => i.field === "total" && i.level === "warn"));
});

test("validation: 0-1形式の低信頼度も warn", () => {
  const r = validateInvoice(fields(), { total: 0.4 });
  assert.ok(r.issues.some((i) => i.field === "total" && i.level === "warn"));
});

test("validation: 明細合計と小計の不一致を warn", () => {
  const r = validateInvoice(fields(), {}, [
    { name: "A", quantity: "1", unitPrice: "1000", amount: "1000" },
    { name: "B", quantity: "1", unitPrice: "2000", amount: "2000" },
  ]);
  assert.ok(r.issues.some((i) => i.field === "subtotal" && i.level === "warn"));
});

test("validation: 先頭ゼロの金額を warn", () => {
  const r = validateInvoice(fields({ subtotal: "0001000", tax: "100", total: "1100" }), {});
  assert.ok(r.issues.some((i) => i.field === "subtotal" && i.level === "warn"));
});

test("validation: 区切り文字だけの金額を warn", () => {
  const r = validateInvoice(fields({ subtotal: ",000", tax: "", total: "" }), {});
  assert.ok(r.issues.some((i) => i.field === "subtotal" && i.level === "warn"));
});

test("validation: 他の金額があるのに0円なら warn", () => {
  const r = validateInvoice(fields({ subtotal: "0", tax: "1000", total: "11000" }), {});
  assert.ok(r.issues.some((i) => i.field === "subtotal" && i.level === "warn"));
});

test("validation: 正常な金額では不自然さ warn を出さない", () => {
  const r = validateInvoice(fields(), {});
  assert.equal(r.issues.some((i) => i.field === "subtotal" && i.level === "warn"), false);
  assert.equal(r.issues.some((i) => i.field === "tax" && i.level === "warn"), false);
  assert.equal(r.issues.some((i) => i.field === "total" && i.level === "warn"), false);
});

test("validation: 低信頼 warn は low-confidence として区別される", () => {
  const r = validateInvoice(fields(), { total: 0.4 });
  const issue = r.issues.find((i) => i.field === "total" && i.level === "warn");
  assert.equal(issue?.code, "low-confidence");
});

test("validation: 金額の不自然さ warn は low-confidence ではない", () => {
  const r = validateInvoice(fields({ subtotal: "0001000", tax: "100", total: "1100" }), {});
  const issue = r.issues.find((i) => i.field === "subtotal" && i.level === "warn");
  assert.ok(issue);
  assert.equal(issue.code, undefined);
});

test("confirmGate: 整合の取れた帳票はブロックも確認要求もしない", () => {
  const gate = confirmGate(fields(), {});
  assert.equal(gate.blocked, false);
  assert.equal(gate.needsAcknowledgement, false);
});

test("confirmGate: エラーが残る帳票はブロックする", () => {
  const gate = confirmGate(fields({ total: "12000" }), {});
  assert.equal(gate.blocked, true);
  assert.equal(gate.needsAcknowledgement, false);
  assert.ok(gate.errors > 0);
});

test("confirmGate: 要確認だけの帳票は明示同意を求める", () => {
  const gate = confirmGate(fields({ dueDate: "2026-08-01" }), {});
  assert.equal(gate.blocked, false);
  assert.equal(gate.needsAcknowledgement, true);
  assert.ok(gate.warns > 0);
});

test("confirmGate: 0-1形式の低信頼度でも明示同意を求める", () => {
  const gate = confirmGate(fields(), { total: 0.4 });
  assert.equal(gate.blocked, false);
  assert.equal(gate.needsAcknowledgement, true);
});

test("confirmGate: エラーと要確認が併存する場合はブロックを優先する", () => {
  const gate = confirmGate(fields({ total: "12000", dueDate: "2026-08-01" }), {});
  assert.equal(gate.blocked, true);
  assert.equal(gate.needsAcknowledgement, false);
});
