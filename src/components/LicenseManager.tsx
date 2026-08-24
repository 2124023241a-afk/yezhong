import { useState } from "react";
import type { FormEvent } from "react";
import { ChevronDown, ExternalLink, KeyRound, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import { CUSTOMER_PORTAL_URL, DEMO_PRO_ENABLED } from "../config/billing";
import { useBilling } from "./BillingContext";
import { useToast } from "./useToast";
import { useAppLocale } from "./useAppLocale";

function maskKey(key: string | null): string {
  if (!key) return "";
  if (key.length <= 8) return "****" + key;
  return key.slice(0, 4) + "..." + key.slice(-4);
}

export default function LicenseManager({ compact = false, collapsible = false }: { compact?: boolean; collapsible?: boolean }) {
  const { isPro, isTokenUser, tokenBalance, isTrial, trialEndsAt, licenseKey, licenseBusy, invoicePlan, invoiceTokenBalance, activateLicense, deactivateLicense, removeLicense } = useBilling();
  const { toast } = useToast();
  const { locale, t } = useAppLocale();
  const [key, setKey] = useState("");
  const [open, setOpen] = useState(!collapsible);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = key.trim();
    if (!trimmed || licenseBusy) return;
    const ok = await activateLicense(trimmed);
    if (ok) {
      setKey("");
      toast("success", t("licenseActivated"));
    } else {
      toast("error", t("licenseActivationFailed"));
    }
  };

  const handleRemove = async () => {
    await deactivateLicense();
    toast("info", t("licenseRemoved"));
  };

  return (
    <div className={"license-manager" + (compact ? " compact" : "")}>
      {invoicePlan ? (
        <div className="license-active">
          <span className="license-icon"><ShieldCheck size={16} /></span>
          <div className="license-copy">
            <strong>{invoicePlan === "invoice_pro" ? t("invoiceProActive") : invoiceTokenBalance > 0 ? t("invoiceTokenActive") : t("invoiceTokenUsed")}</strong>
            <small>{invoicePlan === "invoice_pro" ? t("invoiceProDesc") : invoiceTokenBalance > 0 ? t("invoiceTokenLeft", { count: invoiceTokenBalance }) : t("invoiceTokenUsedDesc")}{licenseKey ? " - " + t("license") + " " + maskKey(licenseKey) : ""}</small>
          </div>
          <div className="license-actions">
            <button className="btn-secondary" type="button" onClick={handleRemove} disabled={licenseBusy}>
              <LogOut size={13} /> {licenseBusy ? t("removing") : t("removeLicense")}
            </button>
          </div>
        </div>
      ) : isTokenUser ? (
        <div className="license-active">
          <span className="license-icon"><ShieldCheck size={16} /></span>
          <div className="license-copy">
            <strong>{tokenBalance > 0 ? t("tokenPackActive") : t("tokenPackUsed")}</strong>
            <small>{tokenBalance > 0 ? t("proConversionsLeft", { count: tokenBalance }) : t("buyAnotherOrPro")}{licenseKey ? " - " + t("license") + " " + maskKey(licenseKey) : ""}</small>
          </div>
          <div className="license-actions">
            {CUSTOMER_PORTAL_URL && (
              <a className="license-portal-link" href={CUSTOMER_PORTAL_URL} target="_blank" rel="noreferrer">
                <ExternalLink size={13} /> {t("manageSubscription")}
              </a>
            )}
            <button className="btn-secondary" type="button" onClick={handleRemove} disabled={licenseBusy}>
              <LogOut size={13} /> {licenseBusy ? t("removing") : t("removeLicense")}
            </button>
          </div>
        </div>
      ) : isPro ? (
        <div className="license-active">
          <span className="license-icon"><ShieldCheck size={16} /></span>
          <div className="license-copy">
            <strong>{t("proActive")}</strong>
            <small>{licenseKey ? t("license") + " " + maskKey(licenseKey) : DEMO_PRO_ENABLED ? t("demoAccess") : t("paidAccess")}</small>
          </div>
          <div className="license-actions">
            <button className="btn-secondary" type="button" onClick={handleRemove} disabled={licenseBusy}>
              <LogOut size={13} /> {licenseBusy ? t("removing") : t("removeLicense")}
            </button>
          </div>
        </div>
      ) : (
        <div className="license-entry">
          {isTrial && (
            <div className="license-trial-note">
              <Sparkles size={13} />
              {trialEndsAt ? t("trialNote", { date: new Date(trialEndsAt).toLocaleDateString(locale === "en" ? "en-US" : locale === "zh" ? "zh-CN" : "ja-JP") }) : t("trialNoteSoon")}
            </div>
          )}
          {collapsible && !open ? (
            <button type="button" className="license-toggle" onClick={() => setOpen(true)}>
              <KeyRound size={13} />
              <span>{t("licenseToggle")}</span>
              <ChevronDown size={13} />
            </button>
          ) : (
            <form className="license-form" onSubmit={submit}>
              <div className="license-copy">
                <span className="license-icon"><KeyRound size={16} /></span>
                <p>{t("alreadyPaid")}</p>
              </div>
              <div className="license-input-row">
                <input
                  type="text"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder={t("licensePlaceholder")}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="submit" disabled={licenseBusy || !key.trim()}>
                  {licenseBusy ? t("checking") : t("activate")}
                </button>
              </div>
            </form>
          )}
          {licenseKey && (
            <button
              className="license-forget"
              type="button"
              onClick={() => {
                removeLicense();
                toast("info", t("savedLicenseRemoved"));
              }}
            >
              {t("forgetKey")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
