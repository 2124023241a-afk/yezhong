// 取引から勘定科目を推定する仕訳エンジン。
// 勘定科目マスタ（ユーザー編集可）を端内に保持し、収支・カテゴリ・支払方法から
// 借方/貸方を自動で提案する。

export interface JournalSuggestion {
  debit: string;
  credit: string;
  note: string;
}

export interface AccountMaster {
  incomeDebit: string;
  incomeCredit: string;
  expenseCategories: Record<string, string>;
  payMethods: Record<string, string>;
}

export const DEFAULT_EXPENSE_ACCOUNTS: Record<string, string> = {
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

export const DEFAULT_PAY_ACCOUNTS: Record<string, string> = {
  cash: "現金",
  card: "預金",
  transfer: "預金",
  other: "未払金",
};

export const DEFAULT_MASTER: AccountMaster = {
  incomeDebit: "売掛金",
  incomeCredit: "売上高",
  expenseCategories: { ...DEFAULT_EXPENSE_ACCOUNTS },
  payMethods: { ...DEFAULT_PAY_ACCOUNTS },
};

const MASTER_KEY = "ft-account-master";

export function loadAccountMaster(): AccountMaster {
  try {
    const raw = localStorage.getItem(MASTER_KEY);
    if (!raw) return { ...DEFAULT_MASTER };
    const c = JSON.parse(raw) as Partial<AccountMaster>;
    return {
      incomeDebit: typeof c.incomeDebit === "string" ? c.incomeDebit : DEFAULT_MASTER.incomeDebit,
      incomeCredit: typeof c.incomeCredit === "string" ? c.incomeCredit : DEFAULT_MASTER.incomeCredit,
      expenseCategories: { ...DEFAULT_MASTER.expenseCategories, ...(c.expenseCategories || {}) },
      payMethods: { ...DEFAULT_MASTER.payMethods, ...(c.payMethods || {}) },
    };
  } catch {
    return { ...DEFAULT_MASTER };
  }
}

export function saveAccountMaster(m: AccountMaster): void {
  try {
    localStorage.setItem(MASTER_KEY, JSON.stringify(m));
  } catch {}
}

export function suggestJournal(
  opts: {
    direction: "income" | "expense" | "unset";
    amount: number;
    category?: string;
    paymentMethod?: string;
    notes?: string;
  },
  master: AccountMaster = loadAccountMaster()
): JournalSuggestion {
  if (opts.direction === "income") {
    return { debit: master.incomeDebit, credit: master.incomeCredit, note: opts.notes || "" };
  }
  const debit = master.expenseCategories[opts.category || ""] || "経費";
  const credit = master.payMethods[opts.paymentMethod || ""] || "現金";
  return { debit, credit, note: opts.notes || "" };
}

export function journalLabel(s: JournalSuggestion): string {
  return `${s.debit} / ${s.credit}`;
}