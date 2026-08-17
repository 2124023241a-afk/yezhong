export type ModuleStatus = "active" | "planned";

export interface OfficeModule {
  id: string;
  name: string;
  description: string;
  includedIn: string;
  features: string[];
  status: ModuleStatus;
  plan?: "pro" | "invoice_pro" | "expense_pro" | "labor_pro" | "reports_pro";
}

export const OFFICE_MODULES: OfficeModule[] = [
  {
    id: "documents",
    name: "書類変換",
    description: "Word・PDF・画像の変換、結合、分割、圧縮、透かし。",
    includedIn: "書類AI Pro",
    features: ["Word ⇄ PDF / HTML / TXT", "PDF結合・分割・画像化", "画像圧縮・形式変換"],
    status: "active",
    plan: "pro",
  },
  {
    id: "invoice",
    name: "請求書・領収書AI",
    description: "OCRで請求書・領収書をデータ化し、会計ソフトへ書き出し。",
    includedIn: "請求書AI Pro",
    features: ["日本語OCR・版式テンプレート", "freee・弥生・Money Forward CSV", "登録番号チェック・電子帳簿パック"],
    status: "active",
    plan: "invoice_pro",
  },
  {
    id: "expense",
    name: "経費精算入力",
    description: "領収書から経費精算システムへの入力を補助。",
    includedIn: "準備中",
    features: ["撮影 → 経費データ化", "経費精算システム連携", "月次集計レポート"],
    status: "planned",
  },
  {
    id: "labor",
    name: "労務書類",
    description: "雇用契約書・労働条件通知書・社会保険届の草稿作成。",
    includedIn: "準備中",
    features: ["雇用契約書ドラフト", "労働条件通知書", "社会保険届サポート"],
    status: "planned",
  },
  {
    id: "reports",
    name: "帳票・報告書",
    description: "定型帳票の生成と社内文書の一元管理。",
    includedIn: "準備中",
    features: ["定型帳票生成", "社内書類テンプレート", "管理・検索"],
    status: "planned",
  },
];
