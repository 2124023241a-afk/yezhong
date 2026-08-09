export interface Plan {
  id: string;
  name: string;
  tagline: string;
  price: string;
  period: string;
  features: string[];
  cta: string;
  recommended?: boolean;
  linkKey: "monthly" | "annual" | "tokens" | "lifetime";
}

export const FREE_LIMITS = {
  fileSizeMB: 20,
  dailyConversions: 3,
};

export const PRO_LIMITS = {
  fileSizeMB: 200,
};

export const TRIAL_DAYS = 7;
export const TOKEN_PACK_CONVERSIONS = 50;

// Checkout links can be set at build time through VITE_PAYMENT_* env vars or
// edited directly here. Creem hosted checkouts are the default for personal
// merchants; Stripe or Paddle links also work.
const env = import.meta.env as Record<string, string | undefined>;
export const SUPPORT_EMAIL = env.VITE_SUPPORT_EMAIL || "support@formattoolkit.app";
export const CUSTOMER_PORTAL_URL =
  env.VITE_CUSTOMER_PORTAL_URL || "https://www.creem.io/my-orders/login";
export const PAYMENT_LINKS: Record<Plan["linkKey"], string> = {
  monthly: env.VITE_PAYMENT_MONTHLY || "https://example.com/checkout/format-toolkit-pro-monthly",
  annual: env.VITE_PAYMENT_ANNUAL || "https://example.com/checkout/format-toolkit-pro-annual",
  tokens: env.VITE_PAYMENT_TOKENS || "https://example.com/checkout/format-toolkit-50-tokens",
  lifetime: env.VITE_PAYMENT_LIFETIME || "https://example.com/checkout/format-toolkit-lifetime",
};

// The demo bypass only shows in local development unless explicitly enabled.
export const DEMO_PRO_ENABLED = import.meta.env.DEV || env.VITE_ENABLE_DEMO_PRO === "1";

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Try every tool, at your own pace",
    price: "$0",
    period: "forever",
    features: [
      "3 Pro conversions per day",
      "Files up to 20 MB",
      "Core multi-file tools included",
      "All basic format tools",
      "100% local processing",
    ],
    cta: "Current plan",
    linkKey: "monthly",
  },
  {
    id: "pro-monthly",
    name: "Pro Monthly",
    tagline: "Flexible access for occasional batches",
    price: "$6.99",
    period: "/month",
    features: [
      "Unlimited conversions",
      "Files up to 200 MB",
      "Batch processing",
      "All OCR languages",
      "Priority support",
    ],
    cta: "Get Pro Monthly",
    linkKey: "monthly",
  },
  {
    id: "pro-annual",
    name: "Pro Annual",
    tagline: "Best value for daily work",
    price: "$4.99",
    period: "/month, billed $59.88/year",
    features: [
      "Everything in Pro Monthly",
      "2 months free vs monthly",
      "Early access to new tools",
      "Priority support",
    ],
    cta: "Get Pro Annual",
    recommended: true,
    linkKey: "annual",
  },
  {
    id: "tokens",
    name: "50 Conversions",
    tagline: "Pay only when you need it",
    price: "$9.99",
    period: "one-time",
    features: [
      "50 Pro conversions",
      "Files up to 200 MB",
      "Never expires",
      "Batch mode included",
    ],
    cta: "Buy Token Pack",
    linkKey: "tokens",
  },
  {
    id: "lifetime",
    name: "Lifetime",
    tagline: "One payment, yours forever",
    price: "$99",
    period: "one-time",
    features: [
      "Unlimited Pro forever",
      "All future tools",
      "Lifetime priority support",
    ],
    cta: "Buy Lifetime",
    linkKey: "lifetime",
  },
];

export function isConfiguredCheckout(url: string): boolean {
  return url.length > 0 && !url.includes("example.com");
}
