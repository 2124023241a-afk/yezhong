export type InvoiceQuotaMode = "free" | "tokens" | "unlimited";

export function invoiceQuotaMode(unlimited: boolean, tokenPackEnabled: boolean): InvoiceQuotaMode {
  if (unlimited) return "unlimited";
  return tokenPackEnabled ? "tokens" : "free";
}

export function invoiceQuotaBlocked(
  mode: InvoiceQuotaMode,
  freeRemaining: number,
  tokenRemaining: number
): boolean {
  if (mode === "free") return freeRemaining <= 0;
  if (mode === "tokens") return tokenRemaining <= 0;
  return false;
}
