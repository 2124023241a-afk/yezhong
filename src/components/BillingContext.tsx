import { createContext, useContext } from "react";
import { PRO_LIMITS } from "../config/billing";
import type { BoardId } from "../config/boards";

export interface BillingState {
  isPro: boolean;
  isTokenUser: boolean;
  tokenBalance: number;
  isTrial: boolean;
  trialEndsAt: string | null;
  remaining: number;
  limit: number;
  fileSizeMB: number;
  openUpgrade: () => void;
  activatePro: () => void;
  licenseKey: string | null;
  licenseBusy: boolean;
  activateLicense: (key: string) => Promise<boolean>;
  deactivateLicense: () => Promise<void>;
  removeLicense: () => void;
  boardEntitlements: BoardId[];
  invoicePlan: "invoice_pro" | "invoice_tokens" | null;
  invoiceTokenBalance: number;
  consumeInvoiceToken: () => number;
  consumeProUse: () => boolean;
}

export const BillingContext = createContext<BillingState>({
  isPro: false,
  isTokenUser: false,
  tokenBalance: 0,
  isTrial: false,
  trialEndsAt: null,
  remaining: 3,
  limit: 3,
  fileSizeMB: PRO_LIMITS.fileSizeMB,
  openUpgrade: () => {},
  activatePro: () => {},
  licenseKey: null,
  licenseBusy: false,
  activateLicense: async () => false,
  deactivateLicense: async () => {},
  removeLicense: () => {},
  boardEntitlements: [],
  invoicePlan: null,
  invoiceTokenBalance: 0,
  consumeInvoiceToken: () => 0,
  consumeProUse: () => true,
});

export function useBilling(): BillingState {
  return useContext(BillingContext);
}
