import { useState, useCallback } from "react";
import { FREE_LIMITS, TRIAL_DAYS } from "../config/billing";

const STORAGE_KEY = "ft-pro-usage";

interface Usage { date: string; count: number; firstUse: number; }

function getUsage(): Usage {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { date: parsed.date || "", count: parsed.count || 0, firstUse: typeof parsed.firstUse === "number" ? parsed.firstUse : Date.now() };
    }
  } catch { /* ignore */ }
  const fresh: Usage = { date: "", count: 0, firstUse: Date.now() };
  saveUsage(fresh);
  return fresh;
}

function saveUsage(u: Usage) { localStorage.setItem(STORAGE_KEY, JSON.stringify(u)); }

export function useProTrial() {
  const [usage, setUsage] = useState<Usage>(getUsage);
  const isTrial = Date.now() - usage.firstUse < TRIAL_DAYS * 24 * 60 * 60 * 1000;
  const trialEndsAt = new Date(usage.firstUse + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const checkAndUse = useCallback((_toolId: string): boolean => {
    if (isTrial) return true;
    const today = new Date().toDateString();
    let u = getUsage();
    if (u.date !== today) u = { date: today, count: 0, firstUse: u.firstUse };
    if (u.count >= FREE_LIMITS.dailyConversions) return false;
    u.count++;
    saveUsage(u);
    setUsage(u);
    return true;
  }, [isTrial]);

  const remaining = (() => {
    if (isTrial) return FREE_LIMITS.dailyConversions;
    const today = new Date().toDateString();
    if (usage.date !== today) return FREE_LIMITS.dailyConversions;
    return Math.max(0, FREE_LIMITS.dailyConversions - usage.count);
  })();

  return { remaining, checkAndUse, limit: FREE_LIMITS.dailyConversions, isTrial, trialEndsAt };
}
