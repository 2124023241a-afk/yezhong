import { Check, CheckCircle2, Clock, Crown, FileDown, Globe, ShieldCheck, Sparkles, Table2, Zap, Boxes, Calculator, Factory, FileText, ShoppingBag, Stethoscope, Truck, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { DEMO_PRO_ENABLED, PLANS, PAYMENT_LINKS, SUPPORT_EMAIL, isConfiguredCheckout } from "../config/billing";
import { exportImportGuidePdf } from "../lib/invoice/ebunsho";
import type { Plan } from "../config/billing";
import { OFFICE_MODULES } from "../config/modules";
import { BOARDS, BOARD_DISCOUNTS, BOARD_TRIAL_LIMIT, isBoardOpen, type BoardConfig } from "../config/boards";
import { isBoardSubscribed } from "../lib/subscriptions";
import { useToast } from "./useToast";
import LicenseManager from "./LicenseManager";
import ProposalModal from "./ProposalModal";
import { useAppLocale } from "./useAppLocale";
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
  onOpenBoard?: (board: BoardConfig) => void;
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

const PRIVACY_JA: [string, string, string][] = [
  ["ファイルの保存先", "端末内のみ", "サーバーに送信"],
  ["アップロードの待ち時間", "なし（即時処理）", "アップロード待ち"],
  ["インターネットが使えない環境", "利用可", "利用不可"],
  ["外部サービスの障害影響", "なし", "あり"],
  ["データ保持期間", "端末に残る限り", "サービス側のポリシー次第"],
];

const BOARD_ICONS = {
  calculator: Calculator,
  factory: Factory,
  stethoscope: Stethoscope,
  truck: Truck,
  shopping: ShoppingBag,
} as const;

const NARROW_PLANS_QUERY = "(max-width: 900px)";

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => (
    typeof window !== "undefined" && window.matchMedia(query).matches
  ));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
}







export default function PricingPage({ isPro, isTrial, isTokenUser, tokenBalance, trialEndsAt, remaining, limit, onActivatePro, onOpenBoard, checkoutSuccess }: Props) {
  const { toast } = useToast();
  const { t } = useAppLocale();
  const [proposalOpen, setProposalOpen] = useState(false);
  const narrowPlans = useMediaQuery(NARROW_PLANS_QUERY);
  const COMPARISON = COMPARISON_JA;
  const PRIVACY = PRIVACY_JA;

  useEffect(() => {
    try {
      if (sessionStorage.getItem("ft-board-plans") === "1") {
        sessionStorage.removeItem("ft-board-plans");
        requestAnimationFrame(() => {
          document.getElementById("board-plans")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    } catch {}
  }, []);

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
    ? new Date(trialEndsAt).toLocaleDateString("ja-JP")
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
  const mainPlans = PLANS.slice(0, 3);
  const orderedMainPlans = narrowPlans
    ? [
        ...mainPlans.filter((plan) => plan.recommended),
        ...mainPlans.filter((plan) => !plan.recommended),
      ]
    : mainPlans;
  const activeBoards = BOARDS.filter((board) => board.status === "active");
  const betaBoards = BOARDS.filter((board) => board.status === "beta");
  const plannedBoards = BOARDS.filter((board) => board.status === "planned");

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

  const renderBoardCard = (board: BoardConfig) => {
    const Icon = BOARD_ICONS[board.icon as keyof typeof BOARD_ICONS] || Calculator;
    const open = isBoardOpen(board);
    return (
      <div key={board.id} className={"board-price-card " + board.status + (open ? " active" : " planned")}>
        <div className="board-price-head">
          <span className="board-price-icon"><Icon size={16} /></span>
          <strong>{board.name}</strong>
          <em className={open ? "avail" : ""}>
            {board.status === "beta" ? t("boardBeta") : open ? t("boardAvailable") : t("boardPlanned")}
          </em>
        </div>
        <div className={"board-price-value" + (board.status === "beta" ? " beta" : "")}>
          {board.status === "beta" ? (
            <>
              <span>{t("boardsBetaPrice")}</span>
              <small>{t("boardsBetaPriceUnit", { limit: BOARD_TRIAL_LIMIT })}</small>
            </>
          ) : (
            <>
              <span>{board.priceMonthly}</span>
              <small>{board.priceUnit}</small>
            </>
          )}
        </div>
        {board.status === "beta" && (
          <span className="board-trial-chip">
            {isBoardSubscribed(board.id) ? t("boardSubscribedPlan") : t("boardsTrialChip")}
          </span>
        )}
        <ul>
          {board.docTypes.slice(0, 3).map((d) => (
            <li key={d}><Check size={12} /> {d}</li>
          ))}
        </ul>
        <button
          className={"plan-cta" + (open ? "" : " ghost")}
          onClick={() => {
            if (open) {
              if (onOpenBoard) {
                onOpenBoard(board);
              } else {
                const el = document.getElementById("tax-pro");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              }
            } else {
              toast("info", t("boardsPlannedToast"));
            }
          }}
        >
          {open ? (board.status === "active" ? t("boardInquiryCta") : t("boardOpenCta")) : t("boardPlannedCta")}
          {open && <ArrowRight size={14} />}
        </button>
      </div>
    );
  };

  return (
    <div className="pricing-page">
      <div className="pricing-hero">
        {checkoutSuccess && (
          <div className="checkout-success">
            <CheckCircle2 size={16} />
            <div>
              <strong>{t("checkoutSuccessTitle")}</strong>
              <span>{t("checkoutSuccessDesc")}</span>
            </div>
          </div>
        )}
        <div className="pricing-hero-inner">
          <div className="pricing-hero-copy">
            <span className="pricing-kicker"><Crown size={14} /> {t("pricingKicker")}</span>
            <h2>{t("pricingHeadline")}</h2>
            <p>{t("pricingDesc")}</p>
            <div className="pricing-hero-points">
              <span><ShieldCheck size={14} /> {t("localProcessing")}</span>
              <span><Globe size={14} /> {t("localPointUpload")}</span>
              <span><Table2 size={14} /> {t("localPointNoSend")}</span>
            </div>
            <p className="pricing-roi"><Clock size={14} /> {t("roiCallout")}</p>
            <button className="cons-btn ghost proposal-btn" onClick={() => setProposalOpen(true)}>
              <FileText size={14} /> {t("proposalTitle")}
            </button>
          </div>
          <div className="pricing-hero-side">
            <div className="pricing-status-card">
              {isPro ? (
                <div className="pricing-status-line ok">
                  <CheckCircle2 size={14} />
                  <strong>{t("proActiveDevice")}</strong>
                </div>
              ) : isTrial ? (
                <div className="pricing-status-line">
                  <Sparkles size={14} />
                  <strong>{dateLabel ? t("trialUntilDate", { date: dateLabel }) : t("proTrialActive")}</strong>
                </div>
              ) : isTokenUser ? (
                <div className="pricing-status-line">
                  <Zap size={14} />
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
                  <span className="pricing-trial-text"><Sparkles size={14} /> {t("trialBanner")}</span>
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

      <nav className="pricing-mobile-nav" aria-label="料金セクション">
        <button type="button" onClick={() => document.getElementById("pricing-plans")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          {t("plans")}
        </button>
        <button type="button" onClick={() => document.getElementById("tax-pro")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          {t("taxProfessionalTitle")}
        </button>
        <button type="button" onClick={() => document.getElementById("board-plans")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          {t("boardsPricingTitle")}
        </button>
        <button type="button" onClick={() => document.getElementById("pricing-compare")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          {t("freeVsPro")}
        </button>
      </nav>

      <h3 id="pricing-plans" className="pricing-section-title">{t("plans")}</h3>
      <div className="plan-grid">
        {orderedMainPlans.map((plan) => (
          <div key={plan.id} className={planCardClass(plan)}>
            {planHead(plan, false)}
            {planBody(plan)}
          </div>
        ))}
      </div>

      <section className="pricing-compliance">
        <div className="pricing-compliance-inner">
          <div className="pricing-compliance-copy">
            <h3>{t("complianceTitle")}</h3>
            <p>{t("complianceDesc")}</p>
          </div>
          <div className="pricing-compliance-points">
            <span><ShieldCheck size={14} /> {t("compliancePoint1")}</span>
            <span><CheckCircle2 size={14} /> {t("compliancePoint2")}</span>
            <span><Globe size={14} /> {t("compliancePoint3")}</span>
          </div>
        </div>
      </section>

      <h3 className="pricing-options-title">{t("otherPaymentOptions")}</h3>
      <div className="plan-grid plan-grid-options">
        {PLANS.slice(3).map((plan) => (
          <div key={plan.id} className={planCardClass(plan)}>
            {planHead(plan, true)}
            {planBody(plan)}
          </div>
        ))}
      </div>

      <section className="pricing-tax" id="tax-pro">
        <div>
          <h3>{t("taxProfessionalTitle")}</h3>
          <p>{t("taxProfessionalDesc")}</p>
          <p className="pricing-tax-price">{t("taxProPrice")}</p>
        </div>
        <div className="pricing-tax-features">
          <h4>{t("taxProFeaturesTitle")}</h4>
          <ul>
            {t("taxProFeatures").split(/[、,]/).filter(Boolean).map((feature) => (
              <li key={feature}><Check size={14} /> {feature}</li>
            ))}
          </ul>
        </div>
        {SUPPORT_EMAIL ? (
          <a
            className="plan-cta ghost"
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("業種AI 税理士版について")}`}
          >
            {t("taxProCta")}
          </a>
        ) : (
          <button className="plan-cta ghost" onClick={() => toast("info", "サポートメールが未設定です。")}>
            {t("taxProCta")}
          </button>
        )}
        <button className="plan-cta ghost" onClick={() => void exportImportGuidePdf()}>
          <FileDown size={14} /> {t("importGuideCta")}
        </button>
      </section>

      <section className="pricing-boards" id="board-plans">
        <div className="pricing-boards-head">
          <h3>{t("boardsPricingTitle")}</h3>
          <p>{t("boardsPricingDesc")}</p>
        </div>

        <div className="board-price-tier board-price-tier-active">
          <div className="board-price-tier-head">
            <span className="board-tier-badge">{t("boardsActiveGroup")}</span>
            <p>{t("boardsActiveGroupDesc")}</p>
          </div>
          <div className="board-price-grid board-price-grid-active">{activeBoards.map(renderBoardCard)}</div>
        </div>

        <div className="board-price-tier board-price-tier-beta">
          <div className="board-price-tier-head">
            <span className="board-tier-badge beta">{t("boardsBetaGroup")}</span>
            <p>{t("boardsBetaGroupDesc")}</p>
          </div>
          <div className="board-price-grid board-price-grid-beta">{betaBoards.map(renderBoardCard)}</div>
        </div>

        {plannedBoards.length > 0 && (
          <div className="board-price-tier board-price-tier-planned">
            <div className="board-price-tier-head">
              <span className="board-tier-badge planned">{t("boardsPlannedGroup")}</span>
              <p>{t("boardsPlannedGroupDesc")}</p>
            </div>
            <div className="board-price-grid">{plannedBoards.map(renderBoardCard)}</div>
          </div>
        )}

        <div className="board-discounts">
          <Boxes size={14} />
          <strong>{t("boardsDiscountTitle")}</strong>
          {BOARD_DISCOUNTS.map((d) => (
            <span key={d.minBoards}>{d.label}</span>
          ))}
          <small>{t("boardsDiscountNote")}</small>
        </div>
      </section>

      <section className="pricing-ecosystem">
        <h3>{t("ecosystemTitle")}</h3>
        <p className="pricing-ecosystem-desc">{t("ecosystemDesc")}</p>
        <ol className="pricing-ecosystem-steps">
          <li><span className="pricing-ecosystem-step">1</span> {t("ecosystemStep1")}</li>
          <li><span className="pricing-ecosystem-step">2</span> {t("ecosystemStep2")}</li>
          <li><span className="pricing-ecosystem-step">3</span> {t("ecosystemStep3")}</li>
          <li><span className="pricing-ecosystem-step">4</span> {t("ecosystemStep4")}</li>
        </ol>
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

      <section className="pricing-compare" id="pricing-compare">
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
              <span><Check size={14} /> {pro}</span>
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

      <section className="pricing-privacy">
        <h3>{t("compareVsCloudTitle")}</h3>
        <p className="pricing-privacy-note">{t("compareVsCloudNote")}</p>
        <div className="compare-table">
          <div className="compare-row head">
            <span>{t("feature")}</span>
            <span>{t("compareVsCloudOurs")}</span>
            <span>{t("compareVsCloudThey")}</span>
          </div>
          {[
            [t("compareVsCloudProcessing"), t("compareVsCloudProcOurs"), t("compareVsCloudProcThey")],
            [t("compareVsCloudData"), t("compareVsCloudDataOurs"), t("compareVsCloudDataThey")],
            [t("compareVsCloudSystem"), t("compareVsCloudSystemOurs"), t("compareVsCloudSystemThey")],
            [t("compareVsCloudPrivacy"), t("compareVsCloudPrivacyOurs"), t("compareVsCloudPrivacyThey")],
            [t("compareVsCloudCost"), t("compareVsCloudCostOurs"), t("compareVsCloudCostThey")],
          ].map(([feature, ours, they]) => (
            <div key={feature} className="compare-row">
              <span>{feature}</span>
              <span className="privacy-ours"><Check size={12} /> {ours}</span>
              <span className="privacy-cloud">{they}</span>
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

      {proposalOpen && <ProposalModal onClose={() => setProposalOpen(false)} />}
    </div>
  );
}
