import type { InvoiceDocType, InvoiceFieldKey, InvoiceItem, InvoiceTemplate } from "./types";

export interface DuplicateMatch {
  itemId: string;
  reason: "number" | "amount";
  matchedDate: string;
}

export interface LedgerRow {
  id: string;
  date: string;
  docType: InvoiceDocType;
  issuer: string;
  number: string;
  total: string;
  status: InvoiceItem["status"];
  templateName?: string;
  duplicateReasons: DuplicateMatch["reason"][];
}

// Stable fields worth remembering per layout template. Invoice numbers,
// dates, and amounts change per document and are never reused from memory.
export const TEMPLATE_HINT_FIELDS: InvoiceFieldKey[] = [
  "issuer",
  "paymentMethod",
  "bankInfo",
  "registrationNumber",
  "notes",
  "itemName",
];

export function normalizeKeyValue(value: string): string {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[，、]/g, ",")
    .replace(/[．・]/g, ".")
    .replace(/\s+/g, "")
    .trim();
}

function itemAmount(item: InvoiceItem): string {
  return item.fields.total || item.fields.amount || item.fields.subtotal || "";
}

export function findDuplicateCandidates(item: InvoiceItem, history: InvoiceItem[]): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const issuer = normalizeKeyValue(item.fields.issuer);
  const number = normalizeKeyValue(item.fields.invoiceNumber || item.fields.receiptNumber);
  const amount = normalizeKeyValue(itemAmount(item));
  const month = (item.fields.issueDate || "").slice(0, 7);

  for (const other of history) {
    if (other.id === item.id) continue;
    if (other.status === "queued" || other.status === "ocr" || other.status === "error") continue;

    const otherIssuer = normalizeKeyValue(other.fields.issuer);
    const otherNumber = normalizeKeyValue(other.fields.invoiceNumber || other.fields.receiptNumber);
    const otherAmount = normalizeKeyValue(itemAmount(other));
    const otherMonth = (other.fields.issueDate || "").slice(0, 7);

    let reason: DuplicateMatch["reason"] | null = null;
    if (number && otherNumber && number === otherNumber && issuer && issuer === otherIssuer) {
      reason = "number";
    } else if (
      amount &&
      otherAmount &&
      amount === otherAmount &&
      issuer &&
      otherIssuer &&
      issuer === otherIssuer &&
      month &&
      otherMonth &&
      month === otherMonth
    ) {
      reason = "amount";
    }

    if (reason) {
      matches.push({ itemId: other.id, reason, matchedDate: other.fields.issueDate || "" });
    }
  }

  return matches;
}

export function buildDuplicateMap(items: InvoiceItem[]): Record<string, DuplicateMatch[]> {
  const map: Record<string, DuplicateMatch[]> = {};
  for (const item of items) {
    const matches = findDuplicateCandidates(item, items);
    if (matches.length) map[item.id] = matches;
  }
  return map;
}

function csvCell(value: string | number): string {
  const text = String(value ?? "");
  const neutralized = /^[=+@]/.test(text) || /^-(?![0-9])/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

function docTypeLabel(docType: InvoiceDocType): string {
  return docType === "receipt" ? "領収書" : docType === "invoice" ? "請求書" : "未判定";
}

function statusLabel(status: InvoiceItem["status"]): string {
  return status === "confirmed" ? "確認済み" : status === "review" ? "確認待ち" : status;
}

function duplicateLabel(reason: DuplicateMatch["reason"]): string {
  return reason === "number" ? "同一番号" : "同額・同月";
}

export function buildLedgerRows(
  items: InvoiceItem[],
  duplicateMap: Record<string, DuplicateMatch[]>,
  templates: InvoiceTemplate[]
): LedgerRow[] {
  const templateNames = new Map(templates.map((template) => [template.id, template.name]));
  const rows = items
    .filter((item) => item.status === "review" || item.status === "confirmed")
    .map((item) => ({
      id: item.id,
      date: item.fields.issueDate || "",
      docType: item.fields.docType,
      issuer: item.fields.issuer || "未設定",
      number: item.fields.invoiceNumber || item.fields.receiptNumber || "",
      total: itemAmount(item),
      status: item.status,
      templateName: item.templateId ? templateNames.get(item.templateId) : undefined,
      duplicateReasons: (duplicateMap[item.id] || []).map((match) => match.reason),
    }));
  rows.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return rows;
}

export function ledgerCsv(rows: LedgerRow[]): string {
  const lines: (string | number)[][] = [
    ["日付", "種別", "発行元", "番号", "合計金額", "状態", "テンプレート", "重複"],
  ];
  for (const row of rows) {
    lines.push([
      row.date,
      docTypeLabel(row.docType),
      row.issuer,
      row.number,
      row.total,
      statusLabel(row.status),
      row.templateName || "",
      row.duplicateReasons.map(duplicateLabel).join(" / "),
    ]);
  }
  return lines.map((line) => line.map((cell) => csvCell(cell)).join(",")).join("\r\n");
}

export function ledgerTotals(rows: LedgerRow[]): { count: number; total: number } {
  let total = 0;
  for (const row of rows) {
    const parsed = Number(String(row.total || "").replace(/,/g, ""));
    if (Number.isFinite(parsed)) total += parsed;
  }
  return { count: rows.length, total };
}
