import test from "node:test";
import assert from "node:assert/strict";
import { isMonthLocked, loadLockedMonths, saveLockedMonths } from "../src/lib/invoice/localDb.ts";

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}
import {
  subtotalFromTotal,
  taxFromSubtotal,
  totalFromSubtotal,
  validateRegistrationNumber,
} from "../src/lib/invoice/validators.ts";
import {
  csvCell,
  invoiceCsv,
  invoiceFreeeCsv,
  invoiceKintoneCsv,
  invoiceMoneyForwardCsv,
  invoiceYayoiCsv,
} from "../src/lib/invoice/csv.ts";
import {
  computeChecksum,
  parseBackup,
  sanitizeBackup,
  serializeBackup,
} from "../src/lib/invoice/backup.ts";
import { sanitizeMetadataPayload } from "../src/lib/invoice/metadata-shared.ts";
import {
  matchRegistrationNumbers,
  parseRegistrationList,
} from "../src/lib/invoice/registrationLookup.ts";
import {
  invoiceQuotaBlocked,
  invoiceQuotaMode,
} from "../src/lib/invoice/quota.ts";
import {
  invoiceBatchSizeLimit,
  isInvoiceFileSupported,
  isInvoiceFileWithinLimit,
} from "../src/lib/invoice/upload.ts";
import {
  consumeProQuota,
  freshProUsage,
  isProTrialActive,
  proQuotaRemaining,
} from "../src/lib/proQuota.ts";
import { DEFAULT_OCR_LANGS, joinOcrLangs } from "../src/lib/ocr.ts";
import {
  batchMemoryOverLimit,
  estimateBatchMemoryMB,
  imageTooLarge,
} from "../src/lib/imageGuard.ts";
import { applyTemplate, EMPTY_INVOICE_FIELDS, extractDetailRows, extractFields, extractTaxBreakdown, matchTemplate, parseAmountText, parseDateText, reconcileAmounts } from "../src/lib/invoice/extractors.ts";
import {
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackup,
} from "../src/lib/invoice/backupCrypto.ts";
import {
  buildDuplicateMap,
  buildLedgerRows,
  findDuplicateCandidates,
  itemQualityStats,
  ledgerCsv,
  ledgerCsvWithClient,
  monthlyCloseCsv,
  ledgerTotals,
  TEMPLATE_HINT_FIELDS,
  unpaidSchedule,
  unpaidScheduleCsv,
} from "../src/lib/invoice/ledger.ts";
import {
  applyIssuerProfile,
  deleteIssuerProfile,
  findIssuerProfile,
  profileFromItem,
  upsertIssuerProfile,
} from "../src/lib/invoice/issuerMaster.ts";
import {
  addCategoryForClient,
  mergeCategoryOptions,
  removeCategoryForClient,
} from "../src/lib/invoice/categoryMaster.ts";
import { sanitizeCssValue } from "../src/lib/css.ts";
import {
  buildInvoiceSummary,
  invoiceSummaryCsv,
  journalPreviewRows,
} from "../src/lib/invoice/summary.ts";
import {
  draftCsv,
  draftTotals,
  draftsConsolidatedCsv,
  dueDateForPaymentTerm,
  duplicateDraft,
  emailTemplate,
  emptyDraft,
  invoiceChecklist,
  applyCompanyProfile,
  applyClientEntry,
  companyProfileFromDraft,
  convertDraft,
  DOC_TYPE_LABELS,
  draftTaxBreakdown,
  loadCompanyProfile,
  loadClientEntries,
  nextInvoiceNumber,
  loadStoredDrafts,
  formatInvoiceNumber,
  inferMaxSequence,
  loadNumberingConfig,
  serializeNumberingConfig,
  loadNumberingCounters,
  serializeNumberingCounters,
  parseDraft,
  parseDraftCsv,
  removeClientEntry,
  removeStoredDraft,
  rowAmounts,
  serializeClientEntries,
  serializeCompanyProfile,
  serializeDraft,
  upsertClientEntry,
  upsertStoredDraft,
} from "../src/lib/invoice/creator.ts";
import {
  parseCsvText,
  parseInvoiceCsvToItems,
  validateInvoiceCsv,
} from "../src/lib/invoice/importers.ts";
import { INDUSTRY_TEMPLATES } from "../src/lib/invoice/creator.ts";

function makeItem(overrides = {}) {
  return {
    id: "item-1",
    batchId: "batch-1",
    clientId: "client-1",
    fileName: "請求書_2026.png",
    fileType: "image",
    status: "review",
    ocrText: "",
    fields: {
      docType: "invoice",
      issuer: "株式会社テスト商事",
      invoiceNumber: "INV-2026-0001",
      receiptNumber: "",
      issueDate: "2026-08-01",
      dueDate: "2026-08-31",
      subtotal: "100000",
      tax: "10000",
      total: "110000",
      registrationNumber: "T1234567890123",
      paymentMethod: "振込",
      bankInfo: "みずほ銀行",
      notes: "備考",
      amount: "",
      taxIncluded: "税込",
      itemName: "",
    },
    confidence: {},
    ...overrides,
  };
}

test("registration number format validation", () => {
  assert.equal(validateRegistrationNumber("T1234567890123").status, "valid");
  assert.equal(validateRegistrationNumber("T123").status, "invalid");
  assert.equal(validateRegistrationNumber("t１２３４５６７８９０１２３").status, "valid");
  assert.equal(validateRegistrationNumber("").status, "empty");
});

test("tax amount helpers round consistently", () => {
  assert.equal(taxFromSubtotal(100000, 10), 10000);
  assert.equal(totalFromSubtotal(100000, 10), 110000);
  assert.equal(subtotalFromTotal(110000, 10), 100000);
  assert.equal(totalFromSubtotal(333, 8), 359.64);
});

test("invoice CSV includes BOM-ready escaping and CRLF rows", () => {
  const item = makeItem({ fields: { ...makeItem().fields, notes: '注: "確認", 行1' } });
  const csv = invoiceCsv([item]);
  assert.ok(csv.startsWith("種別,発行元"));
  assert.ok(csv.includes('"注: ""確認"", 行1"'));
  assert.ok(csv.includes("\r\n"));
});

test("freee CSV uses journal-style headers and slash dates", () => {
  const csv = invoiceFreeeCsv([makeItem()]);
  assert.ok(csv.startsWith("収支区分,取引日,決済日,取引先,勘定科目,税区分,金額,税額,備考"));
  assert.ok(csv.includes("2026/08/01,2026/08/31,株式会社テスト商事,売上高,10%,100000,10000"));
  const categorized = invoiceFreeeCsv([makeItem({ fields: { ...makeItem().fields, category: "仕入高" } })]);
  assert.ok(categorized.includes("株式会社テスト商事,仕入高,10%"));
  const receiptDefault = invoiceFreeeCsv([makeItem({ fields: { ...makeItem().fields, docType: "receipt" } })]);
  assert.ok(receiptDefault.includes("支出,"));
  const expense = invoiceFreeeCsv([makeItem({
    fields: {
      ...makeItem().fields,
      docType: "receipt",
      direction: "expense",
      taxRate: "8%",
      category: "消耗品費",
      subtotal: "",
      total: "1100",
      amount: "1100",
      tax: "88",
    },
  })]);
  assert.ok(expense.includes("支出,2026/08/01,2026/08/31,株式会社テスト商事,消耗品費,8%,1100,88"));
});

test("Money Forward CSV keeps debit and credit balanced", () => {
  const csv = invoiceMoneyForwardCsv([makeItem()]);
  assert.ok(csv.startsWith("取引No,取引日,借方勘定科目,借方補助科目,借方金額(円),貸方勘定科目,貸方補助科目,貸方金額(円),摘要"));
  const row = csv.split("\r\n")[1].split(",");
  assert.equal(row[4], "110000");
  assert.equal(row[7], "110000");
  assert.ok(row[5] === "売上高");
  const expenseCsv = invoiceMoneyForwardCsv([makeItem({
    fields: {
      ...makeItem().fields,
      docType: "receipt",
      direction: "expense",
      category: "消耗品費",
      subtotal: "",
      total: "1100",
      amount: "1100",
    },
  })]);
  const expenseRow = expenseCsv.split("\r\n")[1].split(",");
  assert.equal(expenseRow[2], "消耗品費");
  assert.equal(expenseRow[5], "現金");
});

test("kintone CSV includes field-name and data-type rows", () => {
  const csv = invoiceKintoneCsv([makeItem()]);
  assert.ok(csv.startsWith("種別,発行元,請求書番号,発行日,支払期限"));
  const rows = csv.split("\r\n");
  assert.equal(rows[1], "*,*,*,*,*,NUMBER,NUMBER,NUMBER,*,*");
  assert.ok(rows[2].includes("株式会社テスト商事"));
});

test("Yayoi CSV keeps journal headers and balanced amounts", () => {
  const csv = invoiceYayoiCsv([makeItem()]);
  assert.ok(csv.startsWith("日付,借方科目,借方補助科目,借方金額,貸方科目,貸方補助科目,貸方金額,摘要"));
  const row = csv.split("\r\n")[1].split(",");
  assert.equal(row[3], "110000");
  assert.equal(row[6], "110000");
  const expenseCsv = invoiceYayoiCsv([makeItem({
    fields: {
      ...makeItem().fields,
      docType: "receipt",
      direction: "expense",
      category: "消耗品費",
      subtotal: "",
      total: "1100",
      amount: "1100",
    },
  })]);
  const expenseRow = expenseCsv.split("\r\n")[1].split(",");
  assert.equal(expenseRow[1], "消耗品費");
  assert.equal(expenseRow[4], "現金");
});

test("metadata sanitizer rejects business fields and accepts fingerprints only", () => {
  const valid = sanitizeMetadataPayload({
    id: "m1",
    schemaVersion: 1,
    appVersion: "invoice-phase2",
    installId: "install-1",
    createdAt: "2026-08-11T00:00:00.000Z",
    fingerprint: { pageWidth: 1240, pageHeight: 1754, blockCount: 12, cells: [1, 2], hasStamp: true },
    correctionFields: ["issueDate"],
    formatChanges: ["date"],
    industry: "建設業",
  });
  assert.ok(valid);
  assert.equal(valid.correctionFields[0], "issueDate");

  const rejected = sanitizeMetadataPayload({
    ...valid,
    issuer: "株式会社テスト商事",
    amount: "110000",
  });
  assert.equal(rejected, null);
});

test("csvCell quotes commas and double quotes", () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("plain"), "plain");
});

test("csvCell neutralizes spreadsheet formula prefixes", () => {
  assert.equal(csvCell("=HYPERLINK()"), "'=HYPERLINK()");
  assert.equal(csvCell("+1+1"), "'+1+1");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("-danger"), "'-danger");
  assert.equal(csvCell("-123"), "-123");
  assert.equal(csvCell("100000"), "100000");
});

test("NTA CSV lookup matches valid registration numbers locally", () => {
  const list = parseRegistrationList("T1234567890123,株式会社テスト\nT9999999999999\n");
  assert.equal(list.size, 2);
  const result = matchRegistrationNumbers(
    [
      { id: "a", registrationNumber: "T1234567890123" },
      { id: "b", registrationNumber: "T123" },
      { id: "c", registrationNumber: "T0000000000000" },
    ],
    list
  );
  assert.equal(result.registered, 1);
  assert.equal(result.notFound, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.itemResults.a, "registered");
  assert.equal(result.itemResults.c, "not_found");
});

test("invoice quota stops free and token batches when exhausted", () => {
  assert.equal(invoiceQuotaMode(false, false), "free");
  assert.equal(invoiceQuotaMode(false, true), "tokens");
  assert.equal(invoiceQuotaMode(true, true), "unlimited");
  assert.equal(invoiceQuotaBlocked("free", 0, 0), true);
  assert.equal(invoiceQuotaBlocked("free", 1, 0), false);
  assert.equal(invoiceQuotaBlocked("tokens", 3, 0), true);
  assert.equal(invoiceQuotaBlocked("tokens", 3, 1), false);
  assert.equal(invoiceQuotaBlocked("unlimited", 0, 0), false);
});

test("invoice upload helpers validate type, size, and batch limit", () => {
  assert.equal(isInvoiceFileSupported({ name: "請求書.pdf", type: "application/pdf", size: 10 }), true);
  assert.equal(isInvoiceFileSupported({ name: "scan.PNG", type: "", size: 10 }), true);
  assert.equal(isInvoiceFileSupported({ name: "notes.txt", type: "text/plain", size: 10 }), false);
  assert.equal(isInvoiceFileWithinLimit({ size: 20 * 1024 * 1024 }, 20 * 1024 * 1024), true);
  assert.equal(isInvoiceFileWithinLimit({ size: 20 * 1024 * 1024 + 1 }, 20 * 1024 * 1024), false);
  assert.equal(isInvoiceFileWithinLimit({ size: 0 }, 20 * 1024 * 1024), false);
  assert.equal(invoiceBatchSizeLimit(false), 50);
  assert.equal(invoiceBatchSizeLimit(true), 200);
});

test("invoice backup round-trips valid JSON and rejects malformed files", () => {
  const backup = {
    schemaVersion: 1,
    exportedAt: "2026-08-12T00:00:00.000Z",
    clients: [{ id: "default" }],
    batches: [],
    items: [],
    templates: [],
    corrections: [],
    issuerMaster: [],
  };
  const restored = parseBackup(serializeBackup(backup));
  assert.equal(restored?.clients.length, 1);
  assert.equal(restored?.issuerMaster.length, 0);
  assert.equal(parseBackup("{bad json"), null);
  assert.equal(parseBackup(JSON.stringify({ schemaVersion: 2, clients: [], batches: [], items: [], templates: [], corrections: [] })), null);
});

test("invoice backup checksum rejects tampered payloads", () => {
  const backup = {
    schemaVersion: 1,
    exportedAt: "2026-08-12T00:00:00.000Z",
    clients: [{ id: "default", name: "テスト企業" }],
    batches: [],
    items: [],
    templates: [],
    corrections: [],
    issuerMaster: [],
  };
  const serialized = serializeBackup(backup);
  const parsed = JSON.parse(serialized);
  assert.equal(typeof parsed.checksum, "string");
  assert.ok(parsed.checksum.length > 0);
  // Tamper with data but keep the original checksum -> must be rejected.
  parsed.clients[0].name = "改ざん";
  assert.equal(parseBackup(JSON.stringify(parsed, null, 2)), null);
  // Valid backup still parses.
  assert.ok(parseBackup(serialized));
});

test("invoice backup sanitizer drops malformed records", () => {
  const backup = {
    schemaVersion: 1,
    exportedAt: "2026-08-12T00:00:00.000Z",
    clients: [
      { id: "client-1", name: "顧客A" },
      { id: "", name: "bad" },
      { name: "missing-id" },
    ],
    batches: [
      { id: "batch-1", clientId: "client-1", name: "2026年8月分", status: "review", itemIds: [] },
      { id: "bad", clientId: "client-1", name: "bad-status", status: "weird" },
    ],
    items: [
      makeItem({ id: "item-1" }),
      { id: "bad", clientId: "client-1", fileName: "x.png", fileType: "image", status: "review", fields: null, confidence: {} },
      { id: "", clientId: "client-1", fileName: "x.png", fileType: "image", status: "review", fields: {}, confidence: {} },
    ],
    templates: [
      { id: "tpl-1", clientId: "client-1", name: "A社", fingerprint: {}, fieldMapping: {} },
      { id: "bad", clientId: "client-1", name: "B社", fingerprint: null, fieldMapping: {} },
    ],
    corrections: [
      { id: "fix-1", itemId: "item-1", field: "issueDate", from: "", to: "2026-08-01", at: "2026-08-12T00:00:00.000Z" },
      { id: "", itemId: "item-1", field: "issueDate", from: "", to: "", at: "" },
    ],
    issuerMaster: [
      { issuer: "A社", clientId: "client-1", count: 2, lastSeen: "2026-08-12T00:00:00.000Z", paymentMethod: "振込" },
      { issuer: "B社", count: "bad" },
    ],
    customCategories: {
      "client-1": ["消耗品費", "", 123],
      "client-2": "bad",
    },
  };
  const sanitized = sanitizeBackup(backup);
  assert.equal(sanitized.clients.length, 1);
  assert.equal(sanitized.batches.length, 1);
  assert.equal(sanitized.items.length, 1);
  assert.equal(sanitized.templates.length, 1);
  assert.equal(sanitized.corrections.length, 1);
  assert.equal(sanitized.issuerMaster.length, 1);
  assert.deepEqual(sanitized.customCategories, { "client-1": ["消耗品費"] });
});

test("pro quota counts only on successful conversion", () => {
  const start = Date.now();
  let usage = freshProUsage(start);
  assert.equal(isProTrialActive(freshProUsage(0), 7), false);
  assert.equal(isProTrialActive(usage, 7, start + 1000), true);
  assert.equal(isProTrialActive(usage, 7, start + 8 * 24 * 60 * 60 * 1000), false);
  assert.equal(proQuotaRemaining(usage, 3, new Date()), 3);

  const first = consumeProQuota(usage, 3, new Date());
  assert.equal(first.allowed, true);
  assert.equal(first.usage.count, 1);
  const second = consumeProQuota(first.usage, 3, new Date());
  assert.equal(second.allowed, true);
  const third = consumeProQuota(second.usage, 3, new Date());
  assert.equal(third.allowed, true);
  const fourth = consumeProQuota(third.usage, 3, new Date());
  assert.equal(fourth.allowed, false);
  assert.equal(fourth.usage.count, 3);
  assert.equal(proQuotaRemaining(third.usage, 3, new Date()), 0);
});

test("pro quota resets on a new day", () => {
  const old = {
    date: new Date(2026, 7, 13).toDateString(),
    count: 3,
    firstUse: Date.now(),
  };
  const today = new Date(2026, 7, 14);
  assert.equal(proQuotaRemaining(old, 3, today), 3);
  const result = consumeProQuota(old, 3, today);
  assert.equal(result.allowed, true);
  assert.equal(result.usage.date, today.toDateString());
  assert.equal(result.usage.count, 1);
});

test("OCR languages default to Japanese and join on demand", () => {
  assert.equal(DEFAULT_OCR_LANGS, "jpn");
  assert.equal(joinOcrLangs([]), "jpn");
  assert.equal(joinOcrLangs(["jpn"]), "jpn");
  assert.equal(joinOcrLangs(["jpn", "eng"]), "jpn+eng");
  assert.equal(joinOcrLangs(["eng", "jpn", "eng", "chi_sim"]), "eng+jpn+chi_sim");
});

test("image guard blocks oversized images and huge batches", () => {
  assert.equal(imageTooLarge(4000, 3000), false);
  assert.equal(imageTooLarge(10001, 1000), true);
  assert.equal(imageTooLarge(8000, 8000), true);
  assert.equal(imageTooLarge(0, 100), true);
  const manyLarge = Array.from({ length: 30 }, () => ({ width: 5000, height: 4000 }));
  assert.equal(estimateBatchMemoryMB(manyLarge) > 1500, true);
  assert.equal(batchMemoryOverLimit(manyLarge), true);
  assert.equal(batchMemoryOverLimit([{ width: 2000, height: 1000 }]), false);
});

test("template match explains why a template did not apply", () => {
  const base = {
    pageWidth: 1240,
    pageHeight: 1754,
    pageCount: 1,
    blockCount: 6,
    cells: [0, 1, 2, 3, 4, 5],
    hasStamp: true,
  };
  const makeTemplate = (fingerprint) => ({
    id: "tpl-1",
    name: "テスト企業",
    clientId: "default",
    createdAt: "",
    updatedAt: "",
    fingerprint,
    fieldMapping: {},
  });
  assert.deepEqual(matchTemplate(base, []).reasons, ["noTemplates"]);
  assert.ok(matchTemplate(base, [makeTemplate({ ...base, pageWidth: 900 })]).reasons.includes("size"));
  assert.ok(matchTemplate(base, [makeTemplate({ ...base, pageCount: 2 })]).reasons.includes("pageCount"));
  assert.ok(matchTemplate(base, [makeTemplate({ ...base, cells: [100, 101, 102] })]).reasons.includes("layout"));
  const matched = matchTemplate(base, [makeTemplate(base)]);
  assert.ok(matched.match && matched.match.score >= 0.55);
  assert.equal(matched.reasons.length, 0);
});

test("CSS sanitizer blocks exfiltration and expression payloads", () => {
  assert.equal(sanitizeCssValue("color:red;font-size:14px"), "color:red;font-size:14px");
  assert.equal(sanitizeCssValue("background:url(https://evil.example/x)"), "");
  assert.equal(sanitizeCssValue("@import url(x)"), "");
  assert.equal(sanitizeCssValue("width:expression(alert(1))"), "");
  assert.equal(sanitizeCssValue("behavior:url(x.htc)"), "");
});

test("invoice summary groups by month, issuer, and doc type", () => {
  const base = makeItem().fields;
  const items = [
    makeItem({ fields: { ...base, docType: "invoice", issuer: "A社", issueDate: "2026-08-01", subtotal: "2000", tax: "200", total: "2200" } }),
    makeItem({ fields: { ...base, docType: "invoice", issuer: "B社", issueDate: "2026-08-15", subtotal: "1000", tax: "100", total: "1100" } }),
    makeItem({ fields: { ...base, docType: "receipt", issuer: "C社", issueDate: "2026-07-20", subtotal: "500", tax: "0", total: "500" } }),
  ];
  const summary = buildInvoiceSummary(items);
  assert.equal(summary.total.count, 3);
  assert.equal(summary.total.subtotal, 3500);
  assert.equal(summary.total.tax, 300);
  assert.equal(summary.total.total, 3800);
  assert.deepEqual(summary.byMonth.map((entry) => entry.key), ["2026-07", "2026-08"]);
  assert.deepEqual(summary.byIssuer.map((entry) => entry.issuer), ["A社", "B社", "C社"]);
  assert.ok(summary.byDocType.some((entry) => entry.key === "請求書"));

  const csv = invoiceSummaryCsv(summary);
  assert.ok(csv.includes("区分"));
  assert.ok(csv.includes("合計"));

  const journal = journalPreviewRows(items);
  assert.equal(journal[0].debitAccount, "売掛金");
  assert.equal(journal[2].debitAccount, "現金");
  assert.equal(journal[0].creditAccount, "売上高");
});

test("invoice creator totals and draft round-trip", () => {
  const draft = emptyDraft();
  draft.rows = [
    { itemName: "A", quantity: 2, unitPrice: 1000, taxRate: 10 },
    { itemName: "B", quantity: 1, unitPrice: 500, taxRate: 10 },
  ];
  assert.deepEqual(rowAmounts(draft.rows[0]), { subtotal: 2000, tax: 200, total: 2200 });
  const totals = draftTotals(draft);
  assert.equal(totals.subtotal, 2500);
  assert.equal(totals.tax, 250);
  assert.equal(totals.total, 2750);
  const parsed = parseDraft(serializeDraft(draft));
  assert.ok(parsed);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.docType, "invoice");
  assert.equal(parseDraft("{bad"), null);
});

test("invoice creator draft store and CSV round-trip", () => {
  const draft = emptyDraft();
  draft.rows = [{ itemName: "コンサル", quantity: 1, unitPrice: 50000, taxRate: 10 }];
  const id = "draft-1";
  let list = upsertStoredDraft([], id, draft, "A社請求書");
  assert.equal(list.length, 1);
  list = upsertStoredDraft(list, id, { ...draft, notes: "追記" }, "A社請求書");
  assert.equal(list[0].draft.notes, "追記");
  assert.equal(duplicateDraft(draft).rows.length, 1);
  list = removeStoredDraft(list, id);
  assert.equal(list.length, 0);
  const stored = loadStoredDrafts(JSON.stringify([{ id, name: "A", updatedAt: "", draft }]));
  assert.equal(stored.length, 1);
  assert.equal(loadStoredDrafts("{bad").length, 0);

  const csv = draftCsv(draft);
  assert.ok(csv.includes("品名"));
  assert.ok(csv.includes("合計"));
  const parsedRows = parseDraftCsv("品名,数量,単価,税率\nA,2,1000,10\nB,1,500,10");
  assert.equal(parsedRows.length, 2);
  assert.equal(parsedRows[0].itemName, "A");
  assert.equal(parsedRows[1].unitPrice, 500);
  assert.equal(parseDraftCsv("bad").length, 0);
});

test("invoice checklist flags missing qualified invoice fields", () => {
  const draft = emptyDraft();
  draft.issuer = "";
  draft.registrationNumber = "";
  draft.clientName = "";
  draft.issueDate = "";
  draft.rows = [{ itemName: "", quantity: 0, unitPrice: 0, taxRate: 0 }];
  const checks = invoiceChecklist(draft);
  assert.equal(checks.length, 7);
  assert.ok(checks.every((item) => !item.ok));
});

test("company profile saves, loads, and applies cleanly", () => {
  const draft = emptyDraft();
  draft.issuer = "株式会社サンプル商事";
  draft.registrationNumber = "T1234567890123";
  draft.bankInfo = "みずほ銀行 東京支店";
  draft.paymentMethod = "振込";
  draft.notes = "締め切りは月末";
  const profile = companyProfileFromDraft(draft);
  assert.equal(loadCompanyProfile(serializeCompanyProfile(profile))?.issuer, "株式会社サンプル商事");
  assert.equal(loadCompanyProfile("{bad"), null);
  const next = applyCompanyProfile(emptyDraft(), profile);
  assert.equal(next.issuer, profile.issuer);
  assert.equal(next.registrationNumber, profile.registrationNumber);
  assert.equal(next.bankInfo, profile.bankInfo);
  assert.equal(next.notes, profile.notes);
  assert.equal(applyCompanyProfile(emptyDraft(), null).issuer, "");
});

test("invoice numbering continues from the latest number for the current year", () => {
  const now = new Date(2026, 7, 17);
  const draft = (invoiceNumber) => ({ ...emptyDraft(), invoiceNumber });
  assert.equal(nextInvoiceNumber([], now), "INV-2026-0001");
  assert.equal(
    nextInvoiceNumber([{ id: "a", name: "A", updatedAt: "", draft: draft("INV-2026-0007") }], now),
    "INV-2026-0008"
  );
  assert.equal(
    nextInvoiceNumber(
      [
        { id: "a", name: "A", updatedAt: "", draft: draft("R7-0001") },
        { id: "b", name: "B", updatedAt: "", draft: draft("INV-2025-0100") },
        { id: "c", name: "C", updatedAt: "", draft: draft("INV-2026-0003") },
      ],
      now
    ),
    "INV-2026-0004"
  );
});

test("tax breakdown groups rows by rate and sorts high to low", () => {
  const draft = emptyDraft();
  draft.rows = [
    { itemName: "A", quantity: 2, unitPrice: 1000, taxRate: 10 },
    { itemName: "B", quantity: 1, unitPrice: 500, taxRate: 8 },
    { itemName: "C", quantity: 1, unitPrice: 1000, taxRate: 10 },
  ];
  const buckets = draftTaxBreakdown(draft);
  assert.deepEqual(buckets.map((bucket) => bucket.rate), [10, 8]);
  assert.equal(buckets[0].subtotal, 3000);
  assert.equal(buckets[0].tax, 300);
  assert.equal(buckets[1].subtotal, 500);
  assert.equal(buckets[1].tax, 40);
});

test("client master stores, applies, and removes entries", () => {
  const list = upsertClientEntry([], {
    id: "c1",
    name: "株式会社サンプルクライアント",
    address: "東京都千代田区",
    updatedAt: "",
  });
  assert.equal(loadClientEntries(serializeClientEntries(list)).length, 1);
  assert.equal(loadClientEntries("{bad").length, 0);
  const draft = applyClientEntry(emptyDraft(), list[0]);
  assert.equal(draft.clientName, "株式会社サンプルクライアント");
  assert.equal(draft.clientAddress, "東京都千代田区");
  const updated = upsertClientEntry(list, {
    id: "c1",
    name: "株式会社サンプルクライアント",
    address: "東京都港区",
    updatedAt: "",
  });
  assert.equal(updated.length, 1);
  assert.equal(updated[0].address, "東京都港区");
  assert.equal(removeClientEntry(updated, "c1").length, 0);
});

test("payment terms compute due dates from issue date", () => {
  assert.equal(dueDateForPaymentTerm("2026-08-17", "end_next_month"), "2026-09-30");
  assert.equal(dueDateForPaymentTerm("2026-08-17", "15th_next_month"), "2026-09-15");
  assert.equal(dueDateForPaymentTerm("2026-08-17", "same_month_end"), "2026-08-31");
  assert.equal(dueDateForPaymentTerm("2024-01-15", "end_next_month"), "2024-02-29");
  assert.equal(dueDateForPaymentTerm("bad-date", "end_next_month"), "");
  assert.equal(dueDateForPaymentTerm("2026-08-17", "custom"), "");
});

test("consolidated CSV exports every draft with draft-level columns", () => {
  const draftA = emptyDraft();
  draftA.clientName = "株式会社サンプルクライアント";
  draftA.invoiceNumber = "INV-2026-0001";
  draftA.issueDate = "2026-08-17";
  draftA.dueDate = "2026-09-30";
  draftA.rows = [
    { itemName: "A", quantity: 2, unitPrice: 1000, taxRate: 10 },
    { itemName: "B", quantity: 1, unitPrice: 500, taxRate: 8 },
  ];
  const draftB = emptyDraft();
  draftB.clientName = "株式会社サンプル商事";
  draftB.rows = [];
  const csv = draftsConsolidatedCsv([
    { id: "a", name: "8月分", updatedAt: "", draft: draftA },
    { id: "b", name: "9月分", updatedAt: "", draft: draftB },
  ]);
  assert.ok(csv.startsWith("請求書名,請求先"));
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 4);
  assert.ok(lines[1].includes("INV-2026-0001"));
  assert.ok(lines[1].includes("2,1000,10,2000,200,2200"));
  assert.ok(lines[3].includes("9月分"));
});

test("invoice checklist passes a complete invoice", () => {
  const draft = emptyDraft();
  draft.issuer = "株式会社サンプル商事";
  draft.registrationNumber = "T1234567890123";
  draft.clientName = "株式会社サンプルクライアント";
  draft.invoiceNumber = "INV-2026-0001";
  draft.rows = [{ itemName: "システム導入支援", quantity: 1, unitPrice: 100000, taxRate: 10 }];
  const checks = invoiceChecklist(draft);
  assert.ok(checks.every((item) => item.ok));
});

test("creator supports quotation and delivery document types", () => {
  const quotation = { ...emptyDraft(), docType: "quotation" };
  const delivery = { ...emptyDraft(), docType: "delivery" };
  assert.equal(parseDraft(serializeDraft(quotation))?.docType, "quotation");
  assert.equal(parseDraft(serializeDraft(delivery))?.docType, "delivery");
  assert.equal(DOC_TYPE_LABELS.invoice, "請求書");
  assert.equal(DOC_TYPE_LABELS.receipt, "領収書");
  assert.equal(DOC_TYPE_LABELS.quotation, "見積書");
  assert.equal(DOC_TYPE_LABELS.delivery, "納品書");
  const converted = convertDraft(quotation, "invoice");
  assert.equal(converted.docType, "invoice");
  assert.deepEqual(converted.rows, quotation.rows);
});

test("invoice checklist is skipped for non-invoice documents", () => {
  assert.equal(invoiceChecklist({ ...emptyDraft(), docType: "quotation" }).length, 0);
  assert.equal(invoiceChecklist({ ...emptyDraft(), docType: "delivery" }).length, 0);
  assert.equal(invoiceChecklist({ ...emptyDraft(), docType: "receipt" }).length, 0);
});

test("creator workflow status resets on duplicate and convert", () => {
  const draft = emptyDraft();
  draft.sentAt = "2026-08-18T00:00:00.000Z";
  draft.paidAt = "2026-08-18T00:00:00.000Z";
  assert.equal(duplicateDraft(draft).sentAt, undefined);
  assert.equal(duplicateDraft(draft).paidAt, undefined);
  assert.equal(convertDraft(draft, "receipt").sentAt, undefined);
  assert.equal(convertDraft(draft, "receipt").paidAt, undefined);
  const csv = draftsConsolidatedCsv([
    { id: "a", name: "8月分", updatedAt: "", draft },
    { id: "b", name: "9月分", updatedAt: "", draft: emptyDraft() },
  ]);
  assert.ok(csv.includes("送付状況"));
  assert.ok(csv.includes("入金状況"));
  assert.ok(csv.includes("送付済み"));
  assert.ok(csv.includes("入金済み"));
  assert.ok(csv.includes("未送付"));
  assert.ok(csv.includes("未入金"));
});

test("email template includes document type and client", () => {
  const draft = emptyDraft();
  draft.issuer = "株式会社サンプル商事";
  draft.clientName = "株式会社サンプルクライアント";
  draft.invoiceNumber = "INV-2026-0001";
  draft.rows = [{ itemName: "システム導入支援", quantity: 1, unitPrice: 100000, taxRate: 10 }];
  const mail = emailTemplate(draft);
  assert.ok(mail.subject.includes("請求書"));
  assert.ok(mail.subject.includes("株式会社サンプルクライアント"));
  assert.ok(mail.body.includes("ご確認"));
  assert.ok(mail.body.includes("110,000 円"));
  const quotation = emailTemplate({ ...draft, docType: "quotation" });
  assert.ok(quotation.subject.includes("見積書"));
});

test("ledger duplicate detection finds same number and same amount", () => {
  const base = makeItem().fields;
  const a = makeItem({ id: "a", fields: { ...base, issuer: "A社", invoiceNumber: "INV-001", total: "11000", issueDate: "2026-08-01" } });
  const b = makeItem({ id: "b", fields: { ...base, issuer: "A社", invoiceNumber: "INV-001", total: "11000", issueDate: "2026-08-02" } });
  const c = makeItem({ id: "c", fields: { ...base, issuer: "B社", invoiceNumber: "INV-002", total: "11000", issueDate: "2026-08-03" } });

  const numberMatches = findDuplicateCandidates(b, [a, c]);
  assert.ok(numberMatches.some((match) => match.reason === "number" && match.itemId === "a"));
  assert.equal(numberMatches.some((match) => match.reason === "number" && match.itemId === "c"), false);

  const d = makeItem({ id: "d", fields: { ...base, issuer: "B社", invoiceNumber: "", total: "11000", issueDate: "2026-08-04" } });
  const amountMatches = findDuplicateCandidates(d, [c]);
  assert.equal(amountMatches.length, 1);
  assert.equal(amountMatches[0].reason, "amount");

  const queued = makeItem({ id: "q", status: "queued", fields: { ...base, issuer: "A社", invoiceNumber: "INV-001", total: "11000" } });
  assert.equal(findDuplicateCandidates(b, [queued]).length, 0);
});

test("ledger rows sort, flag duplicates, and export CSV", () => {
  const base = makeItem().fields;
  const items = [
    makeItem({ id: "late", fields: { ...base, docType: "receipt", issuer: "C社", invoiceNumber: "", receiptNumber: "R-9", issueDate: "2026-09-01", amount: "500", total: "", subtotal: "" } }),
    makeItem({ id: "first", paymentStatus: "paid", fields: { ...base, docType: "invoice", issuer: "A社", invoiceNumber: "INV-001", issueDate: "2026-08-01", total: "11000", category: "外注費" } }),
    makeItem({ id: "dup", fields: { ...base, docType: "invoice", issuer: "A社", invoiceNumber: "INV-001", issueDate: "2026-08-02", total: "11000" } }),
  ];
  const duplicateMap = buildDuplicateMap(items);
  const rows = buildLedgerRows(items, duplicateMap, []);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].date, "2026-09-01");
  assert.ok(rows.find((row) => row.id === "dup").duplicateReasons.includes("number"));

  const csv = ledgerCsv(rows);
  assert.ok(csv.startsWith("日付,種別"));
  assert.ok(csv.includes("INV-001"));
  assert.ok(csv.includes("同一番号"));
  assert.ok(csv.includes("R-9"));
  assert.ok(csv.includes("入金済み"));
  assert.ok(csv.includes("未入金"));
  assert.ok(csv.includes("勘定科目"));
  assert.ok(csv.includes("外注費"));

  const totals = ledgerTotals(rows);
  assert.equal(totals.count, 3);
  assert.equal(totals.total, 22500);
  assert.equal(totals.unpaidTotal, 11500);
  assert.equal(rows.find((row) => row.id === "first").paymentStatus, "paid");
  assert.equal(rows.find((row) => row.id === "first").avgConfidence, 0);
  assert.equal(rows.find((row) => row.id === "first").category, "外注費");
});

test("unpaid schedule groups unpaid documents by month and issuer", () => {
  const base = makeItem().fields;
  const items = [
    makeItem({ id: "a", fields: { ...base, issuer: "A社", total: "11000", issueDate: "2026-08-01" } }),
    makeItem({ id: "b", paymentStatus: "paid", fields: { ...base, issuer: "A社", total: "11000", issueDate: "2026-08-05" } }),
    makeItem({ id: "c", fields: { ...base, issuer: "B社", total: "5000", issueDate: "2026-08-10" } }),
    makeItem({ id: "d", fields: { ...base, issuer: "A社", total: "2000", issueDate: "2026-09-01" } }),
  ];
  const duplicateMap = buildDuplicateMap(items);
  const rows = buildLedgerRows(items, duplicateMap, []);
  const schedule = unpaidSchedule(rows);
  assert.equal(schedule.length, 3);
  assert.equal(schedule.find((row) => row.period === "2026-08" && row.issuer === "A社")?.total, 11000);
  assert.equal(schedule.find((row) => row.period === "2026-08" && row.issuer === "A社")?.count, 1);
  assert.equal(schedule.find((row) => row.period === "2026-09")?.total, 2000);
  const csv = unpaidScheduleCsv(schedule);
  assert.ok(csv.startsWith("期間,発行元"));
  assert.ok(csv.includes("2026-08,A社,1,11000"));
});

test("item quality stats report average and low confidence", () => {
  const stats = itemQualityStats({ issuer: 90, total: 50, tax: 0 });
  assert.equal(stats.avg, 70);
  assert.equal(stats.lowCount, 1);
  assert.equal(itemQualityStats({}).avg, 0);
  assert.equal(itemQualityStats({}).lowCount, 0);
});

test("category master adds, removes, and merges custom categories", () => {
  let map = addCategoryForClient({}, "client-1", " 消耗品費 ");
  map = addCategoryForClient(map, "client-1", "消耗品費");
  assert.deepEqual(map["client-1"], ["消耗品費"]);
  map = addCategoryForClient(map, "client-1", "通信費");
  assert.deepEqual(map["client-1"], ["消耗品費", "通信費"]);
  map = removeCategoryForClient(map, "client-1", "通信費");
  assert.deepEqual(map["client-1"], ["消耗品費"]);
  const options = mergeCategoryOptions(["消耗品費", "カスタム科目"]);
  assert.ok(options.includes("消耗品費"));
  assert.ok(options.includes("カスタム科目"));
  assert.ok(options.includes("仕入高"));
});

test("template hints auto-fill stable fields and ignore changing fields", () => {
  const template = {
    id: "tpl-hint",
    name: "A社",
    clientId: "default",
    createdAt: "",
    updatedAt: "",
    fingerprint: { pageWidth: 1240, pageHeight: 1754, pageCount: 1, blockCount: 0, cells: [], hasStamp: false },
    fieldMapping: {},
    fieldHints: {
      issuer: "A社",
      paymentMethod: "振込",
      registrationNumber: "T1234567890123",
      invoiceNumber: "IGNORED",
    },
  };
  const result = applyTemplate([], template, 1240, 1754);
  assert.equal(result.fields.issuer, "A社");
  assert.equal(result.fields.paymentMethod, "振込");
  assert.equal(result.fields.registrationNumber, "T1234567890123");
  assert.equal(result.fields.invoiceNumber, "");
  assert.equal(result.confidence.issuer, 96);
  assert.equal(TEMPLATE_HINT_FIELDS.includes("invoiceNumber"), false);
});

test("OCR digit cleanup fixes common O/l/I misreads", () => {
  assert.equal(parseAmountText("1O,O0O"), "10000");
  assert.equal(parseAmountText("金額 1,000円"), "1000");
  assert.equal(parseDateText("2O26年08月01日"), "2026-08-01");
});

test("encrypted backup round-trips with password", async () => {
  const payload = await encryptBackupJson('{"clients":[]}', "pass123");
  assert.equal(isEncryptedBackup(payload), true);
  assert.equal(await decryptBackupJson(payload, "pass123"), '{"clients":[]}');
  assert.equal(await decryptBackupJson(payload, "wrong"), null);
  assert.equal(isEncryptedBackup({ version: 1 }), false);
});

test("issuer master learns stable fields from confirmed items", () => {
  const base = makeItem().fields;
  const item = makeItem({
    id: "learn",
    fields: {
      ...base,
      issuer: "株式会社サンプル商事",
      registrationNumber: "T1234567890123",
      paymentMethod: "振込",
      bankInfo: "みずほ銀行",
      category: "外注費",
      invoiceNumber: "INV-2026-0001",
    },
  });
  const profile = profileFromItem(item, "2026-08-17T00:00:00.000Z");
  assert.ok(profile);
  assert.equal(profile?.issuer, "株式会社サンプル商事");
  assert.equal(profile?.bankInfo, "みずほ銀行");
  assert.equal(profile?.category, "外注費");
  assert.equal("invoiceNumber" in (profile || {}), false);
  assert.equal(profileFromItem(makeItem({ fields: { ...base, issuer: "" } })), null);

  const once = upsertIssuerProfile([], item, "2026-08-17T00:00:00.000Z");
  assert.equal(once.length, 1);
  assert.equal(once[0].count, 1);
  const twice = upsertIssuerProfile(once, item, "2026-08-18T00:00:00.000Z");
  assert.equal(twice.length, 1);
  assert.equal(twice[0].count, 2);
  assert.equal(twice[0].lastSeen, "2026-08-18T00:00:00.000Z");
});

test("issuer master auto-fills empty stable fields and respects client isolation", () => {
  const profile = {
    issuer: "A社",
    registrationNumber: "T1234567890123",
    paymentMethod: "振込",
    bankInfo: "みずほ銀行",
    category: "外注費",
    count: 1,
    lastSeen: "2026-08-17T00:00:00.000Z",
    clientId: "client-1",
  };
  const base = makeItem().fields;
  const empty = {
    ...base,
    issuer: "A社",
    registrationNumber: "",
    paymentMethod: "",
    bankInfo: "",
    invoiceNumber: "KEEP-ME",
  };
  const applied = applyIssuerProfile(empty, profile);
  assert.equal(applied.fields.registrationNumber, "T1234567890123");
  assert.equal(applied.fields.paymentMethod, "振込");
  assert.equal(applied.fields.bankInfo, "みずほ銀行");
  assert.equal(applied.fields.category, "外注費");
  assert.equal(applied.fields.invoiceNumber, "KEEP-ME");
  assert.deepEqual(applied.applied, ["registrationNumber", "paymentMethod", "bankInfo", "category"]);

  assert.equal(findIssuerProfile([profile], "A社", "client-1")?.issuer, "A社");
  assert.equal(findIssuerProfile([profile], "A社", "client-2"), undefined);
  const removed = deleteIssuerProfile([profile], "A社", "client-2");
  assert.equal(removed.length, 1);
  assert.equal(deleteIssuerProfile([profile], "A社", "client-1").length, 0);
});

test("CSV importer detects freee format and validates rows", () => {
  const csv = [
    "収支区分,取引日,決済日,取引先,勘定科目,税区分,金額,税額,備考",
    "支出,2026/08/01,2026/08/01,株式会社A,消耗品費,10%,1100,100,備考1",
    "収入,2026/08/02,2026/08/02,株式会社B,売上高,10%,5500,500,備考2",
    "支出,2026/13/99,2026/13/99,株式会社C,不明科目,99%,100,10,備考3",
  ].join("\n");
  const result = validateInvoiceCsv(csv);
  assert.equal(result.format, "freee");
  assert.equal(result.totalRows, 3);
  assert.equal(result.parsedRows, 2);
  const errors = result.issues.filter((issue) => issue.severity === "error");
  const warnings = result.issues.filter((issue) => issue.severity === "warning");
  assert.ok(errors.some((issue) => issue.message.includes("日付の形式")));
  assert.ok(warnings.some((issue) => issue.message.includes("不明な税区分")));
  assert.ok(warnings.some((issue) => issue.message.includes("未登録の勘定科目")));
});

test("CSV importer detects Money Forward format and checks balance", () => {
  const balanced = [
    "取引No,取引日,借方勘定科目,借方補助科目,借方金額(円),貸方勘定科目,貸方補助科目,貸方金額(円),摘要",
    "1,2026/08/01,現金,,1100,売上高,,1100,売上",
    "2,2026/08/02,消耗品費,,500,現金,,500,購入",
  ].join("\n");
  const result = validateInvoiceCsv(balanced);
  assert.equal(result.format, "moneyforward");
  assert.equal(result.balanced, true);
  assert.equal(result.debitTotal, 1600);
  assert.equal(result.creditTotal, 1600);

  const unbalanced = [
    "取引No,取引日,借方勘定科目,借方補助科目,借方金額(円),貸方勘定科目,貸方補助科目,貸方金額(円),摘要",
    "1,2026/08/01,現金,,1100,売上高,,1000,売上",
  ].join("\n");
  const bad = validateInvoiceCsv(unbalanced);
  assert.equal(bad.balanced, false);
  assert.ok(bad.issues.some((issue) => issue.severity === "error" && issue.message.includes("一致しません")));
});

test("CSV importer detects Yayoi format and parses dates", () => {
  const csv = [
    "日付,借方勘定科目,借方補助科目,借方金額,貸方勘定科目,貸方補助科目,貸方金額,摘要",
    "2026年08月01日,消耗品費,,1100,現金,,1100,備考",
    "2026-08-02,通信費,,3000,現金,,3000,通信",
  ].join("\n");
  const result = validateInvoiceCsv(csv);
  assert.equal(result.format, "yayoi");
  assert.equal(result.balanced, true);
  assert.equal(result.totalRows, 2);
  assert.equal(result.issues.filter((issue) => issue.severity === "error").length, 0);
});

test("CSV importer handles quoted cells and CRLF", () => {
  const csv = '収支区分,取引日,決済日,取引先,勘定科目,税区分,金額,税額,備考\r\n支出,2026/08/01,2026/08/01,"株式会社,テスト",消耗品費,10%,1100,100,"備考, with comma"\r\n';
  const rows = parseCsvText(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][3], "株式会社,テスト");
  assert.equal(rows[1][8], "備考, with comma");
  const result = validateInvoiceCsv(csv);
  assert.equal(result.format, "freee");
});

test("CSV importer reports unknown format and empty input", () => {
  const unknown = validateInvoiceCsv("名前,年齢\n田中,30");
  assert.ok(unknown.issues.some((issue) => issue.severity === "warning" && issue.message.includes("判定")));
  const empty = validateInvoiceCsv("");
  assert.equal(empty.totalRows, 0);
  assert.ok(empty.issues.some((issue) => issue.severity === "error" && issue.message.includes("空")));
});

test("industry templates preset payment terms, notes, and rows for common businesses", () => {
  assert.ok(INDUSTRY_TEMPLATES.length >= 6);
  const construction = INDUSTRY_TEMPLATES.find((t) => t.id === "construction");
  assert.ok(construction);
  assert.equal(construction.paymentTerm, "end_next_month");
  assert.ok(construction.notes.includes("ご検収"));
  assert.ok(construction.defaultRows.length >= 1);
  const ids = new Set(INDUSTRY_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, INDUSTRY_TEMPLATES.length);
  const labels = new Set(INDUSTRY_TEMPLATES.map((t) => t.label));
  assert.equal(labels.size, INDUSTRY_TEMPLATES.length);
  for (const t of INDUSTRY_TEMPLATES) {
    assert.ok(t.defaultRows.every((row) => typeof row.unitPrice === "number" && typeof row.taxRate === "number"));
  }
});

test("industry templates include the new 2026-08-21 industries", () => {
  for (const id of ["accounting", "customer_service", "hr", "legal"]) {
    const t = INDUSTRY_TEMPLATES.find((item) => item.id === id);
    assert.ok(t, `missing industry template: ${id}`);
    assert.ok(t.label.length > 0);
    assert.ok(t.paymentMethod.includes("振込"));
    assert.ok(t.defaultRows.length >= 1, `${id} should have default rows`);
  }
});

test("hospitality and real-estate templates list concrete default line items", () => {
  const hotel = INDUSTRY_TEMPLATES.find((t) => t.id === "hospitality");
  assert.ok(hotel);
  assert.ok(hotel.defaultRows.length >= 2, "hotel should list stay + breakfast rows");
  assert.ok(hotel.defaultRows.some((row) => row.itemName.includes("宿泊料")));
  assert.ok(hotel.defaultRows.some((row) => row.itemName.includes("朝食")));
  const realestate = INDUSTRY_TEMPLATES.find((t) => t.id === "realestate");
  assert.ok(realestate);
  assert.ok(realestate.defaultRows.length >= 2);
  assert.ok(realestate.defaultRows.some((row) => row.itemName.includes("仲介手数料")));
});

test("backup checksum is deterministic and input-sensitive", () => {
  const a = computeChecksum('{"x":1}');
  assert.equal(computeChecksum('{"x":1}'), a);
  assert.notEqual(computeChecksum('{"x":2}'), a);
  assert.notEqual(computeChecksum('{"x":1,"y":0}'), a);
  assert.match(a, /^[0-9a-f]{8}$/);
});

test("serializeBackup wraps data in a checksum envelope that round-trips", () => {
  const backup = {
    schemaVersion: 1,
    clients: [{ id: "c1", name: "テスト企業" }],
    batches: [],
    items: [],
    templates: [],
    corrections: [],
    issuerMaster: [],
    customCategories: {},
  };
  const text = serializeBackup(backup);
  const envelope = JSON.parse(text);
  assert.equal(typeof envelope.checksum, "string");
  assert.equal(envelope.checksum, computeChecksum(JSON.stringify({ ...envelope, checksum: undefined }, null, 2)));
  const restored = parseBackup(text);
  assert.ok(restored);
  assert.equal(restored.clients[0].id, "c1");
});

test("CSV import converts validated freee rows into ledger items", () => {
  const csv = [
    "収支区分,取引日,決済日,取引先,勘定科目,税区分,金額,税額,備考",
    "支出,2026/08/01,2026/08/01,株式会社A,消耗品費,10%,1100,100,備考1",
    "収入,2026/08/02,2026/08/02,株式会社B,売上高,10%,5500,500,備考2",
    "支出,2026/13/99,2026/13/99,株式会社C,不明科目,99%,100,10,備考3",
  ].join("\n");
  const items = parseInvoiceCsvToItems(csv);
  assert.equal(items.length, 2);
  assert.equal(items[0].docType, "receipt");
  assert.equal(items[0].issueDate, "2026-08-01");
  assert.equal(items[0].issuer, "株式会社A");
  assert.equal(items[0].category, "消耗品費");
  assert.equal(items[0].total, "1100");
  assert.equal(items[1].docType, "invoice");
  assert.equal(items[1].issuer, "株式会社B");
});

test("CSV import parses Money Forward rows and normalizes dates", () => {
  const csv = [
    "取引No,取引日,借方勘定科目,借方補助科目,借方金額(円),貸方勘定科目,貸方補助科目,貸方金額(円),摘要",
    "1,2026年08月01日,消耗品費,,1100,現金,,1100,備考A",
    "2,2026-08-02,通信費,,3000,現金,,3000,通信",
  ].join("\n");
  const items = parseInvoiceCsvToItems(csv);
  assert.equal(items.length, 2);
  assert.equal(items[0].issueDate, "2026-08-01");
  assert.equal(items[0].total, "1100");
  assert.equal(items[1].total, "3000");
  assert.equal(items[0].category, "消耗品費");
});

test("CSV import returns empty for blank input", () => {
  assert.deepEqual(parseInvoiceCsvToItems(""), []);
  assert.deepEqual(parseInvoiceCsvToItems("名前,年齢\n田中,30"), []);
});

test("all-clients ledger CSV includes a client column", () => {
  const base = makeItem().fields;
  const items = [
    makeItem({ id: "a", clientId: "client-1", fields: { ...base, docType: "invoice", issuer: "A社", total: "11000", issueDate: "2026-08-01" } }),
    makeItem({ id: "b", clientId: "client-2", fields: { ...base, docType: "receipt", issuer: "B社", amount: "500", total: "", subtotal: "", issueDate: "2026-09-01" } }),
  ];
  const duplicateMap = buildDuplicateMap(items);
  const rows = buildLedgerRows(items, duplicateMap, []).map((row) => {
    const item = items.find((it) => it.id === row.id);
    return { ...row, clientName: item?.clientId === "client-2" ? "顧客B" : "顧客A" };
  });
  const csv = ledgerCsvWithClient(rows);
  assert.ok(csv.startsWith("顧客,日付,種別"));
  assert.ok(csv.includes("顧客A"));
  assert.ok(csv.includes("顧客B"));
  assert.ok(csv.includes("11000"));
});

test("detail rows extract from a tabular OCR layout with word coordinates", () => {
  const word = (text, x0, x1, y0, y1) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
  const line = (text, words, y0, y1) => ({
    text,
    confidence: 90,
    bbox: { x0: Math.min(...words.map((w) => w.bbox.x0)), y0, x1: Math.max(...words.map((w) => w.bbox.x1)), y1 },
    page: 1,
    words,
  });
  const lines = [
    line("品名", [word("品名", 100, 200, 100, 130)], 100, 130),
    line("数量 単価 金額", [word("数量", 400, 480, 100, 130), word("単価", 550, 630, 100, 130), word("金額", 700, 780, 100, 130)], 100, 130),
    line("商品A 2 1,000 2,000", [word("商品A", 100, 240, 160, 190), word("2", 400, 440, 160, 190), word("1,000", 560, 640, 160, 190), word("2,000", 700, 800, 160, 190)], 160, 190),
    line("商品B 1 500 500", [word("商品B", 100, 240, 200, 230), word("1", 400, 440, 200, 230), word("500", 560, 640, 200, 230), word("500", 700, 800, 200, 230)], 200, 230),
    line("合計 2,500", [word("合計", 100, 200, 260, 290), word("2,500", 700, 800, 260, 290)], 260, 290),
  ];
  const rows = extractDetailRows(lines);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].itemName, "商品A");
  assert.equal(rows[0].quantity, "2");
  assert.equal(rows[0].unitPrice, "1,000");
  assert.equal(rows[0].amount, "2,000");
  assert.equal(rows[1].itemName, "商品B");
  assert.equal(rows[1].amount, "500");
});

test("detail rows skip header, totals, and lines without numbers", () => {
  const word = (text, x0, x1, y0, y1) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
  const line = (text, words, y0, y1) => ({
    text,
    confidence: 90,
    bbox: { x0: Math.min(...words.map((w) => w.bbox.x0)), y0, x1: Math.max(...words.map((w) => w.bbox.x1)), y1 },
    page: 1,
    words,
  });
  const lines = [
    line("品名 数量 単価 金額", [word("品名", 100, 200, 100, 130), word("数量", 400, 480, 100, 130), word("単価", 550, 630, 100, 130), word("金額", 700, 780, 100, 130)], 100, 130),
    line("備考メモ", [word("備考メモ", 100, 300, 160, 190)], 160, 190),
    line("商品C 3 200 600", [word("商品C", 100, 240, 200, 230), word("3", 400, 440, 200, 230), word("200", 560, 640, 200, 230), word("600", 700, 800, 200, 230)], 200, 230),
  ];
  const rows = extractDetailRows(lines);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].itemName, "商品C");
  assert.equal(rows[0].amount, "600");
});

test("detail rows infer amount from quantity x unit price", () => {
  const word = (text, x0, x1, y0, y1) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
  const line = (text, words, y0, y1) => ({
    text,
    confidence: 90,
    bbox: { x0: Math.min(...words.map((w) => w.bbox.x0)), y0, x1: Math.max(...words.map((w) => w.bbox.x1)), y1 },
    page: 1,
    words,
  });
  const lines = [
    line("品名 数量 単価 金額", [word("品名", 100, 200, 100, 130), word("数量", 400, 480, 100, 130), word("単価", 550, 630, 100, 130), word("金額", 700, 780, 100, 130)], 100, 130),
    line("商品D 4 300", [word("商品D", 100, 240, 160, 190), word("4", 400, 440, 160, 190), word("300", 560, 640, 160, 190)], 160, 190),
  ];
  const rows = extractDetailRows(lines);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, "1200");
});

test("detail rows return empty without a header or word data", () => {
  assert.deepEqual(extractDetailRows([]), []);
  assert.deepEqual(extractDetailRows([{ text: "請求書", confidence: 90, bbox: { x0: 0, y0: 0, x1: 100, y1: 30 }, page: 1 }]), []);
});

test("freee CSV expands detail rows into per-line entries", () => {
  const base = {
    id: "i1",
    batchId: "b1",
    fileName: "doc.pdf",
    fileType: "pdf",
    status: "confirmed",
    ocrText: "",
    fields: {
      docType: "invoice", issuer: "株式会社テスト", invoiceNumber: "INV-1", issueDate: "2026-08-01", dueDate: "2026-08-31",
      subtotal: "2500", tax: "250", total: "2750", registrationNumber: "", paymentMethod: "", bankInfo: "", notes: "",
      receiptNumber: "", amount: "", taxIncluded: "税込", itemName: "", category: "売上高", direction: "income", taxRate: "10%",
    },
    confidence: {},
    detailRows: [
      { itemName: "商品A", quantity: "2", unitPrice: "1,000", amount: "2,000", taxRate: "10%" },
      { itemName: "商品B", quantity: "1", unitPrice: "500", amount: "500", taxRate: "10%" },
    ],
  };
  const csv = invoiceFreeeCsv([base]);
  const rows = csv.split("\r\n");
  assert.equal(rows.length, 3);
  assert.ok(rows[1].includes("商品A"));
  assert.ok(rows[1].includes("2000"));
  assert.ok(rows[2].includes("商品B"));
  assert.ok(rows[2].includes("500"));
  assert.ok(rows[1].startsWith("収入,2026/08/01"));
});

test("tax breakdown extracts rate/amount pairs from OCR lines", () => {
  const line = (text, y0) => ({ text, confidence: 85, bbox: { x0: 100, y0, x1: 800, y1: y0 + 30 }, page: 1 });
  const breakdown = extractTaxBreakdown([
    line("消費税 10% 対象 5,000円", 100),
    line("消費税 8% 対象 2,000円", 140),
    line("合計 7,000円", 200),
  ]);
  assert.equal(breakdown.length, 2);
  assert.deepEqual(breakdown[0], { rate: "10%", amount: "5,000" });
  assert.deepEqual(breakdown[1], { rate: "8%", amount: "2,000" });
});

test("tax breakdown deduplicates and skips lines without amounts", () => {
  const line = (text, y0) => ({ text, confidence: 85, bbox: { x0: 100, y0, x1: 800, y1: y0 + 30 }, page: 1 });
  const breakdown = extractTaxBreakdown([
    line("税率 10% の適用", 100),
    line("税率 10% の適用", 120),
    line("10% 5,000円", 140),
    line("対象外 8%", 160),
  ]);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].rate, "10%");
});

test("single-rate extraction sets the field taxRate", () => {
  const line = (text, y0) => ({ text, confidence: 85, bbox: { x0: 100, y0, x1: 800, y1: y0 + 30 }, page: 1 });
  const result = extractFields([line("消費税 8% 1,600円", 100), line("請求書", 40)], 1000, 1400);
  assert.equal(result.fields.taxRate, "8%");
});

test("freee CSV exports multi-rate breakdown as separate lines", () => {
  const base = {
    id: "i1",
    batchId: "b1",
    fileName: "doc.pdf",
    fileType: "pdf",
    status: "confirmed",
    ocrText: "",
    fields: {
      docType: "invoice", issuer: "株式会社テスト", invoiceNumber: "INV-2", issueDate: "2026-08-01", dueDate: "2026-08-31",
      subtotal: "7000", tax: "700", total: "7700", registrationNumber: "", paymentMethod: "", bankInfo: "", notes: "",
      receiptNumber: "", amount: "", taxIncluded: "税込", itemName: "", category: "売上高", direction: "income", taxRate: "10%",
    },
    confidence: {},
    taxBreakdown: [
      { rate: "10%", amount: "5,000" },
      { rate: "8%", amount: "2,000" },
    ],
  };
  const csv = invoiceFreeeCsv([base]);
  const rows = csv.split("\r\n");
  assert.equal(rows.length, 3);
  assert.ok(rows[1].includes("10%"));
  assert.ok(rows[1].includes("5000"));
  assert.ok(rows[2].includes("8%"));
  assert.ok(rows[2].includes("2000"));
});

test("invoice numbering formats with configurable prefix and width", () => {
  const now = new Date(2026, 7, 1);
  assert.equal(formatInvoiceNumber({ prefix: "INV-", width: 4 }, { lastYear: 2026, lastNumber: 1 }, now), "INV-2026-0001");
  assert.equal(formatInvoiceNumber({ prefix: "SH-", width: 3 }, { lastYear: 2026, lastNumber: 42 }, now), "SH-2026-042");
  assert.equal(formatInvoiceNumber({ prefix: "", width: 4 }, { lastYear: 2026, lastNumber: 9999 }, now), "2026-9999");
});

test("invoice numbering config and counters persist through load/serialize", () => {
  const config = { prefix: "REQ-", width: 5 };
  const parsed = loadNumberingConfig(serializeNumberingConfig(config));
  assert.deepEqual(parsed, config);
  assert.deepEqual(loadNumberingConfig("garbage"), { prefix: "INV-", width: 4 });
  assert.deepEqual(loadNumberingConfig(null), { prefix: "INV-", width: 4 });
  const counters = { "顧客A": { lastYear: 2026, lastNumber: 3 }, "顧客B": { lastYear: 2025, lastNumber: 7 } };
  const loaded = loadNumberingCounters(serializeNumberingCounters(counters));
  assert.deepEqual(loaded, counters);
  assert.deepEqual(loadNumberingCounters("bad"), {});
  assert.deepEqual(loadNumberingCounters(JSON.stringify({ x: { lastYear: "no" } })), {});
});

test("inferMaxSequence scans draft invoice numbers for the current year", () => {
  const drafts = [
    { id: "a", name: "A", updatedAt: "", draft: { invoiceNumber: "INV-2026-0003" } },
    { id: "b", name: "B", updatedAt: "", draft: { invoiceNumber: "INV-2025-0099" } },
    { id: "c", name: "C", updatedAt: "", draft: { invoiceNumber: "REQ-2026-0012" } },
  ];
  assert.equal(inferMaxSequence(drafts, 2026), 12);
  assert.equal(inferMaxSequence(drafts, 2025), 99);
  assert.equal(inferMaxSequence([], 2026), 0);
});

test("reconcile fills a missing total from subtotal + tax", () => {
  const fields = { ...EMPTY_INVOICE_FIELDS, subtotal: "10000", tax: "1000", total: "" };
  const result = reconcileAmounts(fields);
  assert.equal(result.fields.total, "11000");
  assert.ok(result.corrected.includes("total"));
});

test("reconcile fixes a digit-shifted total", () => {
  const fields = { ...EMPTY_INVOICE_FIELDS, subtotal: "10000", tax: "1000", total: "110000" };
  const result = reconcileAmounts(fields);
  assert.equal(result.fields.total, "11000");
  assert.ok(result.corrected.includes("total"));
});

test("reconcile does not touch consistent amounts", () => {
  const fields = { ...EMPTY_INVOICE_FIELDS, subtotal: "10000", tax: "1000", total: "11000" };
  const result = reconcileAmounts(fields);
  assert.equal(result.corrected.length, 0);
  assert.equal(result.fields.total, "11000");
});

test("reconcile infers subtotal from detail rows when consistent", () => {
  const fields = { ...EMPTY_INVOICE_FIELDS, subtotal: "", tax: "500", total: "5500" };
  const details = [
    { itemName: "A", quantity: "1", unitPrice: "3000", amount: "3000", taxRate: "10%" },
    { itemName: "B", quantity: "1", unitPrice: "2000", amount: "2000", taxRate: "10%" },
  ];
  const result = reconcileAmounts(fields, details);
  assert.equal(result.fields.subtotal, "5000");
  assert.ok(result.corrected.includes("subtotal"));
});

test("reconcile derives the missing tax when total and subtotal are present", () => {
  const fields = { ...EMPTY_INVOICE_FIELDS, subtotal: "10000", tax: "", total: "11000" };
  const result = reconcileAmounts(fields);
  assert.equal(result.fields.tax, "1000");
  assert.ok(result.corrected.includes("tax"));
});

test("reconcile does not invent amounts without evidence", () => {
  const fields = { ...EMPTY_INVOICE_FIELDS, subtotal: "10000", tax: "", total: "99999" };
  const result = reconcileAmounts(fields);
  assert.equal(result.corrected.length, 0);
});

test("locked months load/save and isMonthLocked checks", () => {
  saveLockedMonths({ "default": ["2026-08", "2026-09"], "client-2": ["2026-07"] });
  const loaded = loadLockedMonths();
  assert.deepEqual(loaded["default"], ["2026-08", "2026-09"]);
  assert.deepEqual(loaded["client-2"], ["2026-07"]);
  assert.equal(isMonthLocked(loaded, "default", "2026-08"), true);
  assert.equal(isMonthLocked(loaded, "default", "2026-10"), false);
  assert.equal(isMonthLocked(loaded, undefined, "2026-08"), false);
  assert.equal(isMonthLocked(loaded, "client-2", "2026-07"), true);
  saveLockedMonths({});
});

test("monthly close report includes header, rows, totals and unpaid balance", () => {
  const base = (overrides = {}) => ({
    id: "x", batchId: "b", clientId: "default", fileName: "f.pdf", fileType: "pdf", status: "confirmed", ocrText: "",
    fields: { docType: "invoice", issuer: "A社", invoiceNumber: "1", issueDate: "2026-08-01", dueDate: "2026-08-31", subtotal: "10000", tax: "1000", total: "11000", registrationNumber: "", paymentMethod: "", bankInfo: "", notes: "", receiptNumber: "", amount: "", taxIncluded: "税込", itemName: "", category: "売上高", direction: "income", taxRate: "10%" },
    confidence: {}, paymentStatus: "unpaid", ...overrides,
  });
  const items = [base(), base({ id: "y", fields: { ...base().fields, total: "5500" }, paymentStatus: "paid" })];
  const dupMap = buildDuplicateMap(items);
  const rows = buildLedgerRows(items, dupMap, []);
  const csv = monthlyCloseCsv(rows, { clientName: "テスト企業", month: "2026-08" });
  assert.ok(csv.includes("月次締めレポート"));
  assert.ok(csv.includes("テスト企業"));
  assert.ok(csv.includes("2026-08"));
  assert.ok(csv.includes("売上高"));
  assert.ok(csv.includes("未入金残高"));
  assert.ok(csv.includes("11000"));
  assert.ok(csv.includes("5500"));
});

test("backup round-trip preserves locked months", () => {
  const backup = {
    schemaVersion: 1,
    clients: [{ id: "c1", name: "テスト企業" }],
    batches: [],
    items: [],
    templates: [],
    corrections: [],
    issuerMaster: [],
    customCategories: {},
    lockedMonths: { "c1": ["2026-08", "2026-09"], "c2": ["2026-07"] },
  };
  const text = serializeBackup(backup);
  const restored = parseBackup(text);
  assert.ok(restored);
  assert.deepEqual(restored.lockedMonths, { "c1": ["2026-08", "2026-09"], "c2": ["2026-07"] });
  const sanitized = sanitizeBackup(restored);
  assert.deepEqual(sanitized.lockedMonths, backup.lockedMonths);
  const without = parseBackup(serializeBackup({ ...backup, lockedMonths: undefined }));
  assert.equal(without.lockedMonths, undefined);
});
