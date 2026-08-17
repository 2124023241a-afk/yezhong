export interface ProUsage {
  date: string;
  count: number;
  firstUse: number;
}

export function freshProUsage(now = Date.now()): ProUsage {
  return { date: "", count: 0, firstUse: now };
}

export function dayKey(date = new Date()): string {
  return date.toDateString();
}

export function isProTrialActive(usage: ProUsage, trialDays: number, now = Date.now()): boolean {
  return now - usage.firstUse < trialDays * 24 * 60 * 60 * 1000;
}

export function proQuotaRemaining(usage: ProUsage, limit: number, date = new Date()): number {
  return usage.date === dayKey(date) ? Math.max(0, limit - usage.count) : limit;
}

export function consumeProQuota(
  usage: ProUsage,
  limit: number,
  date = new Date()
): { usage: ProUsage; allowed: boolean } {
  const today = dayKey(date);
  let next = usage;
  if (next.date !== today) {
    next = { ...next, date: today, count: 0 };
  }
  if (next.count >= limit) {
    return { usage: next, allowed: false };
  }
  return { usage: { ...next, count: next.count + 1 }, allowed: true };
}
