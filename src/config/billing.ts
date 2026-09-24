export interface Plan {
  id: string;
  name: string;
  tagline: string;
  price: string;
  period: string;
  features: string[];
  cta: string;
  recommended?: boolean;
  saving?: string;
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

const env = import.meta.env as Record<string, string | undefined>;
export const SUPPORT_EMAIL = env.VITE_SUPPORT_EMAIL || "";
export const CUSTOMER_PORTAL_URL = env.VITE_CUSTOMER_PORTAL_URL || "";
export const BUSINESS_NAME = env.VITE_BUSINESS_NAME || "[事業者名を設定してください]";
export const BUSINESS_ADDRESS = env.VITE_BUSINESS_ADDRESS || "[所在地を設定してください]";
export const BUSINESS_PHONE = env.VITE_BUSINESS_PHONE || "[電話番号を設定してください]";
export const PAYMENT_LINKS: Record<Plan["linkKey"], string> = {
  monthly: env.VITE_PAYMENT_MONTHLY || "",
  annual: env.VITE_PAYMENT_ANNUAL || "",
  tokens: env.VITE_PAYMENT_TOKENS || "",
  lifetime: env.VITE_PAYMENT_LIFETIME || "",
};

// The demo bypass only shows in local development unless explicitly enabled.
export const DEMO_PRO_ENABLED = import.meta.env.DEV || env.VITE_ENABLE_DEMO_PRO === "1";

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "無料",
    tagline: "基本ツールをいつでも無料で",
    price: "¥0",
    period: "無料",
    features: [
      "1日3回のPro変換枠",
      "1ファイル20MBまで",
      "基本ツールをすべて利用",
      "主要な複数ファイル操作",
      "100%端末内処理",
    ],
    cta: "現在のプラン",
    linkKey: "monthly",
  },
  {
    id: "pro-annual",
    name: "Pro 年額",
    tagline: "毎日使うなら年払いがお得",
    price: "¥9,800",
    period: "/年（月額換算 ¥817）",
    features: [
      "Pro 月額の全機能",
      "月額より約2か月分お得",
      "新機能への早期アクセス",
      "優先サポート",
    ],
    cta: "Pro 年額を購入",
    recommended: true,
    saving: "2か月分お得",
    linkKey: "annual",
  },
  {
    id: "pro-monthly",
    name: "Pro 月額",
    tagline: "まとめて作業するときに便利な月額プラン",
    price: "¥980",
    period: "/月",
    features: [
      "変換回数無制限",
      "1ファイル200MBまで",
      "バッチ処理",
      "全OCR言語",
      "優先サポート",
    ],
    cta: "Pro 月額を購入",
    linkKey: "monthly",
  },
  {
    id: "tokens",
    name: "50回パック",
    tagline: "必要なときだけ使える一回払い",
    price: "¥1,980",
    period: "買い切り",
    features: [
      "Pro変換50回分",
      "1ファイル200MBまで",
      "有効期限なし",
      "バッチ処理込み",
    ],
    cta: "50回パックを購入",
    saving: "1回あたり ¥39.6",
    linkKey: "tokens",
  },
  {
    id: "lifetime",
    name: "Lifetime",
    tagline: "長期利用向けの買い切りプラン",
    price: "¥29,800",
    period: "買い切り",
    features: [
      "Proをずっと無制限で利用",
      "年額プラン約3年分で以降ずっと利用",
      "今後追加されるツールも含む",
      "Lifetime優先サポート",
    ],
    cta: "Lifetimeを購入",
    linkKey: "lifetime",
  },
];

export function isConfiguredCheckout(url: string): boolean {
  return (
    /^https:\/\/.+/i.test(url) &&
    !/example\.[a-z]{2,}|prod_{2,}x|your-domain|YOUR_/i.test(url)
  );
}
