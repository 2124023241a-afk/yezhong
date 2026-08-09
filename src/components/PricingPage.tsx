import { Check, CheckCircle2, Crown, Sparkles, Zap } from "lucide-react";
import { DEMO_PRO_ENABLED, PLANS, PAYMENT_LINKS, isConfiguredCheckout } from "../config/billing";
import type { Plan } from "../config/billing";
import { useToast } from "./Toast";
import LicenseManager from "./LicenseManager";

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

const COMPARISON: [string, string, string][] = [
  ["Daily conversions", "3", "Unlimited"],
  ["Max file size", "20 MB", "200 MB"],
  ["Multi-file workflows", "Selected tools", "All batch tools"],
  ["ZIP batch downloads", "No", "Yes"],
  ["OCR languages", "Basic", "All languages"],
  ["Priority support", "No", "Yes"],
];

export default function PricingPage({ isPro, isTrial, isTokenUser, tokenBalance, trialEndsAt, remaining, limit, onActivatePro, checkoutSuccess }: Props) {
  const { toast } = useToast();

  const checkout = (plan: Plan) => {
    const url = PAYMENT_LINKS[plan.linkKey];
    if (isConfiguredCheckout(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    toast("info", "Checkout is not configured yet. Set VITE_PAYMENT_* variables before going live.");
  };

  const dateLabel = trialEndsAt ? new Date(trialEndsAt).toLocaleDateString() : "";

  return (
    <div className="pricing-page">
      <div className="pricing-hero">
        {checkoutSuccess && (
          <div className="checkout-success">
            <CheckCircle2 size={17} />
            <div>
              <strong>Payment successful</strong>
              <span>Your license key was sent by email. Paste it below to activate Pro.</span>
            </div>
          </div>
        )}
        <span className="pricing-kicker"><Crown size={15} /> FORMATTOOLKIT PRO</span>
        <h2>Unlimited conversions, batch mode, bigger files</h2>
        <p>Free tools stay free. Pro removes the daily limit and unlocks the power features that save you real time.</p>
        <div className="pricing-status">
          {isPro
            ? <span><Check size={14} /> Pro is active on this device</span>
            : isTrial
              ? <span><Sparkles size={14} /> Full Pro trial active until {dateLabel}</span>
              : isTokenUser
                ? <span><Zap size={14} /> {tokenBalance > 0 ? tokenBalance + " Pro conversions left" : "Token pack used up"}</span>
                : <span><Zap size={14} /> {remaining}/{limit} free Pro conversions left today</span>}
          {!isPro && DEMO_PRO_ENABLED && <button className="btn-demo" onClick={onActivatePro}>Activate Pro (demo)</button>}
        </div>
        <LicenseManager />
      </div>

      <div className="plan-grid">
        {PLANS.map((plan) => (
          <div key={plan.id} className={"plan-card" + (plan.recommended ? " recommended" : "")}>
            {plan.recommended && <span className="plan-flag">Recommended</span>}
            <h3>{plan.name}</h3>
            <p className="plan-tagline">{plan.tagline}</p>
            <div className="plan-price">
              <span>{plan.price}</span>
              <small>{plan.period}</small>
            </div>
            <ul className="plan-features">
              {plan.features.map((f) => (
                <li key={f}><Check size={14} /> {f}</li>
              ))}
            </ul>
            <button
              className={"plan-cta" + (plan.id === "free" ? " ghost" : "")}
              onClick={() => (plan.id === "free" ? undefined : checkout(plan))}
              disabled={isPro && plan.id !== "free"}
            >
              {plan.id === "free" ? "Current plan" : isPro ? "Included with Pro" : plan.cta}
            </button>
          </div>
        ))}
      </div>

      <section className="pricing-compare">
        <h3>Free vs Pro</h3>
        <div className="compare-table">
          <div className="compare-row head">
            <span>Feature</span>
            <span>Free</span>
            <span>Pro</span>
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

      <section className="pricing-faq">
        <h3>Payment notes</h3>
        <p>Processing stays 100% local whether you pay or not. Payments are handled by a hosted checkout, so no card data touches this app.</p>
        <p>Set the <code>VITE_PAYMENT_*</code> environment variables to your Creem, Stripe, or Paddle checkout links to go live.</p>
      </section>
    </div>
  );
}
