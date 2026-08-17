import type { InvoiceItem } from "./types";

// Local mirrors of csv.ts helpers so this module stays importable from the
// Node test runner without extension-based runtime imports.
function amountNumber(value: string): number {
  const parsed = Number(String(value || "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function csvCell(value: string | number): string {
  const text = String(value ?? "");
  const neutralized = /^[=+@]/.test(text) || /^-(?![0-9])/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

export interface InvoiceSummaryTotal {
  count: number;
  subtotal: number;
  tax: number;
  total: number;
}

export interface InvoiceSummaryGroup {
  key: string;
  count: number;
  subtotal: number;
  tax: number;
  total: number;
}

export interface InvoiceSummaryIssuer {
  issuer: string;
  count: number;
  total: number;
}

export interface InvoiceSummary {
  total: InvoiceSummaryTotal;
  byMonth: InvoiceSummaryGroup[];
  byIssuer: InvoiceSummaryIssuer[];
  byDocType: InvoiceSummaryGroup[];
}

function mergeGroup(
  map: Map<string, InvoiceSummaryGroup>,
  key: string,
  subtotal: number,
  tax: number,
  total: number
): void {
  const entry = map.get(key) || { key, count: 0, subtotal: 0, tax: 0, total: 0 };
  entry.count++;
  entry.subtotal += subtotal;
  entry.tax += tax;
  entry.total += total;
  map.set(key, entry);
}

export function buildInvoiceSummary(items: InvoiceItem[]): InvoiceSummary {
  const total: InvoiceSummaryTotal = { count: 0, subtotal: 0, tax: 0, total: 0 };
  const monthMap = new Map<string, InvoiceSummaryGroup>();
  const issuerMap = new Map<string, InvoiceSummaryIssuer>();
  const docMap = new Map<string, InvoiceSummaryGroup>();

  for (const item of items) {
    const subtotal = amountNumber(item.fields.subtotal || item.fields.amount);
    const tax = amountNumber(item.fields.tax);
    const itemTotal = amountNumber(item.fields.total || item.fields.amount || item.fields.subtotal);
    total.count++;
    total.subtotal += subtotal;
    total.tax += tax;
    total.total += itemTotal;

    const month = item.fields.issueDate ? item.fields.issueDate.slice(0, 7) : "未設定";
    mergeGroup(monthMap, month, subtotal, tax, itemTotal);

    const issuer = item.fields.issuer || "未設定";
    const issuerEntry = issuerMap.get(issuer) || { issuer, count: 0, total: 0 };
    issuerEntry.count++;
    issuerEntry.total += itemTotal;
    issuerMap.set(issuer, issuerEntry);

    const docType = item.fields.docType === "receipt"
      ? "領収書"
      : item.fields.docType === "invoice"
        ? "請求書"
        : "未判定";
    mergeGroup(docMap, docType, subtotal, tax, itemTotal);
  }

  return {
    total,
    byMonth: [...monthMap.values()].sort((a, b) => (a.key < b.key ? -1 : 1)),
    byIssuer: [...issuerMap.values()].sort((a, b) => b.total - a.total),
    byDocType: [...docMap.values()],
  };
}

export function invoiceSummaryCsv(summary: InvoiceSummary): string {
  const rows: (string | number)[][] = [
    ["区分", "キー", "件数", "税抜金額", "消費税", "合計金額"],
  ];
  for (const group of summary.byMonth) {
    rows.push(["月別", group.key, group.count, group.subtotal, group.tax, group.total]);
  }
  for (const issuer of summary.byIssuer) {
    rows.push(["発行元", issuer.issuer, issuer.count, "", "", issuer.total]);
  }
  for (const group of summary.byDocType) {
    rows.push(["種別", group.key, group.count, group.subtotal, group.tax, group.total]);
  }
  rows.push([
    "合計",
    "",
    summary.total.count,
    summary.total.subtotal,
    summary.total.tax,
    summary.total.total,
  ]);
  return rows.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\r\n");
}

export interface JournalPreviewRow {
  fileName: string;
  docType: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
}

export function journalPreviewRows(items: InvoiceItem[]): JournalPreviewRow[] {
  return items.map((item) => {
    const isReceipt = item.fields.docType === "receipt";
    return {
      fileName: item.fileName,
      docType: isReceipt ? "領収書" : item.fields.docType === "invoice" ? "請求書" : "未判定",
      debitAccount: isReceipt ? "現金" : "売掛金",
      creditAccount: "売上高",
      amount: amountNumber(item.fields.total || item.fields.amount || item.fields.subtotal),
    };
  });
}
