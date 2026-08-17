export type RegistrationStatus = "valid" | "invalid" | "empty";

export interface RegistrationValidation {
  status: RegistrationStatus;
  normalized: string;
}

export function normalizeRegistrationNumber(value: string): string {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[Ａ-Ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s\-－]/g, "")
    .toUpperCase();
}

export function validateRegistrationNumber(value: string): RegistrationValidation {
  const normalized = normalizeRegistrationNumber(value);
  if (!normalized) return { status: "empty", normalized };
  return {
    status: /^T\d{13}$/.test(normalized) ? "valid" : "invalid",
    normalized,
  };
}

export function roundAmount(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function taxFromSubtotal(subtotal: number, ratePercent: number): number {
  return roundAmount(subtotal * ratePercent / 100);
}

export function totalFromSubtotal(subtotal: number, ratePercent: number): number {
  return roundAmount(subtotal + taxFromSubtotal(subtotal, ratePercent));
}

export function subtotalFromTotal(total: number, ratePercent: number): number {
  return roundAmount(total * 100 / (100 + ratePercent));
}
