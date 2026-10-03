// 小売・飲食経費ボード: 仕入・経費台帳と月次集計
// データは端末内（IndexedDB）にのみ保存される。

export type ExpenseCategory =
  | "shiiire"
  | "personnel"
  | "utility"
  | "comm"
  | "consumables"
  | "travel"
  | "outsource"
  | "rent"
  | "other";

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; label: string }[] = [
  { id: "shiiire", label: "仕入" },
  { id: "personnel", label: "人件費" },
  { id: "utility", label: "光熱費" },
  { id: "comm", label: "通信費" },
  { id: "consumables", label: "消耗品" },
  { id: "travel", label: "交通費" },
  { id: "outsource", label: "外注費" },
  { id: "rent", label: "賃借料" },
  { id: "other", label: "その他" },
];

export type PayMethod = "cash" | "card" | "transfer" | "other";

export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: "cash", label: "現金" },
  { id: "card", label: "カード" },
  { id: "transfer", label: "振込" },
  { id: "other", label: "その他" },
];

export interface RetailExpense {
  id: string;
  deletedAt?: number;
  date: string;
  category: ExpenseCategory;
  payMethod: PayMethod;
  amount: number;
  vendor: string;
  note: string;
  taxRate?: "8" | "10" | "none";
  createdAt: number;
}

export interface ExpenseSummaryRow {
  category: ExpenseCategory;
  label: string;
  count: number;
  total: number;
}

export function newRetailId(): string {
  return "rx-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export interface RetailRevenue {
  id: string;
  deletedAt?: number;
  date: string;
  amount: number;
  customer: string;
  note: string;
  createdAt: number;
}
