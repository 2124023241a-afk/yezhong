import { useState } from "react";
import type { FormEvent } from "react";
import { ExternalLink, KeyRound, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import { CUSTOMER_PORTAL_URL, DEMO_PRO_ENABLED } from "../config/billing";
import { useBilling } from "./BillingContext";
import { useToast } from "./Toast";

function maskKey(key: string | null): string {
  if (!key) return "";
  if (key.length <= 8) return "****" + key;
  return key.slice(0, 4) + "..." + key.slice(-4);
}

export default function LicenseManager({ compact = false }: { compact?: boolean }) {
  const { isPro, isTokenUser, tokenBalance, isTrial, trialEndsAt, licenseKey, licenseBusy, activateLicense, deactivateLicense, removeLicense } = useBilling();
  const { toast } = useToast();
  const [key, setKey] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = key.trim();
    if (!trimmed || licenseBusy) return;
    const ok = await activateLicense(trimmed);
    if (ok) {
      setKey("");
      toast("success", "License activated.");
    } else {
      toast("error", "License activation failed. Check the key and try again.");
    }
  };

  const handleRemove = async () => {
    await deactivateLicense();
    toast("info", "License removed from this device.");
  };

  return (
    <div className={"license-manager" + (compact ? " compact" : "")}>
      {isTokenUser ? (
        <div className="license-active">
          <span className="license-icon"><ShieldCheck size={16} /></span>
          <div className="license-copy">
            <strong>{tokenBalance > 0 ? "Token pack active" : "Token pack used up"}</strong>
            <small>{tokenBalance > 0 ? tokenBalance + " Pro conversion" + (tokenBalance === 1 ? "" : "s") + " left" : "Buy another pack or switch to Pro."}{licenseKey ? " - License " + maskKey(licenseKey) : ""}</small>
          </div>
          <div className="license-actions">
            {CUSTOMER_PORTAL_URL && (
              <a className="license-portal-link" href={CUSTOMER_PORTAL_URL} target="_blank" rel="noreferrer">
                <ExternalLink size={13} /> Manage subscription
              </a>
            )}
            <button className="btn-secondary" type="button" onClick={handleRemove} disabled={licenseBusy}>
              <LogOut size={13} /> {licenseBusy ? "Removing..." : "Remove license"}
            </button>
          </div>
        </div>
      ) : isPro ? (
        <div className="license-active">
          <span className="license-icon"><ShieldCheck size={16} /></span>
          <div className="license-copy">
            <strong>Pro is active</strong>
            <small>{licenseKey ? "License " + maskKey(licenseKey) : DEMO_PRO_ENABLED ? "Demo access" : "Paid access"}</small>
          </div>
          <div className="license-actions">
            <button className="btn-secondary" type="button" onClick={handleRemove} disabled={licenseBusy}>
              <LogOut size={13} /> {licenseBusy ? "Removing..." : "Remove license"}
            </button>
          </div>
        </div>
      ) : (
        <div className="license-entry">
          {isTrial && (
            <div className="license-trial-note">
              <Sparkles size={13} />
              Full Pro trial active until {trialEndsAt ? new Date(trialEndsAt).toLocaleDateString() : "soon"}.
            </div>
          )}
          <form className="license-form" onSubmit={submit}>
            <div className="license-copy">
              <span className="license-icon"><KeyRound size={16} /></span>
              <p>Already paid? Paste the license key from your checkout email to unlock Pro.</p>
            </div>
            <div className="license-input-row">
              <input
                type="text"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="FormatToolkit license key"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" disabled={licenseBusy || !key.trim()}>
                {licenseBusy ? "Checking..." : "Activate"}
              </button>
            </div>
          </form>
          {licenseKey && (
            <button
              className="license-forget"
              type="button"
              onClick={() => {
                removeLicense();
                toast("info", "Saved license removed from this device.");
              }}
            >
              Forget saved key
            </button>
          )}
        </div>
      )}
    </div>
  );
}
