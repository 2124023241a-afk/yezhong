// プラットフォームの「業種別ボード」定義。
// 各ボードは共通のコアエンジン（端内OCR・台帳・帳票作成・月次締め）を
// 使い、書類タイプ・導出・帳票・業界知識だけを差し替える。
// 新しい業種を追加する = ここに設定を1つ足す（コアは変えない）。

export type BoardId = "accounting" | "construction" | "care" | "logistics" | "retail";

export interface BoardDiscount {
  minBoards: number;
  rate: string;
  label: string;
}

export interface BoardConfig {
  id: BoardId;
  name: string;
  tagline: string;
  desc: string;
  status: "active" | "beta" | "planned";
  docTypes: string[];
  exports: string[];
  reports: string[];
  priceMonthly: string;
  priceUnit: string;
  priceNote: string;
  icon: string;
  theme: string;
}

// 正式提供後の複数ボード契約で適用する予定の割引。
export const BOARD_DISCOUNTS: BoardDiscount[] = [
  { minBoards: 2, rate: "85%", label: "正式提供後：2ボード以上で15%OFF" },
  { minBoards: 3, rate: "70%", label: "正式提供後：3ボード以上で30%OFF" },
];

export const BOARDS: BoardConfig[] = [
  {
    id: "accounting",
    name: "会計・記帳代行版",
    tagline: "請求書・領収書を端末内でデータ化し、会計ソフトへ",
    desc: "記帳代行・税理士事務所向け。複数顧客の完全分離管理、仕訳用CSV（freee・弥生・マネーフワード）、月次締め・月報、電子帳簿保存法対応パック。",
    status: "active",
    docTypes: ["請求書", "領収書", "見積書", "納品書", "銀行明細"],
    exports: ["freee CSV", "弥生 CSV", "マネーフワード CSV", "Excel", "kintone CSV"],
    reports: ["取引台帳", "月次締め", "月報（CSV/PDF）", "回収予定表", "電子帳簿保存法パック"],
    priceMonthly: "¥30,000~",
    priceUnit: "/月（1契約・お問い合わせ）",
    priceNote: "事務所向けプラン",
    icon: "calculator",
    theme: "#8ab98f",
  },
  {
    id: "construction",
    name: "建設業版",
    tagline: "工事の見積・請求・労務書類を端末内で",
    desc: "中小建設業者向け。見積書・請求書の作成、工事台帳、労務関連書類の整理を備え、標準の帳票処理は端末内で実行。業種AI・帳票作成をそのまま活用。",
    status: "beta",
    docTypes: ["見積書", "請求書", "納品書", "労務関係書類"],
    exports: ["CSV", "Excel"],
    reports: ["工事台帳", "月次集計"],
    priceMonthly: "β参加無料",
    priceUnit: "検証枠50件まで",
    priceNote: "β検証プログラム",
    icon: "factory",
    theme: "#b45309",
  },
  {
    id: "care",
    name: "介護事業所版",
    tagline: "領収書・加算資料の整理と請求漏れ防止",
    desc: "介護事業所向け。領収書のデータ化、加算要件チェック、請求資料の整理。標準処理は端末内で、外部連携を使う場合のみ対象データの送信先を明示します。",
    status: "beta",
    docTypes: ["領収書", "加算資料", "明細書"],
    exports: ["CSV", "Excel"],
    reports: ["経費台帳", "加算チェックリスト"],
    priceMonthly: "β参加無料",
    priceUnit: "検証枠50件まで",
    priceNote: "β検証プログラム",
    icon: "stethoscope",
    theme: "#3b82f6",
  },
  {
    id: "logistics",
    name: "物流・運送版",
    tagline: "納品書・運賃請求を端末内で",
    desc: "中小運送業者向け。納品書・運行記録のデータ化、運賃請求書の作成。",
    status: "beta",
    docTypes: ["納品書", "運行記録", "請求書"],
    exports: ["CSV", "Excel"],
    reports: ["運行台帳", "月次集計"],
    priceMonthly: "β参加無料",
    priceUnit: "検証枠50件まで",
    priceNote: "β検証プログラム",
    icon: "truck",
    theme: "#4f46e5",
  },
  {
    id: "retail",
    name: "小売・飲食経費版",
    tagline: "仕入請求書・レシートをすぐデータ化",
    desc: "個人事業主・小規模店舗向け。仕入請求書やレシートを端末内でデータ化し、経費台帳を作成。",
    status: "beta",
    docTypes: ["仕入請求書", "レシート", "領収書"],
    exports: ["CSV", "Excel"],
    reports: ["経費台帳", "月次集計"],
    priceMonthly: "β参加無料",
    priceUnit: "検証枠50件まで",
    priceNote: "β検証プログラム",
    icon: "shopping",
    theme: "#0d9488",
  },
];

export const DEFAULT_BOARD: BoardId = "accounting";

export function boardById(id: BoardId): BoardConfig {
  return BOARDS.find((b) => b.id === id) || BOARDS[0];
}

export function isBoardOpen(board: BoardConfig): boolean {
  return board.status === "active" || board.status === "beta";
}

// βボードの無料トライアル上限（有効なコア記録数）。超えると新規追加をブロックする。
export const BOARD_TRIAL_LIMIT = 50;
export const BOARD_TRIAL_WARN = 40;

export interface BoardRecord {
  deletedAt?: number;
}

// ゴミ箱内の記録は検証枠を消費しない。複数コレクションをまとめて数える。
export function countActiveBoardRecords(...groups: ReadonlyArray<ReadonlyArray<BoardRecord>>): number {
  let count = 0;
  for (const group of groups) {
    for (const record of group) {
      if (record.deletedAt == null) count++;
    }
  }
  return count;
}

export function boardTrialRemaining(activeCount: number): number {
  return Math.max(0, BOARD_TRIAL_LIMIT - Math.max(0, Math.floor(activeCount)));
}

export function trimToBoardTrial<T>(rows: readonly T[], activeCount: number): T[] {
  return rows.slice(0, boardTrialRemaining(activeCount));
}

export function trialFull(count: number): boolean {
  return count >= BOARD_TRIAL_LIMIT;
}

export function trialNearLimit(count: number): boolean {
  return count >= BOARD_TRIAL_WARN;
}

// ボードを開いたときに遷移するワークスペースのルート。
export function routeForBoard(board: BoardConfig): string | null {
  if (!isBoardOpen(board)) return null;
  const map: Record<BoardId, string> = {
    accounting: "invoice",
    construction: "construction",
    care: "care",
    logistics: "logistics",
    retail: "retail",
  };
  return map[board.id];
}
