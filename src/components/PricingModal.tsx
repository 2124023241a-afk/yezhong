import { useEffect } from "react";
import { Check, Crown, X } from "lucide-react";
import { DEMO_PRO_ENABLED, PLANS, PAYMENT_LINKS, isConfiguredCheckout } from "../config/billing";
import type { Plan } from "../config/billing";
import { useToast } from "./useToast";
import LicenseManager from "./LicenseManager";
import { useAppLocale } from "./useAppLocale";
import { trackEvent } from "../lib/analytics";

interface Props {
  open: boolean;
  isPro: boolean;
  isTrial: boolean;
  isTokenUser: boolean;
  tokenBalance: number;
  remaining: number;
  limit: number;
  onClose: () => void;
  onActivatePro: () => void;
}

export default function PricingModal({ open, isPro, isTrial, isTokenUser, tokenBalance, remaining, limit, onClose, onActivatePro }: Props) {
  const { toast } = useToast();
  const { t } = useAppLocale();
  const featured = PLANS.filter((p) => p.id === "pro-monthly" || p.id === "pro-annual" || p.id === "tokens");

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  const checkout = (plan: Plan) => {
    const url = PAYMENT_LINKS[plan.linkKey];
    if (isConfiguredCheckout(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      trackEvent("checkout_clicked", { plan: plan.id });
      return;
    }
    toast("info", t("plans") + " チェックアウトが未設定です。公開前に VITE_PAYMENT_* を設定してください。");
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="pricing-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label={t("close")}><X size={16} /></button>
        <div className="modal-head">
          <span className="pricing-kicker"><Crown size={14} /> {t("upgradeToPro")}</span>
          <h3>{t("freeLimitReached")}</h3>
          <p>{isPro ? t("modalProActive") : isTrial ? t("modalTrialActive") : isTokenUser ? (tokenBalance > 0 ? t("modalTokenLeft", { count: tokenBalance }) : t("modalTokenUsed")) : t("modalFreeLeft", { done: remaining, limit })}</p>
        </div>
        <div className="modal-plans">
          {featured.map((plan) => (
            <div key={plan.id} className={"plan-card compact" + (plan.recommended ? " recommended" : "")}>
              {plan.recommended && <span className="plan-flag">おすすめ</span>}
              <h4>{plan.name}</h4>
              <div className="plan-price"><span>{plan.price}</span><small>{plan.period}</small></div>
              <ul className="plan-features">
                {plan.features.slice(0, 4).map((f) => (
                  <li key={f}><Check size={13} /> {f}</li>
                ))}
              </ul>
              <button
                className={"plan-cta" + (plan.recommended ? "" : " ghost")}
                onClick={() => checkout(plan)}
                disabled={isPro}
              >
                {isPro ? t("includedInPro") : plan.cta}
              </button>
            </div>
          ))}
        </div>
        <div className="modal-license">
          <LicenseManager compact />
        </div>
        {!isPro && DEMO_PRO_ENABLED && (
          <button className="btn-demo modal-demo" onClick={onActivatePro}>
            {t("demoActivate")}
          </button>
        )}
      </div>
    </div>
  );
}
