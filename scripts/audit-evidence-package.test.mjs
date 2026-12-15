import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { stampItem, verifyAuditIntegrity } from "../src/lib/invoice/auditTrail.ts";
import {
  auditEvidenceMonths,
  createAuditEvidencePackage,
  selectAuditEvidenceItems,
} from "../src/lib/invoice/auditEvidencePackage.ts";
import { sha256Hex } from "../src/lib/invoice/sourceDocuments.ts";

function mkItem(id, issueDate, overrides = {}) {
  return {
    id,
    batchId: "batch-1",
    clientId: "client-1",
    fileName: `${id}.pdf`,
    fileType: "pdf",
    status: "confirmed",
    ocrText: "",
    fields: {
      docType: "invoice",
      issuer: "株式会社テスト",
      invoiceNumber: id,
      issueDate,
      dueDate: "",
      subtotal: "10000",
      tax: "1000",
      total: "11000",
      registrationNumber: "",
      paymentMethod: "振込",
      bankInfo: "",
      notes: "",
      receiptNumber: "",
      amount: "11000",
      taxIncluded: "税込",
      itemName: "コンサルティング",
      category: "売上高",
      direction: "income",
      taxRate: "10%",
    },
    confidence: {},
    ...overrides,
  };
}

test("監査証跡パッケージは月内の原票・履歴・検証結果をZIPに収録する", async () => {
  const included = await stampItem(mkItem("doc-1", "2026-09-10"));
  const missing = await stampItem(mkItem("doc-2", "2026-09-20"));
  const outside = await stampItem(mkItem("doc-3", "2026-10-01"));
  const items = [included, missing, outside];
  const target = selectAuditEvidenceItems(items, "2026-09");
  const audit = await verifyAuditIntegrity(target);
  const sourceFile = new File([new TextEncoder().encode("source-document")], "receipt.pdf", {
    type: "application/pdf",
  });
  const result = await createAuditEvidencePackage({
    clientName: "テスト商事",
    month: "2026-09",
    items,
    corrections: [
      { id: "fix-1", itemId: "doc-1", clientId: "client-1", field: "issuer", from: "旧社名", to: "新社名", at: "2026-09-11T00:00:00.000Z" },
      { id: "fix-2", itemId: "doc-3", clientId: "client-1", field: "total", from: "1", to: "2", at: "2026-10-01T00:00:00.000Z" },
    ],
    reportPdf: new Blob(["%PDF-test"], { type: "application/pdf" }),
    audit,
    operator: "経理 太郎",
    sourceFiles: new Map([["doc-1", sourceFile]]),
    generatedAt: "2026-10-03T04:05:06.000Z",
  });

  assert.equal(result.filename, "audit-evidence-2026-09-export.zip");
  assert.deepEqual(auditEvidenceMonths(items), ["2026-10", "2026-09"]);
  assert.equal(result.manifest.documentCount, 2);
  assert.equal(result.manifest.auditEventCount, 2);
  assert.equal(result.manifest.correctionCount, 1);
  assert.equal(result.manifest.auditIntegrity.valid, 2);
  assert.equal(result.manifest.auditIntegrity.invalid, 0);
  assert.equal(result.manifest.sourceDocuments.included, 1);
  assert.equal(result.manifest.sourceDocuments.missing, 1);

  const zip = await JSZip.loadAsync(result.bytes);
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  assert.ok(names.includes("README.txt"));
  assert.ok(names.includes("manifest.json"));
  assert.ok(names.includes("SHA256SUMS.txt"));
  assert.ok(names.includes("report.pdf"));
  assert.ok(names.includes("audit-events.csv"));
  assert.ok(names.includes("documents.csv"));
  assert.ok(names.includes("corrections.csv"));
  assert.ok(names.includes("documents/documents-index.csv"));
  assert.ok(names.includes("documents/MISSING.txt"));
  assert.ok(names.some((name) => name.startsWith("documents/doc-1-")));
  assert.ok(!names.some((name) => name.startsWith("documents/doc-2-")));
  assert.ok(!names.some((name) => name.startsWith("documents/doc-3-")));

  const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
  assert.equal(manifest.packageType, "audit-evidence");
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.month, "2026-09");
  assert.equal(manifest.generatedAt, "2026-10-03T04:05:06.000Z");
  assert.match(manifest.limitations.join(" "), /外部タイムスタンプ/);
  assert.match(manifest.limitations.join(" "), /JIIMA認証/);

  const sums = await zip.file("SHA256SUMS.txt").async("string");
  const sumRows = sums.trim().split(/\r?\n/);
  assert.ok(sumRows.some((row) => row.endsWith("  manifest.json")));
  assert.ok(!sumRows.some((row) => row.endsWith("  SHA256SUMS.txt")));
  for (const row of sumRows) {
    const [expected, path] = row.split("  ");
    assert.match(expected, /^[0-9a-f]{64}$/);
    const bytes = await zip.file(path).async("uint8array");
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    assert.equal(await sha256Hex(buffer), expected, path);
  }
});

test("監査証跡パッケージは不整合と原票未収録を隠さずmanifestへ記録する", async () => {
  const stamped = await stampItem(mkItem("doc-bad", "2026-08-05"));
  const tampered = { ...stamped, fields: { ...stamped.fields, total: "99999" } };
  const items = [tampered];
  const audit = await verifyAuditIntegrity(items);
  assert.equal(audit.invalid, 1);

  const result = await createAuditEvidencePackage({
    clientName: "Client / A",
    month: "2026-08",
    items,
    corrections: [],
    reportPdf: new Blob(["pdf"]),
    audit,
    operator: "未設定",
    generatedAt: "2026-09-01T00:00:00.000Z",
  });

  assert.equal(result.manifest.auditIntegrity.invalid, 1);
  assert.equal(result.manifest.sourceDocuments.missing, 1);
  assert.ok(result.manifest.auditIntegrity.issues.some((issue) => issue.includes("内容がハッシュと一致しません")));
  const zip = await JSZip.loadAsync(result.bytes);
  assert.ok(zip.file("documents/MISSING.txt"));
  const persisted = JSON.parse(await zip.file("manifest.json").async("string"));
  assert.deepEqual(persisted.auditIntegrity, audit);
});
