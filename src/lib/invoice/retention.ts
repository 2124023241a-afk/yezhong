import type { InvoiceItem } from "./types";

// 電子帳簿保存法などで求められる書証の保存期間を、完全削除の前に確認するための純粋関数。
// 法的な最終判断は専門家の確認が必要だが、期間内の書証を確認なしに消してしまう事故を防ぐ。

export const DEFAULT_RETENTION_YEARS = 7;

function normalizeIsoDate(value: string): string | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

function monthsSince(isoDate: string, now: Date): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  let months = (now.getUTCFullYear() - year) * 12 + (now.getUTCMonth() - (month - 1));
  if (now.getUTCDate() < day) months -= 1;
  return months;
}

export interface RetentionStatus {
  // 法定保存期間内か、判定に必要な情報が足りないため保守的に削除を止めるべきか。
  protectedFromPurge: boolean;
  // 保存期間の起算日。判定できない場合は null。
  basisDate: string | null;
  // 保存期間の満了推定日（起算日 + 7年）。判定できない場合は null。
  expiresOn: string | null;
  // UI でそのまま表示できる短い理由コード。
  reason: "within-retention" | "missing-date" | "expired";
}

function addYears(isoDate: string, years: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year + years, month - 1, day));
  // 2月29日など存在しない日付は翌月へ繰り上がるため、そのまま ISO 化する。
  return date.toISOString().slice(0, 10);
}

export function retentionStatus(
  item: Pick<InvoiceItem, "fields"> | null | undefined,
  now: Date = new Date(),
  retentionYears: number = DEFAULT_RETENTION_YEARS,
): RetentionStatus {
  const raw = item?.fields?.issueDate || "";
  const basisDate = normalizeIsoDate(raw);
  if (!basisDate || retentionYears <= 0 || !Number.isFinite(retentionYears)) {
    return { protectedFromPurge: true, basisDate: basisDate, expiresOn: null, reason: "missing-date" };
  }
  const elapsed = monthsSince(basisDate, now);
  const expiresOn = addYears(basisDate, retentionYears);
  // 満了日当日はまだ保存義務があるため、7年を超えた日から削除可能とする。
  if (elapsed > retentionYears * 12) {
    return { protectedFromPurge: false, basisDate, expiresOn, reason: "expired" };
  }
  return { protectedFromPurge: true, basisDate, expiresOn, reason: "within-retention" };
}
