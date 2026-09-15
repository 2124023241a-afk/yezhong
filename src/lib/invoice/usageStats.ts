// 利用状況の記録（実績数字の自動生成）。
// 「何件処理したか・何時間削減したか・どれだけ修正したか」を端内で記録し、
// 導入効果（ROI）として提示できるようにする。外部送信なし。

export interface UsageStats {
  processed: number;
  corrected: number;
  backups: number;
  closes: number;
  firstUse: string;
  lastUse: string;
  /** 月別内訳（YYYY-MM）。 */
  monthly: Record<string, { processed: number; corrected: number }>;
}

const KEY = "gyoshuai.usageStats.v1";

/** 1 件あたりの想定削減時間（分）。手入力の手間を保守的に見積もる。 */
export const MINUTES_SAVED_PER_DOC = 2;

function monthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function emptyUsageStats(): UsageStats {
  const now = new Date().toISOString();
  return { processed: 0, corrected: 0, backups: 0, closes: 0, firstUse: now, lastUse: now, monthly: {} };
}

export function loadUsageStats(): UsageStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyUsageStats();
    const parsed = JSON.parse(raw) as Partial<UsageStats>;
    return {
      processed: Number(parsed.processed) || 0,
      corrected: Number(parsed.corrected) || 0,
      backups: Number(parsed.backups) || 0,
      closes: Number(parsed.closes) || 0,
      firstUse: typeof parsed.firstUse === "string" ? parsed.firstUse : new Date().toISOString(),
      lastUse: typeof parsed.lastUse === "string" ? parsed.lastUse : new Date().toISOString(),
      monthly: parsed.monthly && typeof parsed.monthly === "object" ? parsed.monthly : {},
    };
  } catch {
    return emptyUsageStats();
  }
}

function save(stats: UsageStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats));
  } catch (err) {
    console.error("usageStats save failed", err);
  }
}

export type UsageEvent = "processed" | "corrected" | "backup" | "close";

export function recordUsage(event: UsageEvent, count = 1): void {
  const stats = loadUsageStats();
  const key = monthKey();
  const m = stats.monthly[key] || (stats.monthly[key] = { processed: 0, corrected: 0 });
  const now = new Date().toISOString();
  stats.lastUse = now;
  if (!stats.firstUse) stats.firstUse = now;

  if (event === "processed") {
    stats.processed += count;
    m.processed += count;
  } else if (event === "corrected") {
    stats.corrected += count;
    m.corrected += count;
  } else if (event === "backup") {
    stats.backups += count;
  } else if (event === "close") {
    stats.closes += count;
  }
  save(stats);
}

/** 削減時間（時間、小数1桁は数値のまま）。 */
export function estimateHoursSaved(processed: number): number {
  return Math.round(((processed * MINUTES_SAVED_PER_DOC) / 60) * 10) / 10;
}

/** 手修正率（0-1）。processed が 0 のときは 0。 */
export function correctionRate(stats: UsageStats): number {
  if (!stats.processed) return 0;
  return Math.min(1, stats.corrected / stats.processed);
}

/** 今月分の集計。 */
export function currentMonthStats(stats: UsageStats): { processed: number; corrected: number } {
  return stats.monthly[monthKey()] || { processed: 0, corrected: 0 };
}
