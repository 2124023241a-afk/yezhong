import test from "node:test";
import assert from "node:assert/strict";
import {
  canPerformAction,
  clearOperatorProfile,
  loadOperatorProfile,
  normalizeOperatorProfile,
  operatorLabel,
  saveOperatorProfile,
} from "../src/lib/invoice/operator.ts";
import { exportAuditCsv, stampItem, verifyItemAudit } from "../src/lib/invoice/auditTrail.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    _dump: () => Object.fromEntries(map),
  };
}

function mkItem() {
  return {
    id: "op-1",
    batchId: "b1",
    clientId: "default",
    fileName: "x.pdf",
    fileType: "pdf",
    status: "review",
    ocrText: "",
    fields: {
      direction: "expense",
      amount: "1000",
      total: "1100",
      subtotal: "1000",
      tax: "100",
      issuer: "株式会社A",
      issueDate: "2026-09-01",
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

test("normalizeOperatorProfile は氏名必須・権限は既定で担当者", () => {
  assert.equal(normalizeOperatorProfile(null), null);
  assert.equal(normalizeOperatorProfile({ name: "   " }), null);
  const profile = normalizeOperatorProfile({ name: " 山田 太郎 ", role: "unknown" });
  assert.equal(profile.name, "山田 太郎");
  assert.equal(profile.role, "staff");
  assert.equal(profile.department, undefined);
  assert.ok(profile.updatedAt);
});

test("操作者プロファイルは保存・読み込み・解除できる", () => {
  const storage = memoryStorage();
  const saved = saveOperatorProfile(
    { name: "山田 太郎", department: "経理部", role: "admin" },
    storage
  );
  assert.equal(saved.role, "admin");
  const loaded = loadOperatorProfile(storage);
  assert.deepEqual(loaded, saved);
  clearOperatorProfile(storage);
  assert.equal(loadOperatorProfile(storage), null);
});

test("壊れた保存値は未設定として扱う", () => {
  const storage = memoryStorage();
  storage.setItem("ft-invoice-operator", "{not json");
  assert.equal(loadOperatorProfile(storage), null);
  storage.setItem("ft-invoice-operator", JSON.stringify({ role: "admin" }));
  assert.equal(loadOperatorProfile(storage), null);
});

test("operatorLabel は部署がある場合のみ括弧書きにする", () => {
  assert.equal(operatorLabel(null), "");
  assert.equal(operatorLabel({ name: "山田", role: "staff", updatedAt: "" }), "山田");
  assert.equal(
    operatorLabel({ name: "山田", role: "staff", department: "経理部", updatedAt: "" }),
    "山田（経理部）"
  );
});

test("破壊的操作は管理者のみ許可する", () => {
  const admin = { name: "管理者", role: "admin", updatedAt: "" };
  const staff = { name: "担当", role: "staff", updatedAt: "" };
  assert.equal(canPerformAction(admin, "purge"), true);
  assert.equal(canPerformAction(admin, "clear-all"), true);
  assert.equal(canPerformAction(admin, "backup-restore"), true);
  assert.equal(canPerformAction(staff, "purge"), false);
  assert.equal(canPerformAction(staff, "clear-all"), false);
  assert.equal(canPerformAction(staff, "backup-restore"), false);
  assert.equal(canPerformAction(null, "purge"), false);
});

test("監査イベントに操作者が記録され、検証も通る", async () => {
  const stamped = await stampItem(mkItem(), "confirm", {
    operator: "山田 太郎（経理部）",
    operatorRole: "admin",
  });
  assert.equal(stamped.audit.version, 4);
  assert.equal(stamped.audit.operator, "山田 太郎（経理部）");
  assert.equal(stamped.audit.operatorRole, "admin");
  assert.equal((await verifyItemAudit(stamped)).valid, true);
});

test("操作者を後から書き換えると検証が失敗する（ハッシュ対象）", async () => {
  const stamped = await stampItem(mkItem(), "confirm", { operator: "山田 太郎" });
  const tampered = {
    ...stamped,
    audit: { ...stamped.audit, operator: "別人" },
    auditEvents: stamped.auditEvents.map((event) => ({ ...event, operator: "別人" })),
  };
  const result = await verifyItemAudit(tampered);
  assert.equal(result.valid, false);
});

test("操作者未設定でも保存は継続する（operator 省略）", async () => {
  const stamped = await stampItem(mkItem());
  assert.equal(stamped.audit.operator, undefined);
  assert.equal((await verifyItemAudit(stamped)).valid, true);
});

test("操作履歴CSVは操作者と日本語ラベルを出力する", async () => {
  const stamped = await stampItem(mkItem(), "confirm", {
    operator: "山田 太郎",
    operatorRole: "admin",
  });
  const csv = exportAuditCsv([stamped]);
  const [header, row] = csv.trim().split("\r\n");
  assert.ok(header.includes("操作者"));
  assert.ok(header.includes("操作内容"));
  assert.ok(row.includes("山田 太郎"));
  assert.ok(row.includes("admin"));
  assert.ok(row.includes("確定"));
  assert.ok(row.includes("confirm"));
});
