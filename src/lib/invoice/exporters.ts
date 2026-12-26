import { saveAs } from "file-saver";
import type { InvoiceItem } from "./types";
import {
  amountNumber,
  INVOICE_COLUMNS,
  invoiceCsv,
  invoiceFreeeCsv,
  invoiceIssuerSummaryCsv,
  invoiceKintoneCsv,
  invoiceMoneyForwardCsv,
  invoiceMonthSummaryCsv,
  invoiceYayoiCsv,
} from "./csv";

export function exportInvoiceCsv(items: InvoiceItem[], filename = "invoice-ai.csv"): void {
  const blob = new Blob(["\uFEFF" + invoiceCsv(items)], {
    type: "text/csv;charset=utf-8",
  });
  saveAs(blob, filename);
}

function saveCsv(csv: string, filename: string): void {
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8",
  });
  saveAs(blob, filename);
}

export function exportInvoiceFreeeCsv(items: InvoiceItem[], filename = "freee-import.csv"): void {
  saveCsv(invoiceFreeeCsv(items), filename);
}

export function exportInvoiceMoneyForwardCsv(items: InvoiceItem[], filename = "moneyforward-import.csv"): void {
  saveCsv(invoiceMoneyForwardCsv(items), filename);
}

export function exportInvoiceKintoneCsv(items: InvoiceItem[], filename = "kintone-import.csv"): void {
  saveCsv(invoiceKintoneCsv(items), filename);
}

export function exportInvoiceYayoiCsv(items: InvoiceItem[], filename = "yayoi-import.csv"): void {
  saveCsv(invoiceYayoiCsv(items), filename);
}

export function exportInvoiceSummaryCsv(items: InvoiceItem[], filename = "summary.csv"): void {
  const csv = [invoiceIssuerSummaryCsv(items), "", invoiceMonthSummaryCsv(items)].join("\r\n");
  saveCsv(csv, filename);
}

export async function exportInvoiceExcel(items: InvoiceItem[], filename = "invoice-ai.xlsx"): Promise<void> {
  const xlsx = await import("xlsx");
  const workbook = xlsx.utils.book_new();

  const detailRows: (string | number)[][] = [
    INVOICE_COLUMNS.map((column) => column.label),
    ...items.map((item) => INVOICE_COLUMNS.map((column) => item.fields[column.key] as string | number)),
  ];
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(detailRows), "明細");

  const issuerMap = new Map<string, { count: number; amount: number }>();
  const monthMap = new Map<string, { count: number; amount: number }>();
  for (const item of items) {
    const issuer = item.fields.issuer || "未設定";
    const month = item.fields.issueDate ? item.fields.issueDate.slice(0, 7) : "未設定";
    const amount = amountNumber(item.fields.total || item.fields.amount);
    const issuerEntry = issuerMap.get(issuer) || { count: 0, amount: 0 };
    issuerEntry.count++;
    issuerEntry.amount += amount;
    issuerMap.set(issuer, issuerEntry);
    const monthEntry = monthMap.get(month) || { count: 0, amount: 0 };
    monthEntry.count++;
    monthEntry.amount += amount;
    monthMap.set(month, monthEntry);
  }

  const issuerRows = [
    ["発行元", "件数", "合計金額"],
    ...[...issuerMap.entries()].map(([name, value]) => [name, value.count, value.amount]),
  ];
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(issuerRows), "発行元別");

  const monthRows = [
    ["年月", "件数", "合計金額"],
    ...[...monthMap.entries()].map(([month, value]) => [month, value.count, value.amount]),
  ];
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(monthRows), "月別");

  xlsx.utils.book_append_sheet(
    workbook,
    xlsx.utils.aoa_to_sheet([
      ["注意事項"],
      ["本ツールは書類整理の補助ツールであり、法律・税務・会計上の助言を構成するものではありません。"],
      ["最終的な申告責任は利用者が負います。"],
      ["この書き出し処理は端末内で行われ、生成データが自動送信されることはありません。"],
    ]),
    "注意事項"
  );

  const output = xlsx.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  const blob = new Blob([output], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, filename);
}
