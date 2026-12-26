export interface LicenseResult {
  valid: boolean;
  error?: string;
  instanceId?: string;
  plan?: string;
  boards?: BoardId[];
  checked?: boolean;
  serverStatus?: number;
}

import type { BoardId } from "../config/boards";
import { clearBoardEntitlements, normalizeBoardEntitlements } from "./subscriptions.ts";

const KEY_STORAGE = "ft-license-key";
const INSTANCE_STORAGE = "ft-license-instance";
const GRACE_STORAGE = "ft-license-grace-until";
const PLAN_STORAGE = "ft-license-plan";
const TOKEN_BALANCE_STORAGE = "ft-token-balance";
const INVOICE_TOKEN_BALANCE_STORAGE = "ft-invoice-token-balance";
const INSTANCE_NAME = "shorui-ai-web";
const GRACE_MS = 24 * 60 * 60 * 1000;
import { readSigned, wrapSigned } from "./tamper.ts";

export type LicensePlan = "pro" | "tokens" | "invoice_pro" | "invoice_tokens" | "board";

export function getStoredLicenseKey(): string | null {
  return localStorage.getItem(KEY_STORAGE);
}

export function getStoredInstanceId(): string | null {
  return localStorage.getItem(INSTANCE_STORAGE);
}

export function getStoredLicensePlan(): LicensePlan | null {
  const raw = localStorage.getItem(PLAN_STORAGE);
  return raw === "tokens" || raw === "pro" || raw === "invoice_pro" || raw === "invoice_tokens" || raw === "board"
    ? (raw as LicensePlan)
    : null;
}

export function storeLicensePlan(plan: LicensePlan): void {
  localStorage.setItem(PLAN_STORAGE, plan);
}

export function getStoredTokenBalance(): number {
  return readSigned(localStorage.getItem(TOKEN_BALANCE_STORAGE));
}

export function storeTokenBalance(balance: number): void {
  localStorage.setItem(TOKEN_BALANCE_STORAGE, JSON.stringify(wrapSigned(balance)));
}

export function getStoredInvoiceTokenBalance(): number {
  return readSigned(localStorage.getItem(INVOICE_TOKEN_BALANCE_STORAGE));
}

export function storeInvoiceTokenBalance(balance: number): void {
  localStorage.setItem(INVOICE_TOKEN_BALANCE_STORAGE, JSON.stringify(wrapSigned(balance)));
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
  clearBoardEntitlements();
}

async function callLicense(action: string, body: Record<string, unknown>): Promise<LicenseResult> {
  try {
    const res = await fetch("/api/license", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
    const data = (await res.json().catch(() => null)) as
      | (LicenseResult & { activated?: boolean })
      | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { valid: false, checked: false, error: "License service returned an invalid response" };
    }
    if (!res.ok) {
      return {
        valid: false,
        checked: true,
        serverStatus: res.status,
        error: data.error || "License service unavailable",
      };
    }
    const valid = action === "deactivate"
      ? true
      : action === "activate"
        ? !!data.activated
        : !!data.valid;
    return {
      valid,
      checked: true,
      serverStatus: res.status,
      error: data.error || (valid ? undefined : "License is not active"),
      instanceId: data.instanceId,
      plan: data.plan,
      boards: normalizeBoardEntitlements(data.boards),
    };
  } catch {
    return { valid: false, checked: false, error: "Network error while checking license" };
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
