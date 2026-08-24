import { useState, useCallback } from "react";
import { FREE_LIMITS, TRIAL_DAYS } from "../config/billing";
import {
  consumeProQuota,
  freshProUsage,
  isProTrialActive,
  proQuotaRemaining,
  type ProUsage,
} from "../lib/proQuota";

const STORAGE_KEY = "ft-pro-usage";

function getUsage(): ProUsage {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        date: typeof parsed.date === "string" ? parsed.date : "",
        count: typeof parsed.count === "number" ? parsed.count : 0,
        firstUse: typeof parsed.firstUse === "number" ? parsed.firstUse : Date.now(),
      };
    }
  } catch {
    /* ignore */
  }
  const fresh = freshProUsage(0);
  saveUsage(fresh);
  return fresh;
}

function saveUsage(u: ProUsage) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
}

export function useProTrial() {
  const [usage, setUsage] = useState<ProUsage>(getUsage);
  const isTrial = usage.firstUse > 0 && isProTrialActive(usage, TRIAL_DAYS);
  const trialEndsAt = isTrial
    ? new Date(usage.firstUse + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString()
    : null;
  const trialOver = usage.firstUse > 0 && !isTrial;

  const recordUse = useCallback((): boolean => {
    if (isTrial) return true;
    const current = getUsage();
    if (current.firstUse === 0) {
      const started = { ...current, firstUse: Date.now() };
      saveUsage(started);
      setUsage(started);
      return true;
    }
    const result = consumeProQuota(current, FREE_LIMITS.dailyConversions);
    saveUsage(result.usage);
    setUsage(result.usage);
    return result.allowed;
  }, [isTrial]);

  const remaining = isTrial
    ? FREE_LIMITS.dailyConversions
    : proQuotaRemaining(usage, FREE_LIMITS.dailyConversions);

  return { remaining, recordUse, limit: FREE_LIMITS.dailyConversions, isTrial, trialEndsAt, trialOver };
}
