// 利用状況の記録（実績数字の自動生成）。
// 「何件処理したか・どれだけ修正したか・どれだけ取り込んだか」を端内で記録する。
// 外部送信なし。旧 v1 データは失わずに読み替える。

export interface UsageImportTotals {
  imported: number;
  skipped: number;
  failed: number;
}

export interface UsageMonth {
  processed: number;
  /** 手修正したフィールド数。旧データとの互換名。 */
  corrected: number;
  /** 1つ以上修正した書類数。旧データには無いため 0 から始まる。 */
  correctedDocs: number;
  imports: UsageImportTotals;
}

export interface UsageStats {
  version: 2;
  processed: number;
  /** 手修正したフィールド数（文書数ではない）。 */
  corrected: number;
  /** 1つ以上修正した書類数。 */
  correctedDocs: number;
  /** 書類単位の修正記録を開始したか。旧データでは false。 */
  correctionDocsTracked: boolean;
  backups: number;
  closes: number;
  imports: UsageImportTotals;
  firstUse: string;
  lastUse: string;
  /** 月別内訳（YYYY-MM）。 */
  monthly: Record<string, UsageMonth>;
  /** 修正された項目の内訳。個人情報を含む値ではなく、項目キーのみ。 */
  fieldCorrections: Record<string, number>;
}

const KEY = "gyoshuai.usageStats.v1";

/** 1 件あたりの想定削減時間（分）。手入力の手間を保守的に見積もる。 */
export const MINUTES_SAVED_PER_DOC = 2;

function monthKey(at = new Date()): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`;
}

function zeroImports(): UsageImportTotals {
  return { imported: 0, skipped: 0, failed: 0 };
}

function emptyMonth(): UsageMonth {
  return { processed: 0, corrected: 0, correctedDocs: 0, imports: zeroImports() };
}

function safeNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function normalizeImports(value: unknown): UsageImportTotals {
  if (!value || typeof value !== "object") return zeroImports();
  const row = value as Partial<UsageImportTotals>;
  return {
    imported: safeNumber(row.imported),
    skipped: safeNumber(row.skipped),
    failed: safeNumber(row.failed),
  };
}

function normalizeFieldCorrections(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, number> = {};
  for (const [field, count] of Object.entries(value)) {
    const normalized = safeNumber(count);
    if (field && normalized > 0) result[field] = normalized;
  }
  return result;
}

export function emptyUsageStats(): UsageStats {
  const now = new Date().toISOString();
  return {
    version: 2,
    processed: 0,
    corrected: 0,
    correctedDocs: 0,
    correctionDocsTracked: true,
    backups: 0,
    closes: 0,
    imports: zeroImports(),
    firstUse: now,
    lastUse: now,
    monthly: {},
    fieldCorrections: {},
  };
}

export function loadUsageStats(): UsageStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyUsageStats();
    const parsed = JSON.parse(raw) as Partial<UsageStats> & {
      monthly?: Record<string, Partial<UsageMonth>>;
    };
    const monthly: Record<string, UsageMonth> = {};
    for (const [key, value] of Object.entries(parsed.monthly || {})) {
      if (!value || typeof value !== "object") continue;
      monthly[key] = {
        processed: safeNumber(value.processed),
        corrected: safeNumber(value.corrected),
        correctedDocs: safeNumber(value.correctedDocs),
        imports: normalizeImports(value.imports),
      };
    }
    return {
      version: 2,
      processed: safeNumber(parsed.processed),
      corrected: safeNumber(parsed.corrected),
      correctedDocs: safeNumber(parsed.correctedDocs),
      correctionDocsTracked: parsed.correctionDocsTracked === true,
      backups: safeNumber(parsed.backups),
      closes: safeNumber(parsed.closes),
      imports: normalizeImports(parsed.imports),
      firstUse: typeof parsed.firstUse === "string" ? parsed.firstUse : new Date().toISOString(),
      lastUse: typeof parsed.lastUse === "string" ? parsed.lastUse : new Date().toISOString(),
      monthly,
      fieldCorrections: normalizeFieldCorrections(parsed.fieldCorrections),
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

export interface CorrectionUsageOptions {
  /** 修正した項目キー。値そのものは保存しない。 */
  field?: string;
  /** 同じ書類で今回が最初の修正か。 */
  firstForDocument?: boolean;
  /** 一括修正などで同時に修正したフィールド数。 */
  count?: number;
  /** 一括修正で新たに修正された書類数。 */
  documents?: number;
}

export function recordUsage(
  event: UsageEvent,
  countOrOptions: number | CorrectionUsageOptions = 1,
  at = new Date()
): void {
  const stats = loadUsageStats();
  const key = monthKey(at);
  const month = stats.monthly[key] || (stats.monthly[key] = emptyMonth());
  const now = new Date().toISOString();
  stats.lastUse = now;
  if (!stats.firstUse) stats.firstUse = now;

  if (event === "processed") {
    const count = typeof countOrOptions === "number" ? safeNumber(countOrOptions) : 1;
    stats.processed += count;
    month.processed += count;
  } else if (event === "corrected") {
    const options: CorrectionUsageOptions = typeof countOrOptions === "number"
      ? { count: countOrOptions }
      : countOrOptions;
    const count = safeNumber(options.count ?? 1);
    const documents = safeNumber(options.documents ?? (options.firstForDocument ? 1 : 0));
    // 旧データでも、この端末で書類単位の修正記録を始めた時点から正確な率を出す。
    stats.correctionDocsTracked = true;
    stats.corrected += count;
    stats.correctedDocs += documents;
    month.corrected += count;
    month.correctedDocs += documents;
    if (options.field && count > 0) {
      stats.fieldCorrections[options.field] = (stats.fieldCorrections[options.field] || 0) + count;
    }
  } else if (event === "backup") {
    const count = typeof countOrOptions === "number" ? safeNumber(countOrOptions) : 1;
    stats.backups += count;
  } else {
    const count = typeof countOrOptions === "number" ? safeNumber(countOrOptions) : 1;
    stats.closes += count;
  }
  save(stats);
}

export function recordImportUsage(imported: number, skipped = 0, failed = 0, at = new Date()): void {
  const stats = loadUsageStats();
  const key = monthKey(at);
  const month = stats.monthly[key] || (stats.monthly[key] = emptyMonth());
  const result: UsageImportTotals = {
    imported: safeNumber(imported),
    skipped: safeNumber(skipped),
    failed: safeNumber(failed),
  };
  stats.imports.imported += result.imported;
  stats.imports.skipped += result.skipped;
  stats.imports.failed += result.failed;
  month.imports.imported += result.imported;
  month.imports.skipped += result.skipped;
  month.imports.failed += result.failed;
  stats.lastUse = new Date().toISOString();
  save(stats);
}

/**
 * 直前の CSV 取込を取り消したときに、処理数と取込実績を同じ月から差し引く。
 * 実績値はどの項目も 0 未満にしない。
 */
export function reverseImportUsage(
  imported: number,
  skipped = 0,
  failed = 0,
  processed = imported,
  at = new Date()
): void {
  const stats = loadUsageStats();
  const key = monthKey(at);
  const month = stats.monthly[key] || (stats.monthly[key] = emptyMonth());
  const importedValue = Math.max(0, Math.floor(safeNumber(imported)));
  const skippedValue = Math.max(0, Math.floor(safeNumber(skipped)));
  const failedValue = Math.max(0, Math.floor(safeNumber(failed)));
  const processedValue = Math.max(0, Math.floor(safeNumber(processed)));
  stats.processed = Math.max(0, stats.processed - processedValue);
  stats.imports.imported = Math.max(0, stats.imports.imported - importedValue);
  stats.imports.skipped = Math.max(0, stats.imports.skipped - skippedValue);
  stats.imports.failed = Math.max(0, stats.imports.failed - failedValue);
  month.processed = Math.max(0, month.processed - processedValue);
  month.imports.imported = Math.max(0, month.imports.imported - importedValue);
  month.imports.skipped = Math.max(0, month.imports.skipped - skippedValue);
  month.imports.failed = Math.max(0, month.imports.failed - failedValue);
  stats.lastUse = new Date().toISOString();
  save(stats);
}

/** 削減時間（時間）。固定の保守的見積もりであることを呼び出し側でも明示する。 */
export function estimateHoursSaved(processed: number): number {
  return Math.round(((safeNumber(processed) * MINUTES_SAVED_PER_DOC) / 60) * 10) / 10;
}

/**
 * 手修正した書類の割合（0-1）。旧データには書類単位の記録が無いため null。
 * フィールド修正回数を書類数で割る従来の誤った口径は使わない。
 */
export function correctionRate(stats: UsageStats): number | null {
  if (!stats.correctionDocsTracked || !stats.processed) return null;
  return Math.min(1, stats.correctedDocs / stats.processed);
}

/** CSV 取込の成功率（0-1）。重複スキップは失敗に含めない。 */
export function importSuccessRate(stats: UsageStats): number | null {
  const attempted = stats.imports.imported + stats.imports.failed;
  if (attempted <= 0) return null;
  return Math.min(1, stats.imports.imported / attempted);
}

/** 処理済み 1 件あたりの平均修正フィールド数。 */
export function correctionsPerDocument(stats: UsageStats): number | null {
  if (!stats.processed) return null;
  return Math.round((stats.corrected / stats.processed) * 10) / 10;
}

/** 今月分の集計。 */
export function currentMonthStats(stats: UsageStats): UsageMonth {
  return stats.monthly[monthKey()] || emptyMonth();
}
