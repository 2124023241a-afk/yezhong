import { useState, useCallback } from "react";
import { FREE_LIMITS, TRIAL_DAYS } from "../config/billing";
import {
  consumeProQuota,
  freshProUsage,
  isProTrialActive,
  proQuotaRemaining,
  type ProUsage,
} from "../lib/proQuota";
import { signValue } from "../lib/tamper";

const STORAGE_KEY = "ft-pro-usage";

function saveUsage(u: ProUsage) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: u, c: signValue(JSON.stringify(u)) }));
}

function getUsage(): ProUsage {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      const stored = parsed && typeof parsed === "object" && "v" in (parsed as { v: ProUsage }) && "c" in (parsed as { c: string })
        ? (parsed as { v: ProUsage; c: string })
        : null;
      if (stored && stored.c === signValue(JSON.stringify(stored.v))) {
        return {
          date: typeof stored.v.date === "string" ? stored.v.date : "",
          count: typeof stored.v.count === "number" ? stored.v.count : 0,
          firstUse: typeof stored.v.firstUse === "number" ? stored.v.firstUse : Date.now(),
        };
      }
      // 旧形式（署名なし）も許容する。
      const legacy = parsed as ProUsage;
      if (legacy && typeof legacy === "object" && "date" in legacy && "count" in legacy && "firstUse" in legacy) {
        return {
          date: typeof legacy.date === "string" ? legacy.date : "",
          count: typeof legacy.count === "number" ? legacy.count : 0,
          firstUse: typeof legacy.firstUse === "number" ? legacy.firstUse : Date.now(),
        };
      }
    }
  } catch {
    /* ignore */
  }
  const fresh = freshProUsage(0);
  saveUsage(fresh);
  return fresh;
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
