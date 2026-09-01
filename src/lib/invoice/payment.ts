// 入金消込: 銀行明細CSVから未収請求と自動照合する。

import type { InvoiceItem } from "./types";

export interface BankRow {
  date: string;
  amount: number;
  name: string;
}

export interface ReconcileMatch {
  itemId: string;
  date: string;
  amount: number;
  source: string;
}

function amountOf(item: InvoiceItem): number {
  const raw = item.fields?.amount || item.fields?.total || item.fields?.subtotal || "";
  const n = parseInt(String(raw).replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

// 銀行明細CSVを解析（ヘッダ自動判別、金額・日付・取引先を抽出）。
export function parseBankCsv(text: string): BankRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: BankRow[] = [];
  const dateRe = /(\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}[/.-]\d{1,2})/;

  for (const line of lines) {
    const cols = line.split(/[,\t]/).map((c) => c.replace(/^"|"$/g, "").trim());
    const amountCandidates: number[] = [];
    for (const col of cols) {
      const cleaned = col.replace(/[,]/g, "").replace(/[−]/g, "-");
      if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
        const num = parseFloat(cleaned);
        if (Number.isFinite(num) && num !== 0) amountCandidates.push(num);
      }
    }
    // 入金側（正の金額）のみ扱う。
    const amount = amountCandidates.find((a) => a > 0);
    if (amount === undefined) continue;
    const dateMatch = cols.map((c) => c.match(dateRe)).find((m) => m);
    const date = dateMatch ? dateMatch[1].replace(/[/\-.]/g, "/") : "";
    const name = cols.find((c) => c && !dateRe.test(c) && !/^[-−]?\d+/.test(c)) || "";
    rows.push({ date, amount, name });
  }
  return rows;
}

// 未収の売上請求（income）と銀行明細を金額で照合する。
export function autoReconcile(items: InvoiceItem[], rows: BankRow[]): { matched: ReconcileMatch[]; unmatched: BankRow[] } {
  const unpaid = items.filter(
    (i) => i.fields?.direction === "income" && i.paymentStatus !== "paid" && (i.status === "confirmed" || i.status === "review")
  );
  const used = new Set<string>();
  const matched: ReconcileMatch[] = [];
  const matchedIndexes = new Set<number>();
  rows.forEach((row, idx) => {
    const hit = unpaid.find((u) => !used.has(u.id) && amountOf(u) === row.amount);
    if (hit) {
      used.add(hit.id);
      matchedIndexes.add(idx);
      matched.push({ itemId: hit.id, date: row.date, amount: row.amount, source: row.name || "銀行入金" });
    }
  });
  const unmatched = rows.filter((_, i) => !matchedIndexes.has(i));
  return { matched, unmatched };
}

export function buildReconcileCsv(matched: ReconcileMatch[]): string {
  const rows = matched.map((m) => [m.date, m.source, m.amount, "消込済み"]);
  return [["入金日", "取引先", "金額", "状態"], ...rows]
    .map((r) => r.map((v) => (typeof v === "string" && /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(","))
    .join("\r\n");
}