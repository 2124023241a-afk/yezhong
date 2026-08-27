// localStorage 上のクォータ・トークン残高への安易な改ざんを防ぐ軽量チェックサム。
// 完全な防護ではない（devtools で再計算可能）が、数値を直接書き換えるだけの
// 操作を無効化し、誤操作やスクリプトによる変更に耐性を持たせる。

const SALT = "shorui-ai-v1-tamper";

function fnv(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function signValue(v: number | string): string {
  return fnv(SALT + "|" + String(v)).toString(36);
}

export function isSignedValue(v: number | string, sig: string): boolean {
  return sig === signValue(v);
}

export interface SignedValue {
  v: number;
  c: string;
}

export function wrapSigned(value: number): SignedValue {
  const v = Math.max(0, Math.floor(value));
  return { v, c: signValue(v) };
}

export function readSigned(raw: string | null): number {
  if (raw == null) return 0;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && "v" in parsed && "c" in (parsed as SignedValue)) {
      const { v, c } = parsed as SignedValue;
      if (typeof v === "number" && Number.isFinite(v) && isSignedValue(v, c)) {
        return Math.max(0, Math.floor(v));
      }
      return 0;
    }
  } catch {
    /* fall through */
  }
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}