import test from "node:test";
import assert from "node:assert/strict";
import {
  auditContentKey,
  auditStableContentKey,
  auditsContentEqual,
  prepareLoadedAuditItem,
  stampItem,
  stampItems,
  verifyItemAudit,
  exportAuditCsv,
  AUDIT_OP_LABELS,
  auditRecordOf,
  hydrateAuditRecord,
  applyAuditRecord,
  collectAuditEvents,
} from "../src/lib/invoice/auditTrail.ts";
import { parseBackup, sanitizeBackup, serializeBackup } from "../src/lib/invoice/backup.ts";
import { createHash } from "node:crypto";

const sha256Hex = (text) => createHash("sha256").update(text).digest("hex");

function legacyEvent(base, version, overrides = {}) {
  const contentHash = sha256Hex(auditContentKey(base));
  const prevHash = overrides.prevHash || "";
  const op = overrides.op || "create";
  const ts = overrides.ts || "2026-01-01T00:00:00.000Z";
  const operator = overrides.operator || "";
  const operatorRole = overrides.operatorRole || "";
  const hash = version === 3
    ? sha256Hex(`${contentHash}|${prevHash}|${op}|${ts}|${operator}|${operatorRole}`)
    : version === 2
      ? sha256Hex(`${contentHash}|${prevHash}|${op}|${ts}`)
      : sha256Hex(`${contentHash}|${prevHash}`);
  return {
    contentHash,
    prevHash,
    op,
    ts,
    hash,
    ...(version > 1 ? { version } : {}),
    ...(operator ? { operator } : {}),
    ...(operatorRole ? { operatorRole } : {}),
  };
}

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

test("collectAuditEvents flattens documents and sorts chronologically", async () => {
  const a1 = await stampItem(mkItem("50000"));
  const a2 = await stampItem({ ...a1, fields: { ...a1.fields, amount: "99999" } }, "update");
  const b1 = await stampItem({
    ...mkItem("70000"),
    id: "i2",
    auditEvents: undefined,
    audit: undefined,
  });
  // 時刻を明示して、文書順ではなくイベント時刻順に並ぶことを検証する。
  const events = collectAuditEvents([
    { ...a2, auditEvents: a2.auditEvents.map((event, index) => ({ ...event, ts: index === 0 ? "2026-08-01T00:00:00.000Z" : "2026-08-03T00:00:00.000Z" })) },
    { ...b1, audit: { ...b1.audit, ts: "2026-08-02T00:00:00.000Z" }, auditEvents: [{ ...b1.audit, ts: "2026-08-02T00:00:00.000Z" }] },
  ]);
  assert.equal(events.length, 3);
  assert.deepEqual(events.map(({ event }) => event.ts), [
    "2026-08-01T00:00:00.000Z",
    "2026-08-02T00:00:00.000Z",
    "2026-08-03T00:00:00.000Z",
  ]);
  assert.deepEqual(events.map(({ item }) => item.id), ["i1", "i2", "i1"]);
});

test("exportAuditCsv neutralizes spreadsheet formulas", async () => {
  const stamped = await stampItem(mkItem("50000"));
  const source = {
    ...stamped,
    fields: { ...stamped.fields, issuer: "=HYPERLINK(\"https://example.test\")" },
    auditEvents: stamped.auditEvents.map((event) => ({
      ...event,
      operator: "+cmd|' /C calc'!A0",
    })),
  };
  const csv = exportAuditCsv([source]);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("'+cmd|' /C calc'!A0"));
});

test("audit events are appended as a chronological chain", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const v2 = await stampItem({ ...v1, status: "review", fields: { ...v1.fields, amount: "99999" } });
  const v3 = await stampItem({ ...v2, status: "confirmed" }, "confirm");
  assert.equal(v3.auditEvents.length, 3);
  assert.deepEqual(v3.auditEvents.map((event) => event.op), ["create", "update", "confirm"]);
  assert.equal(v3.auditEvents[1].prevHash, v3.auditEvents[0].hash);
  assert.equal(v3.auditEvents[2].prevHash, v3.auditEvents[1].hash);
  const csv = exportAuditCsv([v3]);
  assert.equal(csv.trim().split("\r\n").length, 4);
  assert.ok(csv.includes("confirm"));
});

test("audit verification detects tampered event metadata", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const v2 = await stampItem({ ...v1, fields: { ...v1.fields, amount: "99999" } }, "update");
  const tampered = {
    ...v2,
    auditEvents: v2.auditEvents.map((event, index) => index === 1 ? { ...event, op: "delete" } : event),
  };
  const result = await verifyItemAudit(tampered);
  assert.equal(result.valid, false);
});

test("legacy v1 スタンプ（version 未設定）も検証でき、再スタンプで引き継がれる", async () => {
  const base = mkItem("50000");
  const contentHash = sha256Hex(auditContentKey(base));
  const legacy = {
    hash: sha256Hex(contentHash + "|"),
    prevHash: "",
    contentHash,
    ts: "2026-01-01T00:00:00.000Z",
    op: "create",
  };
  const item = { ...base, audit: legacy };
  assert.equal((await verifyItemAudit(item)).valid, true);

  const restamped = await stampItem({ ...item, fields: { ...item.fields, amount: "60000" } });
  assert.equal(restamped.auditEvents.length, 2);
  assert.equal(restamped.auditEvents[0].version, 1);
  assert.equal(restamped.auditEvents[1].prevHash, legacy.hash);
  assert.equal(restamped.audit.version, 4);
  assert.equal((await verifyItemAudit(restamped)).valid, true);
});

test("legacy v1 / v2 / v3 event hashes remain verifiable", async () => {
  for (const version of [1, 2, 3]) {
    const base = mkItem(String(50000 + version));
    const event = legacyEvent(base, version, {
      operator: version === 3 ? "経理 太郎" : "",
      operatorRole: version === 3 ? "admin" : "",
    });
    const item = { ...base, audit: event, auditEvents: [event] };
    assert.equal((await verifyItemAudit(item)).valid, true, `v${version}`);
  }
});

test("legacy reload baseline ignores runtime-only metadata and keeps one event", async () => {
  const base = mkItem("50000");
  // v3 当時の保存処理はプレビュー URL とファイルメタデータも内容キーに含めていた。
  // 再起動後はこれらが変わるため、旧イベントの内容ハッシュだけでは一致しない。
  const historicallyPersisted = {
    ...base,
    previewDataUrl: "blob:https://example.test/old-runtime-only",
    sourceFileSize: 2,
    sourceFileMime: "image/png",
  };
  const event = legacyEvent(historicallyPersisted, 3);
  const persisted = { ...historicallyPersisted, audit: event, auditEvents: [event] };
  const reloaded = {
    ...persisted,
    previewDataUrl: "blob:https://example.test/runtime-only",
    sourceFileSize: 3,
    sourceFileMime: "application/pdf",
  };

  assert.equal(auditsContentEqual(base, reloaded), true);
  assert.equal((await verifyItemAudit(reloaded)).valid, false);

  const prepared = await prepareLoadedAuditItem(reloaded);
  const restamped = await stampItem(prepared);
  assert.equal(restamped, prepared);
  assert.equal(restamped.auditEvents.length, 1);
  assert.equal(restamped.auditEvents[0], event);
  assert.equal((await verifyItemAudit(restamped)).valid, true);
});

test("source file hash is audited and changed exactly once with attach-source", async () => {
  const original = { ...mkItem("50000"), sourceFileHash: "a".repeat(64) };
  const created = await stampItem(original);
  assert.equal(created.audit.sourceFileHash, original.sourceFileHash);
  assert.equal(auditStableContentKey(created), auditStableContentKey(original));

  const withNewSource = { ...created, sourceFileHash: "b".repeat(64) };
  assert.notEqual(auditStableContentKey(withNewSource), auditStableContentKey(created));
  const attached = await stampItem(
    withNewSource,
    "attach-source",
    { force: true },
  );
  assert.equal(attached.auditEvents.length, 2);
  assert.equal(attached.auditEvents[1].op, "attach-source");
  assert.equal(attached.auditEvents[1].sourceFileHash, "b".repeat(64));
  assert.equal(attached.auditEvents[1].prevHash, created.audit.hash);
  assert.equal(AUDIT_OP_LABELS["attach-source"], "原票補録");
  assert.equal((await verifyItemAudit(attached)).valid, true);
});

// 永続化サイクル（state -> hydrate -> stamp -> 控え -> state 書き戻し）を再現する。
async function persistCycle(state, records) {
  const hydrated = state.map((item) => hydrateAuditRecord(item, records));
  const stamped = await stampItems(hydrated);
  stamped.forEach((item) => {
    const record = auditRecordOf(item);
    if (record) records.set(item.id, record);
  });
  const dirty = stamped.some((item, index) => item !== state[index]);
  const nextState = state.map((item) => applyAuditRecord(item, records));
  return { dirty, nextState, stamped };
}

test("repeated persistence without edits keeps one event per change", async () => {
  const records = new Map();
  let state = [mkItem("50000")];
  const dirtyFlags = [];
  for (let i = 0; i < 3; i += 1) {
    const run = await persistCycle(state, records);
    dirtyFlags.push(run.dirty);
    state = run.nextState;
  }
  assert.deepEqual(dirtyFlags, [true, false, false]);
  assert.equal(state[0].auditEvents.length, 1);
  assert.equal(state[0].auditEvents[0].op, "create");
  assert.equal((await verifyItemAudit(state[0])).valid, true);
});

test("each edit appends exactly one event and the chain stays verifiable", async () => {
  const records = new Map();
  let state = [mkItem("50000")];
  let run = await persistCycle(state, records);
  state = run.nextState;
  assert.equal(state[0].auditEvents.length, 1);

  state = state.map((item) => ({ ...item, fields: { ...item.fields, amount: "99999" } }));
  run = await persistCycle(state, records);
  state = run.nextState;
  assert.equal(state[0].auditEvents.length, 2);
  assert.equal(state[0].auditEvents[1].prevHash, state[0].auditEvents[0].hash);
  assert.equal((await verifyItemAudit(state[0])).valid, true);

  run = await persistCycle(state, records);
  state = run.nextState;
  assert.equal(state[0].auditEvents.length, 2);
});

test("hydrate continues the chain when the in-memory item lost audit metadata", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const records = new Map([[v1.id, auditRecordOf(v1)]]);
  const editedWithoutAudit = mkItem("99999");
  const hydrated = hydrateAuditRecord(editedWithoutAudit, records);
  const stamped = await stampItem(hydrated, "update");
  assert.equal(stamped.auditEvents.length, 2);
  assert.equal(stamped.auditEvents[1].prevHash, v1.audit.hash);
  assert.equal((await verifyItemAudit(stamped)).valid, true);
});

test("applyAuditRecord does not clobber an item edited while saving", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const records = new Map([[v1.id, auditRecordOf(v1)]]);
  const concurrentlyEdited = mkItem("99999");
  const applied = applyAuditRecord(concurrentlyEdited, records);
  assert.equal(applied, concurrentlyEdited);
  assert.equal(applied.audit, undefined);
});

test("forced stamp records an operation without a content change", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const restored = await stampItem(v1, "backup-restore", { force: true });
  assert.equal(restored.auditEvents.length, 2);
  assert.equal(restored.auditEvents[1].op, "backup-restore");
  assert.equal(restored.auditEvents[1].prevHash, v1.audit.hash);
  assert.equal((await verifyItemAudit(restored)).valid, true);
});

test("export operations are appended to the audit chain with Japanese labels", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const exported = await stampItem(v1, "export-csv", { force: true });
  const csv = exportAuditCsv([exported]);

  assert.equal(exported.auditEvents.length, 2);
  assert.equal(exported.auditEvents[1].op, "export-csv");
  assert.equal(exported.auditEvents[1].contentHash, v1.audit.contentHash);
  assert.equal((await verifyItemAudit(exported)).valid, true);
  assert.equal(AUDIT_OP_LABELS["export-csv"], "CSV出力");
  assert.equal(AUDIT_OP_LABELS["export-excel"], "Excel出力");
  assert.equal(AUDIT_OP_LABELS["export-pdf"], "PDF出力");
  assert.equal(AUDIT_OP_LABELS["export-ebunsho"], "電子帳簿等保存パック出力");
  assert.equal(AUDIT_OP_LABELS.print, "印刷");
  assert.ok(csv.includes("CSV出力"));
});

test("backup round-trip preserves the audit chain", async () => {
  const v1 = await stampItem(mkItem("50000"));
  const v2 = await stampItem({ ...v1, fields: { ...v1.fields, amount: "99999" } }, "update");
  const backup = {
    schemaVersion: 1,
    exportedAt: "2026-09-17T00:00:00.000Z",
    clients: [],
    batches: [],
    items: [v2],
    templates: [],
    corrections: [],
    issuerMaster: [],
    customCategories: {},
  };
  const parsed = parseBackup(serializeBackup(backup));
  assert.ok(parsed);
  const sanitized = sanitizeBackup(parsed);
  const restored = sanitized.items[0];
  assert.equal(restored.auditEvents.length, 2);
  assert.equal(restored.audit.hash, v2.audit.hash);
  assert.equal((await verifyItemAudit(restored)).valid, true);
});
