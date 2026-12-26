import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectBackupSnapshot,
  readBackupArraySnapshot,
  summarizeBackupSnapshot,
} from "../src/lib/backupAllCore.ts";

test("backup restore: missing extended field keeps local data", () => {
  assert.equal(readBackupArraySnapshot(undefined), null);
});

test("backup restore: malformed extended field keeps local data", () => {
  assert.equal(readBackupArraySnapshot({ id: "not-an-array" }), null);
});

test("backup restore: explicit empty array clears local data", () => {
  const restored = readBackupArraySnapshot([]);
  assert.deepEqual(restored, []);
});

test("backup restore: valid array replaces local data", () => {
  const snapshot = [{ id: "backup-1" }, { id: "backup-2" }];
  assert.equal(readBackupArraySnapshot(snapshot), snapshot);
});

function validSnapshot(overrides = {}) {
  return {
    version: 3,
    exportedAt: "2026-10-19T12:00:00.000Z",
    invoice: {
      items: [{ id: "item-1" }],
      batches: [],
      clients: [],
      templates: [],
      corrections: [],
      issuerMaster: [],
      customCategories: {},
      ...overrides.invoice,
    },
    construction: { projects: [], photos: [], logs: [], phases: [], inspections: [], costs: [], ...overrides.construction },
    care: { clients: [], records: [], checks: [], billingDocuments: [], ...overrides.care },
    logistics: { vehicles: [], trips: [], ...overrides.logistics },
    retail: { expenses: [], revenues: [], ...overrides.retail },
  };
}

test("backup validation: 復元前に件数を集計する", () => {
  const inspection = inspectBackupSnapshot(validSnapshot());
  assert.equal(inspection.ok, true);
  assert.equal(inspection.summary.totalRecords, 1);
  assert.equal(inspection.summary.boards.invoice, 1);
  assert.equal(inspection.summary.warnings.length, 1);
});

test("backup validation: 必須配列の欠落は復元前に拒否する", () => {
  const snapshot = validSnapshot();
  delete snapshot.invoice.items;
  const inspection = inspectBackupSnapshot(snapshot);
  assert.equal(inspection.ok, false);
  assert.match(inspection.issues.join("\n"), /invoice\.items/);
});

test("backup validation: v2 の未収録拡張項目は端末データ保持として扱う", () => {
  const snapshot = validSnapshot();
  snapshot.version = 2;
  delete snapshot.construction.costs;
  delete snapshot.care.billingDocuments;
  delete snapshot.retail.revenues;
  const inspection = inspectBackupSnapshot(snapshot);
  assert.equal(inspection.ok, true);
  assert.match(inspection.summary.warnings.join("\n"), /端末内に残します/);
});

test("backup validation: 原票の Base64 と記録サイズを照合する", () => {
  const valid = validSnapshot({
    invoice: {
      sourceDocuments: [{
        itemId: "item-1",
        name: "receipt.pdf",
        type: "application/pdf",
        size: 5,
        lastModified: 1,
        dataBase64: "aGVsbG8=",
      }],
    },
  });
  assert.equal(inspectBackupSnapshot(valid).ok, true);

  const invalid = validSnapshot({
    invoice: {
      sourceDocuments: [{
        itemId: "item-1",
        name: "receipt.pdf",
        type: "application/pdf",
        size: 9,
        lastModified: 1,
        dataBase64: "aGVsbG8=",
      }],
    },
  });
  const inspection = inspectBackupSnapshot(invalid);
  assert.equal(inspection.ok, false);
  assert.match(inspection.issues.join("\n"), /データサイズが一致しません/);
});

test("backup validation: 原票 ID の重複を拒否する", () => {
  const document = {
    itemId: "item-1",
    name: "receipt.pdf",
    type: "application/pdf",
    size: 5,
    lastModified: 1,
    dataBase64: "aGVsbG8=",
  };
  const inspection = inspectBackupSnapshot(validSnapshot({
    invoice: { sourceDocuments: [document, { ...document }] },
  }));
  assert.equal(inspection.ok, false);
  assert.match(inspection.issues.join("\n"), /重複/);
});

test("backup summary: 原票の合計サイズを返す", () => {
  const summary = summarizeBackupSnapshot(validSnapshot({
    invoice: {
      sourceDocuments: [{
        itemId: "item-1",
        name: "receipt.pdf",
        type: "application/pdf",
        size: 5,
        lastModified: 1,
        dataBase64: "aGVsbG8=",
      }],
    },
  }));
  assert.equal(summary.sourceDocumentCount, 1);
  assert.equal(summary.sourceDocumentBytes, 5);
});
