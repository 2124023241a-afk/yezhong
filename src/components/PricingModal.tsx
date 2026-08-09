import { useEffect } from "react";
import { Check, Crown, X } from "lucide-react";
import { DEMO_PRO_ENABLED, PLANS, PAYMENT_LINKS, isConfiguredCheckout } from "../config/billing";
import type { Plan } from "../config/billing";
import { useToast } from "./Toast";
import LicenseManager from "./LicenseManager";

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
      return;
    }
    toast("info", "Checkout is not configured yet. Set VITE_PAYMENT_* variables before going live.");
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="pricing-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        <div className="modal-head">
          <span className="pricing-kicker"><Crown size={14} /> UPGRADE TO PRO</span>
          <h3>You have reached your free limit</h3>
          <p>{isPro ? "Pro is active." : isTrial ? "Full Pro trial is active on this device." : isTokenUser ? (tokenBalance > 0 ? `${tokenBalance} Pro conversions left. Buy more when you run out.` : "Your token pack is used up. Buy another pack or switch to Pro.") : `${remaining}/${limit} free conversions left today. Go Pro for unlimited access.`}</p>
        </div>
        <div className="modal-plans">
          {featured.map((plan) => (
            <div key={plan.id} className={"plan-card compact" + (plan.recommended ? " recommended" : "")}>
              {plan.recommended && <span className="plan-flag">Recommended</span>}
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
                {isPro ? "Included with Pro" : plan.cta}
              </button>
            </div>
          ))}
        </div>
        <div className="modal-license">
          <LicenseManager compact />
        </div>
        {!isPro && DEMO_PRO_ENABLED && (
          <button className="btn-demo modal-demo" onClick={onActivatePro}>
            Activate Pro (demo)
          </button>
        )}
      </div>
    </div>
  );
}
