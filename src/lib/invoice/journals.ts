// 取引から勘定科目を推定する簡易仕訳エンジン。
// 会計・各ボードの取引データに科目を自動付与する。

export interface JournalSuggestion {
  debit: string;
  credit: string;
  note: string;
}

const EXPENSE_ACCOUNTS: Record<string, string> = {
  shiiire: "仕入",
  personnel: "給料賃金",
  utility: "水道光熱費",
  comm: "通信費",
  consumables: "消耗品費",
  travel: "旅費交通費",
  outsource: "外注費",
  rent: "地代家賃",
  other: "雑費",
};

const PAY_ACCOUNTS: Record<string, string> = {
  cash: "現金",
  card: "預金",
  transfer: "預金",
  other: "未払金",
};

export function suggestJournal(opts: {
  direction: "income" | "expense" | "unset";
  amount: number;
  category?: string;
  paymentMethod?: string;
  notes?: string;
}): JournalSuggestion {
  if (opts.direction === "income") {
    return { debit: "売掛金", credit: "売上高", note: opts.notes || "" };
  }
  const debit = EXPENSE_ACCOUNTS[opts.category || ""] || "経費";
  const credit = PAY_ACCOUNTS[opts.paymentMethod || ""] || "現金";
  return { debit, credit, note: opts.notes || "" };
}

export function journalLabel(s: JournalSuggestion): string {
  return `${s.debit} / ${s.credit}`;
}