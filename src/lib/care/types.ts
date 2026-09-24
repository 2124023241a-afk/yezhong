// 介護事業所ボード: 利用者台账・ケア記録・加算チェック
// データは端末内（IndexedDB）にのみ保存される。

export type CareServiceType = "home" | "daycare" | "facility" | "other";

export const CARE_SERVICE_TYPES: { id: CareServiceType; label: string }[] = [
  { id: "home", label: "訪問介護" },
  { id: "daycare", label: "通所介護" },
  { id: "facility", label: "施設入所" },
  { id: "other", label: "その他" },
];

export const CARE_ROLES = ["介護職員", "看護職員", "機能訓練指導員", "その他"];

// よく使う記録の定型文。
export const CARE_RECORD_TEMPLATES = [
  "バイタル測定を実施（血圧・体温・脈拍）",
  "食事介助を実施（食欲良好）",
  "入浴介助を実施",
  "排泄介助を実施",
  "歩行訓練を実施（20分）",
  "口腔ケアを実施",
  "居室環境整備・清掃を実施",
  "家族・ケアマネジャーと連絡調整",
];

export interface CareClient {
  id: string;
  deletedAt?: number;
  name: string;
  serviceType: CareServiceType;
  startDate: string;
  staff: string;
  notes: string;
  createdAt: number;
}

export interface CareRecord {
  id: string;
  deletedAt?: number;
  clientId: string;
  date: string;
  role: string;
  minutes: number;
  content: string;
  createdAt: number;
}

export type CareBillingCategory = "billing" | "receipt" | "addition" | "other";

export const CARE_BILLING_CATEGORIES: { id: CareBillingCategory; label: string }[] = [
  { id: "billing", label: "請求明細" },
  { id: "receipt", label: "領収書" },
  { id: "addition", label: "加算資料" },
  { id: "other", label: "その他" },
];

// ケア記録や利用者負担額とは分離した請求根拠資料。
export interface CareBillingDocument {
  id: string;
  deletedAt?: number;
  clientId?: string;
  month: string;
  issuer: string;
  date: string;
  amount?: number;
  category: CareBillingCategory;
  documentNumber: string;
  registrationNumber: string;
  note: string;
  createdAt: number;
}

export type CheckStatus = "pending" | "ok" | "ng";

export interface CareCheckItem {
  id: string;
  label: string;
  category: "加算" | "体制" | "帳票";
}

export interface CareCheck {
  id: string;
  month: string;
  itemId: string;
  status: CheckStatus;
  note: string;
  updatedAt: number;
}

// 加算チェックの基準項目（月ごとにチェックリストを生成）。
export const CARE_CHECK_ITEMS: CareCheckItem[] = [
  { id: "shotai", label: "処遇改善加算", category: "加算" },
  { id: "tokutei", label: "特定処遇改善加算", category: "加算" },
  { id: "baseup", label: "ベースアップ等支援加算", category: "加算" },
  { id: "keizoku", label: "業務継続加算（感染症・災害対策）", category: "加算" },
  { id: "career", label: "キャリアパス要件（研修・昇給制度）", category: "体制" },
  { id: "kino", label: "個別機能訓練加算", category: "加算" },
  { id: "adl", label: "ADL維持等加算", category: "加算" },
  { id: "kouku", label: "口腔・栄養スクリーニング加算", category: "加算" },
  { id: "kyotaku", label: "居宅療養管理指導（医療連携）", category: "加算" },
  { id: "seikyu", label: "請求資料（領収書・明細書・加算資料）", category: "帳票" },
];

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function newCareId(): string {
  return "cc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
