// 操作者（入力者）情報。電子帳簿保存法のスキャナ保存では「入力者情報」の記録が
// 求められ、電子取引データでも「誰が訂正・削除したか」を説明できる必要がある。
// ここで扱う権限は端末内の運用ルールであり、暗号学的な認証・強制力はない。

export type OperatorRole = "admin" | "staff";

export interface OperatorProfile {
  name: string;
  role: OperatorRole;
  department?: string;
  updatedAt: string;
}

export const OPERATOR_STORAGE_KEY = "ft-invoice-operator";

export const OPERATOR_ROLE_LABELS: Record<OperatorRole, string> = {
  admin: "管理者",
  staff: "担当者",
};

export function isOperatorRole(value: unknown): value is OperatorRole {
  return value === "admin" || value === "staff";
}

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage) return storage;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// 壊れた保存値・外部入力はここで正規化する。名前が空なら「未設定」として null を返す。
export function normalizeOperatorProfile(value: unknown): OperatorProfile | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const name = cleanText(raw.name);
  if (!name) return null;
  const role: OperatorRole = isOperatorRole(raw.role) ? raw.role : "staff";
  const department = cleanText(raw.department);
  const updatedAt = cleanText(raw.updatedAt) || new Date().toISOString();
  return department ? { name, role, department, updatedAt } : { name, role, updatedAt };
}

export function loadOperatorProfile(storage?: Storage | null): OperatorProfile | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(OPERATOR_STORAGE_KEY);
    if (!raw) return null;
    return normalizeOperatorProfile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveOperatorProfile(
  profile: Pick<OperatorProfile, "name"> & Partial<OperatorProfile>,
  storage?: Storage | null
): OperatorProfile | null {
  const normalized = normalizeOperatorProfile({ ...profile, updatedAt: new Date().toISOString() });
  if (!normalized) return null;
  const store = resolveStorage(storage);
  if (!store) return normalized;
  try {
    store.setItem(OPERATOR_STORAGE_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.error("operator profile save failed", err);
  }
  return normalized;
}

export function clearOperatorProfile(storage?: Storage | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(OPERATOR_STORAGE_KEY);
  } catch (err) {
    console.error("operator profile clear failed", err);
  }
}

// 監査イベントへ記録する表示名。部署は任意で「氏名（部署）」の形にする。
export function operatorLabel(profile: OperatorProfile | null | undefined): string {
  if (!profile) return "";
  const name = profile.name.trim();
  if (!name) return "";
  const department = (profile.department || "").trim();
  return department ? `${name}（${department}）` : name;
}

// 破壊的・不可逆な操作は管理者のみ許可する（端末内の運用ルール）。
export type OperatorAction = "purge" | "clear-all" | "backup-restore";

export const ADMIN_ONLY_ACTIONS: readonly OperatorAction[] = ["purge", "clear-all", "backup-restore"];

export function canPerformAction(
  profile: OperatorProfile | null | undefined,
  action: OperatorAction
): boolean {
  if (!ADMIN_ONLY_ACTIONS.includes(action)) return true;
  return profile?.role === "admin";
}
