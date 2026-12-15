// CSV 取込の重複判定・部分取込・結果レポートのテスト
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildImportPreflight,
  IMPORT_UNDO_WINDOW_MS,
  importReportCsv,
  inspectImportUndo,
  parseCsvText,
} from "../src/lib/invoice/importers.ts";

const HEADER = "日付,取引先,金額,勘定科目,摘要";

test("importers: 既存帳簿と一致する行は existing としてスキップする", () => {
  const csv = [
    HEADER,
    "2026-10-01,株式会社A,1100,消耗品費,事務用品",
  ].join("\n");
  const preflight = buildImportPreflight(csv, [{
    id: "existing-1",
    fields: {
      issuer: "株式会社A",
      issueDate: "2026-10-01",
      category: "消耗品費",
      total: "1100",
      notes: "事務用品",
    },
  }]);

  assert.equal(preflight.rows.length, 0);
  assert.equal(preflight.duplicates.length, 1);
  assert.equal(preflight.duplicates[0].reason, "existing");
  assert.equal(preflight.duplicates[0].matchedItemId, "existing-1");
});

test("importers: CSV 内の同一行は file として後続行だけをスキップする", () => {
  const csv = [
    HEADER,
    "2026-10-02,株式会社B,2200,通信費,回線利用料",
    "2026-10-02,株式会社B,2200,通信費,回線利用料",
  ].join("\n");
  const preflight = buildImportPreflight(csv, []);

  assert.deepEqual(preflight.rows.map((row) => row.row), [2]);
  assert.equal(preflight.duplicates.length, 1);
  assert.equal(preflight.duplicates[0].row, 3);
  assert.equal(preflight.duplicates[0].reason, "file");
});

test("importers: エラー行を除いて部分取込し、レポートを元の行順で返す", () => {
  const csv = [
    HEADER,
    "2026-10-01,株式会社A,1100,消耗品費,事務用品",
    "2026-10-02,株式会社B,2200,通信費,回線利用料",
    "2026-10-03,株式会社C,not-a-number,消耗品費,不正な金額",
    "2026-10-02,株式会社B,2200,通信費,回線利用料",
    "2026-10-04,株式会社A,1100,消耗品費,既存分",
  ].join("\n");
  const preflight = buildImportPreflight(csv, [{
    id: "existing-2",
    fields: {
      issuer: "株式会社A",
      issueDate: "2026-10-04",
      category: "消耗品費",
      total: "1100",
      notes: "既存分",
    },
  }]);

  assert.equal(preflight.rows.length, 2);
  assert.equal(preflight.failedRows.length, 1);
  assert.equal(preflight.failedRows[0].row, 4);
  assert.equal(preflight.duplicates.length, 2);

  const report = parseCsvText(importReportCsv(preflight, true));
  assert.deepEqual(report.slice(1).map((row) => Number(row[1])), [2, 3, 4, 5, 6]);
  assert.deepEqual(report.slice(1).map((row) => row[0]), ["取込済み", "取込済み", "エラー", "スキップ", "スキップ"]);
  assert.equal(report[4][6], "CSV内の重複");
  assert.equal(report[5][6], "既存の帳簿と重複");
});

function undoFixture(id = "inv-1") {
  return {
    id,
    batchId: "batch-1",
    clientId: "client-1",
    fileName: "CSV: 株式会社A",
    fileType: "image",
    status: "confirmed",
    ocrText: "",
    fields: {
      docType: "invoice",
      direction: "expense",
      taxRate: "10",
      issuer: "株式会社A",
      invoiceNumber: "",
      issueDate: "2026-10-01",
      dueDate: "",
      subtotal: "",
      tax: "",
      total: "1100",
      registrationNumber: "",
      paymentMethod: "",
      bankInfo: "",
      category: "消耗品費",
      notes: "事務用品",
    },
    confidence: {},
    paymentStatus: "unpaid",
    createdAt: "2026-10-19T00:00:00.000Z",
  };
}

function undoHandle(overrides = {}) {
  return {
    token: "undo-1",
    itemIds: ["inv-1"],
    batchId: "batch-1",
    createdBatch: true,
    importedAt: "2026-10-19T00:00:00.000Z",
    ...overrides,
  };
}

const undoBatch = {
  id: "batch-1",
  name: "CSV取込",
  clientId: "client-1",
  status: "done",
  createdAt: "2026-10-19T00:00:00.000Z",
  updatedAt: "2026-10-19T00:00:00.000Z",
  itemIds: ["inv-1"],
};

test("importers: 未編集の取込は監査スタンプが増えても取り消せる", () => {
  const imported = undoFixture();
  const current = {
    ...undoFixture(),
    audit: { id: "audit-1", at: "2026-10-19T00:01:00.000Z" },
  };
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [current], [undoBatch], new Date("2026-10-19T00:05:00.000Z")),
    { ok: true }
  );
});

test("importers: 取込後に編集・入金・重複判断が入った記録は保護する", () => {
  const imported = undoFixture();
  const edited = { ...undoFixture(), fields: { ...undoFixture().fields, notes: "追記" } };
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [edited], [undoBatch], new Date("2026-10-19T00:05:00.000Z")),
    { ok: false, reason: "protected" }
  );

  const paid = { ...undoFixture(), paymentStatus: "paid", paidDate: "2026-10-19" };
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [paid], [undoBatch], new Date("2026-10-19T00:05:00.000Z")),
    { ok: false, reason: "protected" }
  );

  const decided = { ...undoFixture(), duplicateDecisions: [{ kind: "distinct", matchedItemId: "inv-2", reason: "amount", resolvedAt: "2026-10-19T00:02:00.000Z" }] };
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [decided], [undoBatch], new Date("2026-10-19T00:05:00.000Z")),
    { ok: false, reason: "protected" }
  );
});

test("importers: 取消可能時間を過ぎた取込は expired を返す", () => {
  const imported = undoFixture();
  const now = new Date(Date.parse(undoHandle().importedAt) + IMPORT_UNDO_WINDOW_MS + 1);
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [undoFixture()], [undoBatch], now),
    { ok: false, reason: "expired" }
  );
});

test("importers: 記録・批次が見つからない取込は unavailable を返す", () => {
  const imported = undoFixture();
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [], [undoBatch], new Date("2026-10-19T00:05:00.000Z")),
    { ok: false, reason: "unavailable" }
  );
  assert.deepEqual(
    inspectImportUndo(undoHandle(), [imported], [undoFixture()], [], new Date("2026-10-19T00:05:00.000Z")),
    { ok: false, reason: "unavailable" }
  );
});
