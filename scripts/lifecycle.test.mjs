import test from "node:test";
import assert from "node:assert/strict";
import {
  isLiveItem,
  liveItems,
  markDeleted,
  markRestored,
  trashedItems,
} from "../src/lib/invoice/lifecycle.ts";
import {
  applyAuditRecord,
  auditRecordOf,
  hydrateAuditRecord,
  stampItems,
  verifyItemAudit,
} from "../src/lib/invoice/auditTrail.ts";

const DELETED_AT = "2026-09-17T00:00:00.000Z";

function mkItem(id, amount = "50000") {
  return {
    id,
    batchId: "b1",
    clientId: "default",
    fileName: `${id}.pdf`,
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

// 永続化サイクル（state -> hydrate -> stamp -> 控え -> state 書き戻し）
async function persistCycle(state, records, ops = new Map()) {
  const hydrated = state.map((item) => hydrateAuditRecord(item, records));
  const stamped = await stampItems(hydrated, (item) => ops.get(item.id));
  stamped.forEach((item) => {
    const record = auditRecordOf(item);
    if (record) records.set(item.id, record);
  });
  return state.map((item) => applyAuditRecord(item, records));
}

test("isLiveItem / liveItems / trashedItems split by deletedAt", () => {
  const live = mkItem("i1");
  const trashed = { ...mkItem("i2"), deletedAt: DELETED_AT };
  assert.equal(isLiveItem(live), true);
  assert.equal(isLiveItem(trashed), false);
  assert.deepEqual(liveItems([live, trashed]).map((item) => item.id), ["i1"]);
  assert.deepEqual(trashedItems([live, trashed]).map((item) => item.id), ["i2"]);
});

test("markDeleted only touches the targeted items", () => {
  const before = [mkItem("i1"), mkItem("i2")];
  const after = markDeleted(before, ["i2"], DELETED_AT);
  assert.equal(after[0].deletedAt, undefined);
  assert.equal(after[1].deletedAt, DELETED_AT);
  assert.equal(after[1].fields.amount, before[1].fields.amount);
  assert.equal(before[1].deletedAt, undefined);
});

test("markRestored clears deletedAt and leaves live items untouched", () => {
  const trashed = { ...mkItem("i1"), deletedAt: DELETED_AT };
  const live = mkItem("i2");
  const restored = markRestored([trashed, live], ["i1", "i2"]);
  assert.equal(restored[0].deletedAt, undefined);
  assert.equal("deletedAt" in restored[0], false);
  assert.equal(restored[1], live);
});

test("delete and restore are recorded as audit events", async () => {
  const records = new Map();
  let state = [mkItem("i1")];
  state = await persistCycle(state, records);
  assert.equal(state[0].auditEvents.length, 1);

  state = markDeleted(state, ["i1"], DELETED_AT);
  state = await persistCycle(state, records, new Map([["i1", "delete"]]));
  assert.equal(state[0].deletedAt, DELETED_AT);
  assert.equal(state[0].auditEvents.length, 2);
  assert.equal(state[0].auditEvents[1].op, "delete");

  state = markRestored(state, ["i1"]);
  state = await persistCycle(state, records, new Map([["i1", "restore"]]));
  assert.equal(state[0].deletedAt, undefined);
  assert.deepEqual(state[0].auditEvents.map((event) => event.op), ["create", "delete", "restore"]);
  assert.equal(state[0].auditEvents[2].prevHash, state[0].auditEvents[1].hash);
  assert.equal((await verifyItemAudit(state[0])).valid, true);
});

test("repeated persistence of a trashed item does not add events", async () => {
  const records = new Map();
  let state = [mkItem("i1")];
  state = await persistCycle(state, records);
  state = markDeleted(state, ["i1"], DELETED_AT);
  state = await persistCycle(state, records, new Map([["i1", "delete"]]));
  assert.equal(state[0].auditEvents.length, 2);

  state = await persistCycle(state, records);
  state = await persistCycle(state, records);
  assert.equal(state[0].auditEvents.length, 2);
  assert.equal(state[0].deletedAt, DELETED_AT);
});
