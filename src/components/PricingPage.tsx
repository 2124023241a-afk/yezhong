import { Check, CheckCircle2, Clock, Crown, Globe, ShieldCheck, Sparkles, Table2, Zap } from "lucide-react";
import { DEMO_PRO_ENABLED, PLANS, PAYMENT_LINKS, SUPPORT_EMAIL, isConfiguredCheckout } from "../config/billing";
import type { Plan } from "../config/billing";
import { OFFICE_MODULES } from "../config/modules";
import { useToast } from "./useToast";
import LicenseManager from "./LicenseManager";
import { useAppLocale } from "./useAppLocale";
import type { AppLocale } from "../lib/i18n";
import { trackEvent } from "../lib/analytics";

interface Props {
  isPro: boolean;
  isTrial: boolean;
  isTokenUser: boolean;
  tokenBalance: number;
  trialEndsAt: string | null;
  remaining: number;
  limit: number;
  onActivatePro: () => void;
  checkoutSuccess?: boolean;
}

const COMPARISON_JA: [string, string, string][] = [
  ["1日の変換回数", "3回", "無制限"],
  ["最大ファイルサイズ", "20MB", "200MB"],
  ["複数ファイル操作", "一部ツール", "全バッチツール"],
  ["ZIP一括ダウンロード", "なし", "あり"],
  ["OCR言語", "基本", "全言語"],
  ["優先サポート", "なし", "あり"],
];

const COMPARISON_EN: [string, string, string][] = [
  ["Daily conversions", "3", "Unlimited"],
  ["Max file size", "20 MB", "200 MB"],
  ["Multi-file workflows", "Selected tools", "All batch tools"],
  ["ZIP batch downloads", "No", "Yes"],
  ["OCR languages", "Basic", "All languages"],
  ["Priority support", "No", "Yes"],
];

const COMPARISON_ZH: [string, string, string][] = [
  ["每日转换次数", "3次", "无限"],
  ["最大文件大小", "20MB", "200MB"],
  ["多文件操作", "部分工具", "全部批处理工具"],
  ["ZIP 批量下载", "无", "有"],
  ["OCR 语言", "基础", "全部语言"],
  ["优先支持", "无", "有"],
];

const PRIVACY_JA: [string, string, string][] = [
  ["ファイルの保存先", "端末内のみ", "サーバーに送信"],
  ["アップロードの待ち時間", "なし（即時処理）", "アップロード待ち"],
  ["インターネットが使えない環境", "利用可", "利用不可"],
  ["外部サービスの障害影響", "なし", "あり"],
  ["データ保持期間", "端末に残る限り", "サービス側のポリシー次第"],
];

const PRIVACY_EN: [string, string, string][] = [
  ["Where files are stored", "On your device only", "Sent to a server"],
  ["Upload wait time", "None (instant)", "Depends on upload"],
  ["Works offline", "Yes", "No"],
  ["Impact of service outages", "None", "Yes"],
  ["Data retention", "As long as it is on your device", "Per service policy"],
];

const PRIVACY_ZH: [string, string, string][] = [
  ["文件存储位置", "仅本机", "发送到服务器"],
  ["上传等待时间", "无（即时处理）", "需等待上传"],
  ["离线可用", "可以", "不可以"],
  ["受服务故障影响", "无", "有"],
  ["数据保留期限", "本机保留期间", "取决于服务方政策"],
];

function privacyFor(locale: AppLocale): [string, string, string][] {
  if (locale === "en") return PRIVACY_EN;
  if (locale === "zh") return PRIVACY_ZH;
  return PRIVACY_JA;
}

function comparisonFor(locale: AppLocale): [string, string, string][] {
  if (locale === "en") return COMPARISON_EN;
  if (locale === "zh") return COMPARISON_ZH;
  return COMPARISON_JA;
}

export default function PricingPage({ isPro, isTrial, isTokenUser, tokenBalance, trialEndsAt, remaining, limit, onActivatePro, checkoutSuccess }: Props) {
  const { toast } = useToast();
  const { locale, t } = useAppLocale();
  const COMPARISON = comparisonFor(locale);
  const PRIVACY = privacyFor(locale);

  const checkout = (plan: Plan) => {
    const url = PAYMENT_LINKS[plan.linkKey];
    if (isConfiguredCheckout(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      trackEvent("checkout_clicked", { plan: plan.id });
      return;
    }
    toast("info", t("plans") + " チェックアウトが未設定です。公開前に VITE_PAYMENT_* を設定してください。");
  };

  const dateLabel = trialEndsAt
    ? new Date(trialEndsAt).toLocaleDateString(locale === "en" ? "en-US" : locale === "zh" ? "zh-CN" : "ja-JP")
    : "";
  const currentPlans = new Set<string>();
  if (isPro || isTrial) {
    currentPlans.add("pro-monthly");
    currentPlans.add("pro-annual");
  } else if (isTokenUser) {
    currentPlans.add("tokens");
  } else {
    currentPlans.add("free");
  }

  const planHead = (plan: Plan, wrapped: boolean) => {
    const inner = (
      <>
        {plan.recommended && <span className="plan-flag">おすすめ</span>}
        {currentPlans.has(plan.id) && plan.id !== "free" && (
          <span className="plan-current">{t("currentPlan")}</span>
        )}
        <h3>{plan.name}</h3>
        <p className="plan-tagline">{plan.tagline}</p>
        <div className="plan-price">
          <span>{plan.price}</span>
          <small>{plan.period}</small>
          {plan.saving && <span className="plan-saving">{plan.saving}</span>}
        </div>
      </>
    );
    return wrapped ? <div className="plan-card-head">{inner}</div> : inner;
  };

  const planBody = (plan: Plan) => (
    <>
      <ul className="plan-features">
        {plan.features.map((f) => (
          <li key={f}><Check size={14} /> {f}</li>
        ))}
      </ul>
      <button
        className={"plan-cta" + (plan.recommended ? "" : " ghost")}
        onClick={() => (plan.id === "free" ? undefined : checkout(plan))}
        disabled={isPro && plan.id !== "free"}
      >
        {plan.id === "free" ? t("currentPlan") : isPro ? t("includedInPro") : plan.cta}
      </button>
    </>
  );

  const planCardClass = (plan: Plan) =>
    "plan-card" +
    (plan.recommended ? " recommended" : "") +
    (plan.id === "free" || plan.id === "tokens" ? " secondary" : "") +
    (currentPlans.has(plan.id) ? " current" : "");

  return (
    <div className="pricing-page">
      <div className="pricing-hero">
        {checkoutSuccess && (
          <div className="checkout-success">
            <CheckCircle2 size={17} />
            <div>
              <strong>{t("checkoutSuccessTitle")}</strong>
              <span>{t("checkoutSuccessDesc")}</span>
            </div>
          </div>
        )}
        <div className="pricing-hero-inner">
          <div className="pricing-hero-copy">
            <span className="pricing-kicker"><Crown size={15} /> {t("pricingKicker")}</span>
            <h2>{t("pricingHeadline")}</h2>
            <p>{t("pricingDesc")}</p>
            <div className="pricing-hero-points">
              <span><ShieldCheck size={13} /> {t("localProcessing")}</span>
              <span><Globe size={13} /> {t("localPointUpload")}</span>
              <span><Table2 size={13} /> {t("localPointNoSend")}</span>
            </div>
            <p className="pricing-roi"><Clock size={13} /> {t("roiCallout")}</p>
          </div>
          <div className="pricing-hero-side">
            <div className="pricing-status-card">
              {isPro ? (
                <div className="pricing-status-line ok">
                  <CheckCircle2 size={15} />
                  <strong>{t("proActiveDevice")}</strong>
                </div>
              ) : isTrial ? (
                <div className="pricing-status-line">
                  <Sparkles size={15} />
                  <strong>{dateLabel ? t("trialUntilDate", { date: dateLabel }) : t("proTrialActive")}</strong>
                </div>
              ) : isTokenUser ? (
                <div className="pricing-status-line">
                  <Zap size={15} />
                  <strong>{tokenBalance > 0 ? t("tokenLeft", { count: tokenBalance }) : t("tokenPackUsedUp")}</strong>
                </div>
              ) : (
                <div className="pricing-quota">
                  <div className="pricing-quota-row">
                    <Zap size={14} />
                    <strong>{t("freeLeftToday", { done: remaining, limit })}</strong>
                  </div>
                  <div className="pricing-quota-track">
                    <i style={{ width: `${Math.round((Math.min(remaining, limit) / Math.max(limit, 1)) * 100)}%` }} />
                  </div>
                </div>
              )}
              {!isPro && (
                <div className="pricing-trial-cta">
                  <span className="pricing-trial-text"><Sparkles size={13} /> {t("trialBanner")}</span>
                  {DEMO_PRO_ENABLED && (
                    <button className="btn-primary" onClick={onActivatePro}>{t("demoActivate")}</button>
                  )}
                </div>
              )}
            </div>
            <LicenseManager collapsible />
          </div>
        </div>
      </div>

      <section className="pricing-compliance">
        <div className="pricing-compliance-inner">
          <div className="pricing-compliance-copy">
            <h3>{t("complianceTitle")}</h3>
            <p>{t("complianceDesc")}</p>
          </div>
          <div className="pricing-compliance-points">
            <span><ShieldCheck size={13} /> {t("compliancePoint1")}</span>
            <span><CheckCircle2 size={13} /> {t("compliancePoint2")}</span>
            <span><Globe size={13} /> {t("compliancePoint3")}</span>
          </div>
        </div>
      </section>

      <h3 className="pricing-section-title">{t("plans")}</h3>
      <div className="plan-grid">
        {PLANS.slice(0, 3).map((plan) => (
          <div key={plan.id} className={planCardClass(plan)}>
            {planHead(plan, false)}
            {planBody(plan)}
          </div>
        ))}
      </div>

      <h3 className="pricing-options-title">{t("otherPaymentOptions")}</h3>
      <div className="plan-grid plan-grid-options">
        {PLANS.slice(3).map((plan) => (
          <div key={plan.id} className={planCardClass(plan)}>
            {planHead(plan, true)}
            {planBody(plan)}
          </div>
        ))}
      </div>

      <section className="pricing-tax">
        <div>
          <h3>{t("taxProfessionalTitle")}</h3>
          <p>{t("taxProfessionalDesc")}</p>
          <p className="pricing-tax-price">{t("taxProPrice")}</p>
        </div>
        <div className="pricing-tax-features">
          <h4>{t("taxProFeaturesTitle")}</h4>
          <ul>
            {t("taxProFeatures").split(/[、,]/).filter(Boolean).map((feature) => (
              <li key={feature}><Check size={13} /> {feature}</li>
            ))}
          </ul>
        </div>
        {SUPPORT_EMAIL ? (
          <a
            className="plan-cta ghost"
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("書類AI 税理士版について")}`}
          >
            {t("taxProCta")}
          </a>
        ) : (
          <button className="plan-cta ghost" onClick={() => toast("info", "サポートメールが未設定です。")}>
            {t("taxProCta")}
          </button>
        )}
      </section>

      <section className="pricing-modules">
        <h3>{t("moduleTitle")}</h3>
        <p className="pricing-modules-desc">{t("moduleDesc")}</p>
        <div className="module-grid">
          {OFFICE_MODULES.map((module) => (
            <div key={module.id} className={"module-card" + (module.status === "planned" ? " planned" : "")}>
              <div className="module-card-head">
                <h4>{module.name}</h4>
                <span>{module.status === "active" ? t("moduleActive") : t("modulePlanned")}</span>
              </div>
              <p>{module.description}</p>
              <ul>
                {module.features.map((feature) => (
                  <li key={feature}><Check size={12} /> {feature}</li>
                ))}
              </ul>
              <small>{module.includedIn}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="pricing-compare">
        <h3>{t("freeVsPro")}</h3>
        <div className="compare-table">
          <div className="compare-row head">
            <span>{t("feature")}</span>
            <span>{t("free")}</span>
            <span>{t("pro")}</span>
          </div>
          {COMPARISON.map(([feature, free, pro]) => (
            <div key={feature} className="compare-row">
              <span>{feature}</span>
              <span>{free}</span>
              <span><Check size={13} /> {pro}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="pricing-privacy">
        <h3>{t("privacyCompareTitle")}</h3>
        <p className="pricing-privacy-note">{t("privacyCompareNote")}</p>
        <div className="compare-table">
          <div className="compare-row head">
            <span>{t("feature")}</span>
            <span>{t("privacyCompareOurs")}</span>
            <span>{t("privacyCompareCloud")}</span>
          </div>
          {PRIVACY.map(([feature, ours, cloud]) => (
            <div key={feature} className="compare-row">
              <span>{feature}</span>
              <span className="privacy-ours"><ShieldCheck size={12} /> {ours}</span>
              <span className="privacy-cloud">{cloud}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="pricing-faq">
        <h3>{t("paymentNotes")}</h3>
        <p>{t("paymentNote1")}</p>
        <p>{t("paymentNote2")}</p>
        <p>{t("paymentNote3")}</p>
      </section>
    </div>
  );
}
