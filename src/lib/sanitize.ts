// IndexedDB から読み込んだデータの軽量スキーマ検証。
// 壊れた・手書きされたデータでもアプリが落ちないようにする。

export function isRecord(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

export function hasStringId(x: unknown): x is { id: string } {
  return isRecord(x) && typeof x.id === "string";
}

export function sanitizeArray<T>(raw: unknown, isItem: (x: unknown) => boolean): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is T => isItem(x));
}

// 既知の列挙値に落とし込む（未知の値は既定値へ）。
export function fallbackEnum<T extends string>(value: unknown, known: readonly T[], fallback: T): T {
  return typeof value === "string" && (known as readonly string[]).includes(value) ? (value as T) : fallback;
}