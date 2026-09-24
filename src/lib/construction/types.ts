// 建設業ボード: 工事台账（工事プロジェクト・工事写真・施工日誌）
// データは端末内（IndexedDB）にのみ保存される。

export type PhotoCategory = "progress" | "safety" | "quality" | "other";

export const PHOTO_CATEGORIES: { id: PhotoCategory; label: string }[] = [
  { id: "progress", label: "進捗写真" },
  { id: "safety", label: "安全巡視" },
  { id: "quality", label: "品質管理" },
  { id: "other", label: "その他" },
];

export interface ConstructionProject {
  id: string;
  deletedAt?: number;
  status?: "preparing" | "active" | "done";
  name: string;
  site: string;
  client: string;
  start: string;
  end: string;
  notes: string;
  amount?: number;
  cost?: number;
  createdAt: number;
}

export interface ConstructionPhoto {
  id: string;
  deletedAt?: number;
  projectId: string;
  dataUrl: string;
  title: string;
  category: PhotoCategory;
  note: string;
  date: string;
  createdAt: number;
}

export interface ConstructionLog {
  id: string;
  deletedAt?: number;
  projectId: string;
  date: string;
  weather: string;
  work: string;
  workers: number;
  machines: string;
  notes: string;
  createdAt: number;
}

export interface ConstructionPhase {
  id: string;
  deletedAt?: number;
  projectId: string;
  name: string;
  start: string;
  end: string;
  done: boolean;
  createdAt: number;
}

export interface ConstructionInspection {
  id: string;
  deletedAt?: number;
  projectId: string;
  date: string;
  item: string;
  result: "ok" | "ng";
  note: string;
  createdAt: number;
}

export type ConstructionCostCategory =
  | "material"
  | "subcontract"
  | "equipment"
  | "expense"
  | "labor"
  | "other";

export const CONSTRUCTION_COST_CATEGORIES: { id: ConstructionCostCategory; label: string }[] = [
  { id: "material", label: "材料費" },
  { id: "subcontract", label: "外注費" },
  { id: "equipment", label: "重機・機械費" },
  { id: "expense", label: "運搬・経費" },
  { id: "labor", label: "労務費" },
  { id: "other", label: "その他" },
];

// 契約金額とは分離した実行原価。請求書・納品書などの原票から作成する。
export interface ConstructionCostDocument {
  id: string;
  deletedAt?: number;
  projectId: string;
  vendor: string;
  date: string;
  amount: number;
  category: ConstructionCostCategory;
  invoiceNumber: string;
  registrationNumber: string;
  taxRate: string;
  note: string;
  createdAt: number;
}

export const WEATHERS = ["晴れ", "曇り", "雨", "雪", "その他"];

export function newProjectId(): string {
  return "cp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
