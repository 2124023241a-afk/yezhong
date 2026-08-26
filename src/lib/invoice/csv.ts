import type { InvoiceFieldKey, InvoiceItem } from "./types";

export const INVOICE_COLUMNS: { key: InvoiceFieldKey; label: string }[] = [
  { key: "docType", label: "種別" },
  { key: "issuer", label: "発行元" },
  { key: "invoiceNumber", label: "請求書番号" },
  { key: "receiptNumber", label: "領収書番号" },
  { key: "issueDate", label: "発行日" },
  { key: "dueDate", label: "支払期限" },
  { key: "subtotal", label: "小計（税抜）" },
  { key: "tax", label: "消費税" },
  { key: "total", label: "合計（税込）" },
  { key: "amount", label: "金額" },
  { key: "taxIncluded", label: "税込 / 税抜" },
  { key: "itemName", label: "但し書き / 項目" },
  { key: "registrationNumber", label: "登録番号" },
  { key: "paymentMethod", label: "支払方法" },
  { key: "bankInfo", label: "振込先" },
  { key: "notes", label: "備考" },
  { key: "direction", label: "収支区分" },
  { key: "taxRate", label: "税率" },
  { key: "category", label: "勘定科目" },
];

export function csvCell(value: string | number): string {
  const text = String(value ?? "");
  const neutralized = /^[=+@]/.test(text) || /^-(?![0-9])/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

export function amountNumber(value: string): number {
  const parsed = Number(String(value || "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatJournalDate(value: string): string {
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.replace(/-/g, "/");
  if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(text)) return text;
  return text;
}

function journalDirection(item: InvoiceItem): "income" | "expense" {
  if (item.fields.direction === "income" || item.fields.direction === "expense") {
    return item.fields.direction;
  }
  return item.fields.docType === "receipt" ? "expense" : "income";
}

function incomeExpenseLabel(item: InvoiceItem): string {
  return journalDirection(item) === "expense" ? "支出" : "収入";
}

function accountCategory(item: InvoiceItem): string {
  if (item.fields.category) return item.fields.category;
  if (journalDirection(item) === "income") return "売上高";
  return item.fields.docType === "receipt" ? "経費" : "仕入高";
}

export function invoiceCsv(items: InvoiceItem[]): string {
  const header = INVOICE_COLUMNS.map((column) => column.label).join(",");
  const rows = items.map((item) =>
    INVOICE_COLUMNS.map((column) => csvCell(item.fields[column.key])).join(",")
  );
  return [header, ...rows].join("\r\n");
}

function referenceFor(item: InvoiceItem, index: number): string {
  return item.fields.invoiceNumber || item.fields.receiptNumber || `DOC-${index + 1}`;
}

function memoFor(item: InvoiceItem): string {
  const parts = [
    item.fields.invoiceNumber ? `請求書番号:${item.fields.invoiceNumber}` : "",
    item.fields.receiptNumber ? `領収書番号:${item.fields.receiptNumber}` : "",
    item.fields.notes || item.fields.itemName,
  ];
  return parts.filter(Boolean).join(" ");
}

export function invoiceFreeeCsv(items: InvoiceItem[]): string {
  const header = [
    "収支区分",
    "取引日",
    "決済日",
    "取引先",
    "勘定科目",
    "税区分",
    "金額",
    "税額",
    "備考",
    "品目",
    "部門",
    "メモタグ",
  ];
  const rows = items.flatMap((item) => {
    const base = [
      incomeExpenseLabel(item),
      formatJournalDate(item.fields.issueDate),
      formatJournalDate(item.fields.dueDate),
      item.fields.issuer,
      accountCategory(item),
    ] as (string | number)[];
    const details = item.detailRows?.filter((row) => row.itemName.trim() || amountNumber(row.amount)) || [];
    if (details.length) {
      const detailSum = details.reduce((acc, row) => acc + amountNumber(row.amount) || (row.quantity && row.unitPrice ? amountNumber(row.quantity) * amountNumber(row.unitPrice) : 0), 0);
      const target = amountNumber(item.fields.subtotal || item.fields.amount || item.fields.total);
      const balanced = details.map((row) => [
        ...base,
        row.taxRate || item.fields.taxRate || "10%",
        amountNumber(row.amount) || (row.quantity && row.unitPrice ? amountNumber(row.quantity) * amountNumber(row.unitPrice) : ""),
        "",
        memoFor(item) + (row.itemName ? ` ${row.itemName}` : ""),
        "",
        "",
        "",
      ]);
      if (target > 0 && detailSum !== target) {
        balanced.push([
          ...base,
          item.fields.taxRate || "10%",
          target - detailSum,
          "",
          memoFor(item) + "（差額調整）",
          "",
          "",
          "",
        ]);
      }
      return balanced;
    }
    const breakdown = item.taxBreakdown?.filter((entry) => amountNumber(entry.amount) > 0) || [];
    if (breakdown.length >= 2) {
      return breakdown.map((entry) => [
        ...base,
        entry.rate,
        amountNumber(entry.amount) || "",
        "",
        memoFor(item) + `（税率${entry.rate}）`,
        "",
        "",
        "",
      ]);
    }
    const subtotal = amountNumber(item.fields.subtotal || item.fields.amount || item.fields.total);
    const tax = amountNumber(item.fields.tax);
    return [[
      ...base,
      item.fields.taxRate || "10%",
      subtotal || "",
      tax || "",
      memoFor(item),
      "",
      "",
      "",
    ]];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function invoiceMoneyForwardCsv(items: InvoiceItem[]): string {
  const header = [
    "取引No",
    "取引日",
    "借方勘定科目",
    "借方補助科目",
    "借方金額(円)",
    "貸方勘定科目",
    "貸方補助科目",
    "貸方金額(円)",
    "摘要",
  ];
  const rows = items.map((item, index) => {
    const amount = amountNumber(item.fields.total || item.fields.amount || item.fields.subtotal);
    const direction = journalDirection(item);
    const debit = direction === "income"
      ? (item.fields.docType === "receipt" ? "現金" : "売掛金")
      : accountCategory(item);
    const credit = direction === "income"
      ? accountCategory(item)
      : (item.fields.docType === "receipt" ? "現金" : "買掛金");
    return [
      referenceFor(item, index),
      formatJournalDate(item.fields.issueDate),
      debit,
      "",
      amount || "",
      credit,
      item.fields.issuer,
      amount || "",
      memoFor(item),
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function invoiceKintoneCsv(items: InvoiceItem[]): string {
  const header = [
    "種別",
    "発行元",
    "請求書番号",
    "発行日",
    "支払期限",
    "小計（税抜）",
    "消費税",
    "合計（税込）",
    "登録番号",
    "備考",
  ];
  const types = ["*", "*", "*", "*", "*", "NUMBER", "NUMBER", "NUMBER", "*", "*"];
  const rows = items.map((item) => [
    item.fields.docType === "receipt" ? "領収書" : item.fields.docType === "invoice" ? "請求書" : "",
    item.fields.issuer,
    item.fields.invoiceNumber || item.fields.receiptNumber,
    formatJournalDate(item.fields.issueDate),
    formatJournalDate(item.fields.dueDate),
    amountNumber(item.fields.subtotal || item.fields.amount) || "",
    amountNumber(item.fields.tax) || "",
    amountNumber(item.fields.total || item.fields.amount) || "",
    item.fields.registrationNumber,
    item.fields.notes || item.fields.itemName,
  ]);
  return [header, types, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function invoiceYayoiCsv(items: InvoiceItem[]): string {
  const header = [
    "日付",
    "借方科目",
    "借方補助科目",
    "借方金額",
    "貸方科目",
    "貸方補助科目",
    "貸方金額",
    "摘要",
  ];
  const rows = items.map((item, index) => {
    const amount = amountNumber(item.fields.total || item.fields.amount || item.fields.subtotal);
    const direction = journalDirection(item);
    const debit = direction === "income"
      ? (item.fields.docType === "receipt" ? "現金" : "売掛金")
      : accountCategory(item);
    const credit = direction === "income"
      ? accountCategory(item)
      : (item.fields.docType === "receipt" ? "現金" : "買掛金");
    return [
      formatJournalDate(item.fields.issueDate),
      debit,
      "",
      amount || "",
      credit,
      item.fields.issuer,
      amount || "",
      memoFor(item) || referenceFor(item, index),
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function invoiceIssuerSummaryCsv(items: InvoiceItem[]): string {
  const map = new Map<string, { count: number; amount: number }>();
  for (const item of items) {
    const issuer = item.fields.issuer || "未設定";
    const entry = map.get(issuer) || { count: 0, amount: 0 };
    entry.count++;
    entry.amount += amountNumber(item.fields.total || item.fields.amount);
    map.set(issuer, entry);
  }
  const rows = [...map.entries()].map(([issuer, value]) => [issuer, value.count, value.amount]);
  return [["発行元", "件数", "合計金額"], ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function invoiceMonthSummaryCsv(items: InvoiceItem[]): string {
  const map = new Map<string, { count: number; amount: number }>();
  for (const item of items) {
    const month = item.fields.issueDate ? item.fields.issueDate.slice(0, 7) : "未設定";
    const entry = map.get(month) || { count: 0, amount: 0 };
    entry.count++;
    entry.amount += amountNumber(item.fields.total || item.fields.amount);
    map.set(month, entry);
  }
  const rows = [...map.entries()].map(([month, value]) => [month, value.count, value.amount]);
  return [["年月", "件数", "合計金額"], ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
