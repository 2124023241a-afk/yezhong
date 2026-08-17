export interface LicenseResult {
  valid: boolean;
  error?: string;
  instanceId?: string;
  plan?: string;
}

const KEY_STORAGE = "ft-license-key";
const INSTANCE_STORAGE = "ft-license-instance";
const GRACE_STORAGE = "ft-license-grace-until";
const PLAN_STORAGE = "ft-license-plan";
const TOKEN_BALANCE_STORAGE = "ft-token-balance";
const INVOICE_TOKEN_BALANCE_STORAGE = "ft-invoice-token-balance";
const INSTANCE_NAME = "shorui-ai-web";
const GRACE_MS = 24 * 60 * 60 * 1000;

export type LicensePlan = "pro" | "tokens" | "invoice_pro" | "invoice_tokens";

export function getStoredLicenseKey(): string | null {
  return localStorage.getItem(KEY_STORAGE);
}

export function getStoredInstanceId(): string | null {
  return localStorage.getItem(INSTANCE_STORAGE);
}

export function getStoredLicensePlan(): LicensePlan | null {
  const raw = localStorage.getItem(PLAN_STORAGE);
  return raw === "tokens" || raw === "pro" || raw === "invoice_pro" || raw === "invoice_tokens"
    ? (raw as LicensePlan)
    : null;
}

export function storeLicensePlan(plan: LicensePlan): void {
  localStorage.setItem(PLAN_STORAGE, plan);
}

export function getStoredTokenBalance(): number {
  const raw = Number(localStorage.getItem(TOKEN_BALANCE_STORAGE));
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

export function storeTokenBalance(balance: number): void {
  localStorage.setItem(TOKEN_BALANCE_STORAGE, String(Math.max(0, Math.floor(balance))));
}

export function getStoredInvoiceTokenBalance(): number {
  const raw = Number(localStorage.getItem(INVOICE_TOKEN_BALANCE_STORAGE));
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

export function storeInvoiceTokenBalance(balance: number): void {
  localStorage.setItem(INVOICE_TOKEN_BALANCE_STORAGE, String(Math.max(0, Math.floor(balance))));
}

export function storeLicense(key: string, instanceId: string): void {
  localStorage.setItem(KEY_STORAGE, key);
  localStorage.setItem(INSTANCE_STORAGE, instanceId);
}

export function storeLicenseGrace(until = Date.now() + GRACE_MS): void {
  localStorage.setItem(GRACE_STORAGE, String(until));
}

export function hasLicenseGrace(): boolean {
  const raw = localStorage.getItem(GRACE_STORAGE);
  const until = raw ? Number(raw) : 0;
  return Number.isFinite(until) && until > Date.now();
}

export function clearStoredLicense(): void {
  localStorage.removeItem(KEY_STORAGE);
  localStorage.removeItem(INSTANCE_STORAGE);
  localStorage.removeItem(GRACE_STORAGE);
  localStorage.removeItem(PLAN_STORAGE);
  localStorage.removeItem(TOKEN_BALANCE_STORAGE);
  localStorage.removeItem(INVOICE_TOKEN_BALANCE_STORAGE);
}

async function callLicense(action: string, body: Record<string, unknown>): Promise<LicenseResult> {
  try {
    const res = await fetch("/api/license", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
    const data = (await res.json().catch(() => ({}))) as LicenseResult & { activated?: boolean };
    if (!res.ok) return { valid: false, error: data.error || "License service unavailable" };
    return {
      valid: action === "activate" ? !!data.activated : !!data.valid,
      error: data.error,
      instanceId: data.instanceId,
      plan: data.plan,
    };
  } catch {
    return { valid: false, error: "Network error while checking license" };
  }
}

export function activateLicense(key: string): Promise<LicenseResult> {
  return callLicense("activate", { key, instance: INSTANCE_NAME });
}

export function validateLicense(key: string, instanceId?: string): Promise<LicenseResult> {
  return callLicense("validate", { key, instanceId });
}

export function deactivateLicense(key: string, instanceId: string): Promise<LicenseResult> {
  return callLicense("deactivate", { key, instanceId });
}
