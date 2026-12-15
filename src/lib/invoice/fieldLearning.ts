// フィールド学習: ユーザーの修正・確定値を取引先×項目ごとに統計し、
// 次回の自動候補として再利用する。「使うほど正確になる」データ壁垒。
// 保存は端内(localStorage)。外部送信なし。

export interface LearnedEntry {
  value: string;
  count: number;
  updatedAt: number;
}

// issuer -> fieldKey -> value -> count
type FieldCounts = Record<string, Record<string, number>>;
type Store = Record<string, FieldCounts>;

const KEY_PREFIX = "gyoshuai.fieldLearning.v1.";
const DEFAULT_MIN = 2;
export const LEARNABLE_FIELDS = ["category", "taxRate", "paymentMethod", "itemName", "bankInfo"] as const;

function storageKey(clientId: string): string {
  return KEY_PREFIX + (clientId || "default");
}

function load(clientId: string): Store {
  try {
    const raw = localStorage.getItem(storageKey(clientId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function save(clientId: string, store: Store): void {
  try {
    localStorage.setItem(storageKey(clientId), JSON.stringify(store));
  } catch (err) {
    console.error("fieldLearning save failed", err);
  }
}

// ユーザーがフィールド値を確定/編集したときに記録する。
export function recordFieldValue(clientId: string, issuer: string, field: string, value: string): void {
  const cleanIssuer = (issuer || "").trim();
  const cleanValue = (value || "").trim();
  if (!cleanIssuer || !cleanValue) return;
  if (!(LEARNABLE_FIELDS as readonly string[]).includes(field)) return;
  const store = load(clientId);
  const fields = store[cleanIssuer] || (store[cleanIssuer] = {});
  const counts = fields[field] || (fields[field] = {});
  counts[cleanValue] = (counts[cleanValue] || 0) + 1;
  fields[field] = counts;
  save(clientId, store);
}

// 取引先の指定フィールドについて、閾値以上の最頻値を返す（信頼できる学習値のみ）。
export function getLearnedValue(
  clientId: string,
  issuer: string,
  field: string,
  minCount = DEFAULT_MIN
): LearnedEntry | null {
  const cleanIssuer = (issuer || "").trim();
  if (!cleanIssuer) return null;
  const counts = load(clientId)[cleanIssuer]?.[field];
  if (!counts) return null;
  let bestValue = "";
  let bestCount = 0;
  for (const [value, count] of Object.entries(counts)) {
    if (count > bestCount) {
      bestCount = count;
      bestValue = value;
    }
  }
  if (bestCount < minCount || !bestValue) return null;
  return { value: bestValue, count: bestCount, updatedAt: Date.now() };
}

// 取引先の全学習フィールド（候補提示用）。
export function getLearnedFields(
  clientId: string,
  issuer: string,
  minCount = DEFAULT_MIN
): { field: string; value: string; count: number }[] {
  const result: { field: string; value: string; count: number }[] = [];
  for (const field of LEARNABLE_FIELDS) {
    const entry = getLearnedValue(clientId, issuer, field, minCount);
    if (entry) result.push({ field, value: entry.value, count: entry.count });
  }
  return result;
}

// 取引先の学習データを消去（データ主権: ユーザーが削除可能）。
export function clearLearned(clientId: string, issuer?: string): void {
  if (!issuer) {
    save(clientId, {});
    return;
  }
  const store = load(clientId);
  delete store[issuer.trim()];
  save(clientId, store);
}
