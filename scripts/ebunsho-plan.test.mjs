import test from "node:test";
import assert from "node:assert/strict";
import { planSourceDocuments } from "../src/lib/invoice/sourceDocuments.ts";

const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

function mkItem(id, overrides = {}) {
  return {
    id,
    batchId: "b1",
    clientId: "default",
    fileName: `${id}.pdf`,
    fileType: "pdf",
    status: "confirmed",
    ocrText: "",
    fields: { issuer: "株式会社A", issueDate: "2026-08-01" },
    confidence: {},
    ...overrides,
  };
}

test("planSourceDocuments はセッション内の原票をハッシュ付きで収録する", async () => {
  const file = new File([new TextEncoder().encode("abc")], "receipt 2026.pdf", { type: "application/pdf" });
  const plan = await planSourceDocuments([mkItem("i1")], new Map([["i1", file]]));
  assert.equal(plan.entries[0].status, "included");
  assert.equal(plan.entries[0].hash, ABC_SHA256);
  assert.equal(plan.entries[0].path, "documents/i1-receipt-2026.pdf");
  assert.equal(plan.missingReport, "");
  assert.ok(plan.indexCsv.includes("included"));
  assert.ok(plan.indexCsv.includes("receipt 2026.pdf"));
  assert.ok(plan.indexCsv.includes(ABC_SHA256));
});

test("planSourceDocuments は原票が無い場合に missing として明示する", async () => {
  const plan = await planSourceDocuments([mkItem("i2", { sourceFileHash: "deadbeef" })]);
  assert.equal(plan.entries[0].status, "missing");
  assert.equal(plan.entries[0].path, "");
  assert.equal(plan.entries[0].hash, "deadbeef");
  assert.ok(plan.missingReport.includes("i2"));
  assert.ok(plan.missingReport.includes("株式会社A"));
  assert.ok(plan.indexCsv.includes("missing"));
});

test("planSourceDocuments neutralizes spreadsheet formulas in the index CSV", async () => {
  const file = new File([new TextEncoder().encode("abc")], "=HYPERLINK(\"https://example.test\")", {
    type: "application/pdf",
  });
  const plan = await planSourceDocuments([mkItem("@SUM(A1:A2)")], new Map([["@SUM(A1:A2)", file]]));
  assert.ok(plan.indexCsv.includes("'@SUM(A1:A2)"));
  assert.ok(plan.indexCsv.includes("'=HYPERLINK"));
});
