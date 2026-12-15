import type { InvoiceBatch, InvoiceDocType, InvoiceItem } from "./types";
import { normalizeKeyValue, PRESET_INVOICE_CATEGORIES } from "./ledger.ts";
import { csvCell } from "./csv.ts";

export interface ImportIssue {
  row: number;
  field?: string;
  message: string;
  severity: "error" | "warning";
}

export interface ImportValidationResult {
  format: "freee" | "moneyforward" | "yayoi" | "generic" | "unknown";
  totalRows: number;
  parsedRows: number;
  issues: ImportIssue[];
  debitTotal: number;
  creditTotal: number;
  balanced: boolean;
  detectedColumns: string[];
  failedRows: ImportFailedRow[];
}

export interface ImportFailedRow {
  row: number;
  messages: string[];
}

const FREE_HEADERS = ["収支区分", "取引日", "決済日", "取引先", "勘定科目", "税区分", "金額", "税額", "備考"] as const;
const MF_HEADERS = ["取引No", "取引日", "借方勘定科目", "借方補助科目", "借方金額(円)", "貸方勘定科目", "貸方補助科目", "貸方金額(円)", "摘要"] as const;
const YAYOI_HEADERS = ["日付", "借方勘定科目", "借方金額", "貸方勘定科目", "貸方金額", "摘要"] as const;

export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function detectFormat(header: string[]): ImportValidationResult["format"] {
  const norm = header.map((h) => normalizeKeyValue(h));
  const hasAll = (needle: readonly string[]) => needle.every((n) => norm.some((h) => h.includes(normalizeKeyValue(n))));
  if (hasAll(FREE_HEADERS)) return "freee";
  if (hasAll(MF_HEADERS)) return "moneyforward";
  if (hasAll(YAYOI_HEADERS)) return "yayoi";
  return "generic";
}

function parseAmount(value: string): number | null {
  const cleaned = String(value || "")
    .replace(/[¥￥,，\s]/g, "")
    .replace(/^[=+@]/g, "")
    .replace(/[()（）]/g, (m) => (m === "(" || m === "（" ? "-" : ""));
  if (!cleaned || /[^0-9.-]/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseDate(value: string): string | null {
  const s = String(value || "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})[/\-年.](\d{1,2})[/\-月.](\d{1,2})日?$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${m[1]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function isKnownCategory(value: string): boolean {
  const norm = normalizeKeyValue(value);
  return PRESET_INVOICE_CATEGORIES.some((c) => normalizeKeyValue(c) === norm);
}

const KNOWN_ACCOUNTS = new Set([
  "現金", "売掛金", "買掛金", "売上高", "仕入高", "外注費", "消耗品費", "旅費交通費",
  "通信費", "水道光熱費", "地代家賃", "広告宣伝費", "接待交際費", "会議費", "新聞図書費",
  "保険料", "雑費", "預金", "普通預金", "当座預金", "未収入金", "前払金", "仮払金",
  "仮受金", "貸付金", "借入金", "資本金", "売上", "収入印紙", "租税公課", "支払手数料",
]);

function validateRow(rowIdx: number, cells: string[], header: string[], format: ImportValidationResult["format"]): {
  issues: ImportIssue[];
  debit: number;
  credit: number;
} {
  const issues: ImportIssue[] = [];
  let debit = 0;
  let credit = 0;
  const get = (key: string): string => {
    const norm = normalizeKeyValue(key);
    const index = header.findIndex((h) => normalizeKeyValue(h).includes(norm) || norm.includes(normalizeKeyValue(h)));
    return index >= 0 ? cells[index] || "" : "";
  };

  if (format === "freee") {
    const date = get("取引日");
    const parsedDate = parseDate(date);
    if (date && !parsedDate) issues.push({ row: rowIdx, field: "取引日", message: "日付の形式が不正です（YYYY-MM-DD）", severity: "error" });
    const amount = parseAmount(get("金額"));
    if (amount === null) issues.push({ row: rowIdx, field: "金額", message: "金額を数値で入力してください", severity: "error" });
    const category = get("勘定科目");
    if (category && !isKnownCategory(category) && !KNOWN_ACCOUNTS.has(category.trim())) {
      issues.push({ row: rowIdx, field: "勘定科目", message: `未登録の勘定科目: ${category}`, severity: "warning" });
    }
    const taxRate = get("税区分");
    if (taxRate && !/^(0|5|8|10)%?$/.test(taxRate.trim())) {
      issues.push({ row: rowIdx, field: "税区分", message: `不明な税区分: ${taxRate}`, severity: "warning" });
    }
    const income = get("収支区分");
    if (income && !/^(収入|支出|income|expense|収入支出)/i.test(income.trim())) {
      issues.push({ row: rowIdx, field: "収支区分", message: `不明な収支区分: ${income}`, severity: "warning" });
    }
    debit = amount ?? 0;
    credit = amount ?? 0;
  } else if (format === "moneyforward") {
    const date = get("取引日");
    const parsedDate = parseDate(date);
    if (date && !parsedDate) issues.push({ row: rowIdx, field: "取引日", message: "日付の形式が不正です（YYYY-MM-DD）", severity: "error" });
    const debitAmt = parseAmount(get("借方金額(円)"));
    const creditAmt = parseAmount(get("貸方金額(円)"));
    if (debitAmt === null && creditAmt === null) {
      issues.push({ row: rowIdx, field: "金額", message: "借方・貸方のいずれかに金額が必要です", severity: "error" });
    }
    debit = debitAmt ?? 0;
    credit = creditAmt ?? 0;
    const debitAccount = get("借方勘定科目");
    const creditAccount = get("貸方勘定科目");
    if (debitAccount && !KNOWN_ACCOUNTS.has(debitAccount.trim())) {
      issues.push({ row: rowIdx, field: "借方勘定科目", message: `未登録の勘定科目: ${debitAccount}`, severity: "warning" });
    }
    if (creditAccount && !KNOWN_ACCOUNTS.has(creditAccount.trim())) {
      issues.push({ row: rowIdx, field: "貸方勘定科目", message: `未登録の勘定科目: ${creditAccount}`, severity: "warning" });
    }
  } else if (format === "yayoi") {
    const date = get("日付");
    const parsedDate = parseDate(date);
    if (date && !parsedDate) issues.push({ row: rowIdx, field: "日付", message: "日付の形式が不正です（YYYY-MM-DD）", severity: "error" });
    const debitAmt = parseAmount(get("借方金額"));
    const creditAmt = parseAmount(get("貸方金額"));
    if (debitAmt === null && creditAmt === null) {
      issues.push({ row: rowIdx, field: "金額", message: "借方・貸方のいずれかに金額が必要です", severity: "error" });
    }
    debit = debitAmt ?? 0;
    credit = creditAmt ?? 0;
  } else {
    const date = get("日付") || get("取引日");
    const parsedDate = parseDate(date);
    if (date && !parsedDate) issues.push({ row: rowIdx, field: "日付", message: "日付の形式が不正です（YYYY-MM-DD）", severity: "error" });
    const amount = parseAmount(get("金額") || get("合計金額") || get("合計"));
    if (amount === null) issues.push({ row: rowIdx, field: "金額", message: "金額を数値で入力してください", severity: "error" });
    debit = amount ?? 0;
    credit = amount ?? 0;
  }

  return { issues, debit, credit };
}

export function validateInvoiceCsv(text: string): ImportValidationResult {
  const rows = parseCsvText(text);
  if (!rows.length) {
    return { format: "unknown", totalRows: 0, parsedRows: 0, issues: [{ row: 0, message: "CSV データが空です", severity: "error" }], debitTotal: 0, creditTotal: 0, balanced: true, detectedColumns: [], failedRows: [] };
  }
  const header = rows[0];
  const format = detectFormat(header);
  const dataRows = rows.slice(1);
  const issues: ImportIssue[] = [];
  let debitTotal = 0;
  let creditTotal = 0;
  let parsedRows = 0;
  const failedRows: ImportFailedRow[] = [];

  if (format === "generic" || format === "unknown") {
    issues.push({
      row: 0,
      message: "形式を自動判定できませんでした。freee / マネーフォワード / 弥生 / 一般CSV（日付・金額列）のみ対応です。",
      severity: "warning",
    });
  }

  for (let i = 0; i < dataRows.length; i++) {
    const { issues: rowIssues, debit, credit } = validateRow(i + 2, dataRows[i], header, format);
    issues.push(...rowIssues);
    const hasError = rowIssues.some((issue) => issue.severity === "error");
    if (!hasError) parsedRows++;
    else failedRows.push({
      row: i + 2,
      messages: rowIssues.filter((issue) => issue.severity === "error").map((issue) => issue.message),
    });
    debitTotal += debit;
    creditTotal += credit;
  }

  if (format === "moneyforward" || format === "yayoi") {
    const diff = Math.abs(debitTotal - creditTotal);
    if (diff > 0.01) {
      issues.push({ row: 0, field: "balance", message: `借方合計と貸方合計が一致しません（差額: ${diff.toLocaleString()}円）`, severity: "error" });
    }
  }

  return {
    format,
    totalRows: dataRows.length,
    parsedRows,
    issues,
    debitTotal,
    creditTotal,
    balanced: format !== "moneyforward" && format !== "yayoi" ? true : Math.abs(debitTotal - creditTotal) <= 0.01,
    detectedColumns: header,
    failedRows,
  };
}

export function docTypeFromRow(row: Record<string, string>): InvoiceDocType {
  const amount = normalizeKeyValue(row["金額"] || row["合計金額"] || row["合計"] || "");
  const direction = normalizeKeyValue(row["収支区分"] || row["方向"] || "");
  if (/支出/.test(direction)) return "receipt";
  if (/収入/.test(direction)) return "invoice";
  if (/出金|払/.test(direction)) return "receipt";
  if (/入金|売/.test(direction)) return "invoice";
  return amount ? "unknown" : "unknown";
}

export interface ImportedItem {
  docType: InvoiceDocType;
  issueDate: string;
  issuer: string;
  category: string;
  total: string;
  registrationNumber?: string;
  notes?: string;
}

export interface ParsedImportRow {
  row: number;
  item: ImportedItem;
}

export interface ImportDuplicate {
  row: number;
  item: ImportedItem;
  reason: "existing" | "file";
  matchedItemId?: string;
}

export interface ImportPreflight {
  rows: ParsedImportRow[];
  duplicates: ImportDuplicate[];
  failedRows: ImportFailedRow[];
}

export interface ImportApplySummary {
  imported: number;
  skipped: number;
  failed: number;
}

export interface ImportUndoHandle {
  token: string;
  itemIds: string[];
  batchId: string;
  createdBatch: boolean;
  importedAt: string;
}

export type ImportUndoFailure = "expired" | "protected" | "unavailable";

export type ImportUndoResult =
  | { ok: true }
  | { ok: false; reason: ImportUndoFailure };

export const IMPORT_UNDO_WINDOW_MS = 30 * 60 * 1000;

export interface ExistingImportItem {
  id: string;
  deletedAt?: string;
  fields: {
    issuer: string;
    issueDate: string;
    category: string;
    total: string;
    notes: string;
  };
}

function stableJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .flatMap((key) => record[key] === undefined ? [] : [`${JSON.stringify(key)}:${stableJson(record[key])}`]);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function undoComparable(item: InvoiceItem): string {
  const copy = { ...item } as Record<string, unknown>;
  // 監査スタンプは保存のたびに進むため、取消可否の比較から除外する。
  delete copy.audit;
  delete copy.auditEvents;
  return stableJson(copy);
}

/** 直前の CSV 取込を安全に取り消せるか、現在の帳簿状態と照合する。 */
export function inspectImportUndo(
  handle: ImportUndoHandle,
  importedItems: InvoiceItem[],
  currentItems: InvoiceItem[],
  batches: InvoiceBatch[],
  now = new Date()
): ImportUndoResult {
  const importedAt = Date.parse(handle.importedAt);
  if (!Number.isFinite(importedAt)) return { ok: false, reason: "unavailable" };
  if (now.getTime() - importedAt > IMPORT_UNDO_WINDOW_MS) {
    return { ok: false, reason: "expired" };
  }
  if (!handle.itemIds.length || new Set(handle.itemIds).size !== handle.itemIds.length) {
    return { ok: false, reason: "unavailable" };
  }

  const baselineById = new Map(importedItems.map((item) => [item.id, item]));
  const currentById = new Map(currentItems.map((item) => [item.id, item]));
  for (const id of handle.itemIds) {
    const baseline = baselineById.get(id);
    const current = currentById.get(id);
    if (!baseline || !current) return { ok: false, reason: "unavailable" };
    if (current.deletedAt || current.mergedIntoId || undoComparable(baseline) !== undoComparable(current)) {
      return { ok: false, reason: "protected" };
    }
  }

  const batch = batches.find((candidate) => candidate.id === handle.batchId);
  if (!batch) return { ok: false, reason: "unavailable" };
  if (handle.itemIds.some((id) => !batch.itemIds.includes(id))) {
    return { ok: false, reason: "protected" };
  }
  return { ok: true };
}

function normalizedDate(value: string): string {
  const s = String(value || "").trim();
  const m = s.match(/^(\d{4})[/\-年](\d{1,2})[/\-月](\d{1,2})日?$/);
  if (!m) return s;
  return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
}

function amountString(value: string): string {
  const cleaned = String(value || "")
    .replace(/[¥￥,，\s]/g, "")
    .replace(/^[=+@]/g, "")
    .replace(/[()（）]/g, (m) => (m === "(" || m === "（" ? "-" : ""));
  return cleaned;
}

function rowToImportedItem(cells: string[], header: string[]): ImportedItem {
  const normHeader = header.map((h) => normalizeKeyValue(h));
  const findCol = (needle: string): number => {
    const n = normalizeKeyValue(needle);
    return normHeader.findIndex((h) => h.includes(n) || n.includes(h));
  };
  const get = (needle: string): string => {
    const idx = findCol(needle);
    return idx >= 0 ? (cells[idx] || "") : "";
  };
  const docType = docTypeFromRow({
    "収支区分": get("収支区分"),
    "方向": get("収支区分"),
    "金額": get("金額") || get("借方金額") || get("借方金額(円)"),
  });
  const amount = get("金額") || get("合計金額") || get("合計") || get("借方金額(円)") || get("貸方金額(円)") || get("借方金額") || get("貸方金額");
  return {
    docType,
    issueDate: normalizedDate(get("取引日") || get("日付")),
    issuer: get("取引先") || get("摘要") || get("備考") || "",
    category: get("勘定科目") || get("借方勘定科目") || "",
    total: amountString(amount),
    notes: get("備考") || get("摘要") || "",
  };
}

// Validation and conversion use the same row decisions so the dry-run and the
// actual import cannot drift apart.
export function parseInvoiceCsvRows(text: string): { rows: ParsedImportRow[]; failedRows: ImportFailedRow[] } {
  const rows = parseCsvText(text);
  if (rows.length < 2) return { rows: [], failedRows: [] };
  const header = rows[0];
  const format = detectFormat(header);
  const parsed: ParsedImportRow[] = [];
  const failedRows: ImportFailedRow[] = [];

  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const rowNumber = i + 1;
    const { issues } = validateRow(rowNumber, cells, header, format);
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length) {
      failedRows.push({ row: rowNumber, messages: errors.map((issue) => issue.message) });
      continue;
    }
    parsed.push({ row: rowNumber, item: rowToImportedItem(cells, header) });
  }
  return { rows: parsed, failedRows };
}

export function parseInvoiceCsvToItems(text: string): ImportedItem[] {
  return parseInvoiceCsvRows(text).rows.map((row) => row.item);
}

function importMatchKey(item: ImportedItem): string {
  const amount = amountString(item.total).replace(/^(-?)0+(?=\d)/, "$1");
  return [
    normalizeKeyValue(item.issueDate),
    normalizeKeyValue(item.issuer),
    amount,
    normalizeKeyValue(item.category),
  ].join("\u0001");
}

export function buildImportPreflight(text: string, existingItems: ExistingImportItem[]): ImportPreflight {
  const parsed = parseInvoiceCsvRows(text);
  const existingKeys = new Map<string, string>();
  for (const item of existingItems) {
    if (item.deletedAt) continue;
    const key = importMatchKey({
      docType: "unknown",
      issueDate: item.fields.issueDate,
      issuer: item.fields.issuer,
      category: item.fields.category,
      total: item.fields.total,
      notes: item.fields.notes,
    });
    if (!existingKeys.has(key)) existingKeys.set(key, item.id);
  }
  const seen = new Map<string, number>();
  const rows: ParsedImportRow[] = [];
  const duplicates: ImportDuplicate[] = [];
  for (const row of parsed.rows) {
    const key = importMatchKey(row.item);
    const matchedItemId = existingKeys.get(key);
    if (matchedItemId) {
      duplicates.push({ row: row.row, item: row.item, reason: "existing", matchedItemId });
      continue;
    }
    if (seen.has(key)) {
      duplicates.push({ row: row.row, item: row.item, reason: "file" });
      continue;
    }
    seen.set(key, row.row);
    rows.push(row);
  }
  return { rows, duplicates, failedRows: parsed.failedRows };
}

export function importReportCsv(
  preflight: ImportPreflight,
  imported: boolean
): string {
  const header = ["状態", "行", "取引日", "取引先", "金額", "勘定科目", "理由"];
  const entries: Array<{
    row: number;
    status: string;
    item?: ImportedItem;
    reason?: string;
  }> = [];
  for (const row of preflight.rows) {
    entries.push({
      row: row.row,
      status: imported ? "取込済み" : "取込対象",
      item: row.item,
    });
  }
  for (const duplicate of preflight.duplicates) {
    entries.push({
      row: duplicate.row,
      status: "スキップ",
      item: duplicate.item,
      reason: duplicate.reason === "file" ? "CSV内の重複" : "既存の帳簿と重複",
    });
  }
  for (const row of preflight.failedRows) {
    entries.push({
      row: row.row,
      status: "エラー",
      reason: row.messages.join(" / "),
    });
  }
  entries.sort((a, b) => a.row - b.row);
  const lines = [header.map(csvCell).join(",")];
  for (const entry of entries) {
    lines.push([
      entry.status,
      entry.row,
      entry.item?.issueDate || "",
      entry.item?.issuer || "",
      entry.item?.total || "",
      entry.item?.category || "",
      entry.reason || "",
    ].map(csvCell).join(","));
  }
  return lines.join("\n");
}
