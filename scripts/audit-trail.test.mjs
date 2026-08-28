import test from "node:test";
import assert from "node:assert/strict";
import { stampItem, verifyItemAudit, exportAuditCsv } from "../src/lib/invoice/auditTrail.ts";

function mkItem(amount) {
  return {
    id: "i1",
    batchId: "b1",
    clientId: "default",
    fileName: "x",
    fileType: "image",
    status: "confirmed",
    ocrText: "",
    fields: {
      direction: "income",
      amount,
      total: amount,
      subtotal: amount,
      tax: "",
      issuer: "株式会社A",
      issueDate: "2026-08-01",
      taxRate: "10%",
      docType: "invoice",
      invoiceNumber: "",
      dueDate: "",
      registrationNumber: "",
      paymentMethod: "",
      bankInfo: "",
      notes: "",
      receiptNumber: "",
      taxIncluded: "",
      category: "",
      itemName: "",
    },
    confidence: {},
    paymentStatus: "unpaid",
  };
}

test("stampItem 初回は create スタンプ", async () => {
  const stamped = await stampItem(mkItem("50000"));
  assert.ok(stamped.audit);
  assert.equal(stamped.audit.op, "create");
  assert.equal(stamped.audit.hash.length, 64);
  assert.equal(stamped.audit.prevHash, "");
});

test("内容変更時は update スタンプをチェーンで付与", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const v2 = await stampItem({ ...v1, fields: { ...v1.fields, amount: "99999" } });
  assert.equal(v2.audit.op, "update");
  assert.equal(v2.audit.prevHash, v1.audit.hash);
  assert.notEqual(v2.audit.hash, v1.audit.hash);
  assert.notEqual(v2.audit.contentHash, v1.audit.contentHash);
});

test("内容が同じなら再スタンプしない", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const again = await stampItem(v1);
  assert.equal(again, v1);
});

test("verifyItemAudit で改ざん検知", async () => {
  const stamped = await stampItem(mkItem("50000"));
  assert.equal((await verifyItemAudit(stamped)).valid, true);
  const tampered = { ...stamped, fields: { ...stamped.fields, amount: "99999" } };
  assert.equal((await verifyItemAudit(tampered)).valid, false);
});

test("exportAuditCsv はヘッダーと行を出力", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const v2 = await stampItem({ ...v1, fields: { ...v1.fields, amount: "99999" } });
  const csv = exportAuditCsv([v1, v2]);
  assert.ok(csv.includes("操作日時"));
  assert.ok(csv.includes("update"));
  assert.ok(csv.includes(v2.audit.prevHash));
});