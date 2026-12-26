import type {
  InvoiceDocType,
  InvoiceDuplicateDecision,
  InvoiceDuplicateDecisionKind,
  InvoiceDuplicateReason,
  InvoiceFieldKey,
  InvoiceItem,
  InvoiceTemplate,
} from "./types";

export interface DuplicateMatch {
  itemId: string;
  reason: InvoiceDuplicateReason;
  matchedDate: string;
}

export interface DuplicateMergeResult {
  items: InvoiceItem[];
  canonicalId: string;
  mergedId: string;
  filledFields: InvoiceFieldKey[];
}

export interface DuplicateMergePreview {
  canonicalId: string;
  duplicateId: string;
  filledFields: InvoiceFieldKey[];
  conflictingFields: InvoiceFieldKey[];
}

export interface LedgerRow {
  id: string;
  date: string;
  docType: InvoiceDocType;
  issuer: string;
  category: string;
  number: string;
  total: string;
  status: InvoiceItem["status"];
  templateName?: string;
  duplicateReasons: DuplicateMatch["reason"][];
  paymentStatus: "unpaid" | "paid";
  avgConfidence: number;
  lowConfidenceCount: number;
}

export interface UnpaidScheduleRow {
  period: string;
  issuer: string;
  count: number;
  total: number;
}

const LOW_CONFIDENCE_THRESHOLD = 75;

// Stable fields worth remembering per layout template. Invoice numbers,
// dates, and amounts change per document and are never reused from memory.
export const TEMPLATE_HINT_FIELDS: InvoiceFieldKey[] = [
  "issuer",
  "paymentMethod",
  "bankInfo",
  "registrationNumber",
  "notes",
  "itemName",
];

export const PRESET_INVOICE_CATEGORIES = [
  "仕入高",
  "外注費",
  "消耗品費",
  "旅費交通費",
  "通信費",
  "水道光熱費",
  "地代家賃",
  "広告宣伝費",
  "接待交際費",
  "会議費",
  "新聞図書費",
  "保険料",
  "雑費",
] as const;

export function normalizeKeyValue(value: string): string {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[，、]/g, ",")
    .replace(/[．・]/g, ".")
    .replace(/\s+/g, "")
    .trim();
}

function itemAmount(item: InvoiceItem): string {
  return item.fields.total || item.fields.amount || item.fields.subtotal || "";
}

export function itemQualityStats(confidence: Record<InvoiceFieldKey, number>): { avg: number; lowCount: number } {
  const values = Object.values(confidence).filter((value) => typeof value === "number" && value > 0);
  if (!values.length) return { avg: 0, lowCount: 0 };
  const avg = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const lowCount = values.filter((value) => value < LOW_CONFIDENCE_THRESHOLD).length;
  return { avg, lowCount };
}

export function shouldOfferAccurateRetry(
  item: Pick<InvoiceItem, "ocrEngine" | "qualityHint">,
  avgConfidence: number
): boolean {
  if (item.ocrEngine === "accurate") return false;
  return Boolean(item.qualityHint) || (avgConfidence > 0 && avgConfidence < LOW_CONFIDENCE_THRESHOLD);
}

export function resolveItemQualityNotice(
  item: Pick<InvoiceItem, "qualityHint">,
  avgConfidence: number,
  labels: { lowQuality: string; lowConfidence: string; lowConfidenceHint: string }
): { label: string; hint: string } {
  const lowConfidence = (avgConfidence > 0 && avgConfidence < LOW_CONFIDENCE_THRESHOLD) ||
    item.qualityHint === labels.lowConfidenceHint;
  const hasImageWarning = Boolean(item.qualityHint && item.qualityHint !== labels.lowConfidenceHint);
  const reasons = [item.qualityHint, lowConfidence ? labels.lowConfidenceHint : ""]
    .filter((reason, index, all): reason is string => Boolean(reason) && all.indexOf(reason) === index);
  const labelsToShow = [
    hasImageWarning ? labels.lowQuality : "",
    lowConfidence ? labels.lowConfidence : "",
  ].filter(Boolean);
  return { label: labelsToShow.join("・"), hint: reasons.join("\n") };
}

function decisionCovers(
  item: InvoiceItem,
  matchedItemId: string,
  reason: InvoiceDuplicateReason
): boolean {
  return Boolean(item.duplicateDecisions?.some(
    (decision) => decision.matchedItemId === matchedItemId && decision.reason === reason
  ));
}

export function isDuplicateSuppressed(item: InvoiceItem, match: DuplicateMatch, other?: InvoiceItem): boolean {
  return decisionCovers(item, match.itemId, match.reason)
    || Boolean(other && decisionCovers(other, item.id, match.reason));
}

export function findDuplicateCandidates(item: InvoiceItem, history: InvoiceItem[]): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const issuer = normalizeKeyValue(item.fields.issuer);
  const number = normalizeKeyValue(item.fields.invoiceNumber || item.fields.receiptNumber);
  const amount = normalizeKeyValue(itemAmount(item));
  const month = (item.fields.issueDate || "").slice(0, 7);

  for (const other of history) {
    if (other.id === item.id) continue;
    if (other.status === "queued" || other.status === "ocr" || other.status === "error") continue;

    const otherIssuer = normalizeKeyValue(other.fields.issuer);
    const otherNumber = normalizeKeyValue(other.fields.invoiceNumber || other.fields.receiptNumber);
    const otherAmount = normalizeKeyValue(itemAmount(other));
    const otherMonth = (other.fields.issueDate || "").slice(0, 7);

    let reason: DuplicateMatch["reason"] | null = null;
    if (number && otherNumber && number === otherNumber && issuer && issuer === otherIssuer) {
      reason = "number";
    } else if (
      amount &&
      otherAmount &&
      amount === otherAmount &&
      issuer &&
      otherIssuer &&
      issuer === otherIssuer &&
      month &&
      otherMonth &&
      month === otherMonth
    ) {
      reason = "amount";
    }

    if (reason && !isDuplicateSuppressed(item, { itemId: other.id, reason, matchedDate: "" }, other)) {
      matches.push({ itemId: other.id, reason, matchedDate: other.fields.issueDate || "" });
    }
  }

  return matches;
}

export function buildDuplicateMap(items: InvoiceItem[]): Record<string, DuplicateMatch[]> {
  const map: Record<string, DuplicateMatch[]> = {};
  for (const item of items) {
    const matches = findDuplicateCandidates(item, items);
    if (matches.length) map[item.id] = matches;
  }
  return map;
}

function upsertDuplicateDecision(
  item: InvoiceItem,
  decision: InvoiceDuplicateDecision
): InvoiceItem {
  const decisions = (item.duplicateDecisions || []).filter(
    (entry) => !(entry.matchedItemId === decision.matchedItemId && entry.reason === decision.reason)
  );
  return { ...item, duplicateDecisions: [...decisions, decision] };
}

export function resolveDuplicateDecision(
  items: InvoiceItem[],
  sourceId: string,
  matchedItemId: string,
  reason: InvoiceDuplicateReason,
  kind: Exclude<InvoiceDuplicateDecisionKind, "merged">,
  options: { resolvedAt?: string; resolvedBy?: string } = {}
): InvoiceItem[] {
  const source = items.find((item) => item.id === sourceId);
  const matched = items.find((item) => item.id === matchedItemId);
  if (!source || !matched) return items;
  const resolvedAt = options.resolvedAt || new Date().toISOString();
  const base = { kind, reason, resolvedAt, resolvedBy: options.resolvedBy };
  return items.map((item) => {
    if (item.id === sourceId) {
      return upsertDuplicateDecision(item, { ...base, matchedItemId });
    }
    if (item.id === matchedItemId) {
      return upsertDuplicateDecision(item, { ...base, matchedItemId: sourceId });
    }
    return item;
  });
}

function isEmptyField(value: string): boolean {
  return !String(value || "").trim();
}

function chooseCanonical(source: InvoiceItem, matched: InvoiceItem): [InvoiceItem, InvoiceItem] {
  if (source.status === "confirmed" && matched.status !== "confirmed") return [source, matched];
  if (matched.status === "confirmed" && source.status !== "confirmed") return [matched, source];
  const sourceDate = source.createdAt || source.fields.issueDate || "";
  const matchedDate = matched.createdAt || matched.fields.issueDate || "";
  return sourceDate <= matchedDate ? [source, matched] : [matched, source];
}

export function previewDuplicateMerge(
  source: InvoiceItem,
  matched: InvoiceItem
): DuplicateMergePreview | null {
  if (source.deletedAt || matched.deletedAt) return null;
  const [canonical, duplicate] = chooseCanonical(source, matched);
  const filledFields: InvoiceFieldKey[] = [];
  const conflictingFields: InvoiceFieldKey[] = [];
  for (const key of Object.keys(canonical.fields) as InvoiceFieldKey[]) {
    const canonicalValue = String(canonical.fields[key] || "");
    const duplicateValue = String(duplicate.fields[key] || "");
    const missing = key === "direction" ? canonicalValue === "unset" : isEmptyField(canonicalValue);
    if (missing && !isEmptyField(duplicateValue) && duplicateValue !== "unset") {
      filledFields.push(key);
    } else if (
      !missing &&
      !isEmptyField(duplicateValue) &&
      duplicateValue !== "unset" &&
      normalizeKeyValue(canonicalValue) !== normalizeKeyValue(duplicateValue)
    ) {
      conflictingFields.push(key);
    }
  }
  return {
    canonicalId: canonical.id,
    duplicateId: duplicate.id,
    filledFields,
    conflictingFields,
  };
}

export function mergeDuplicateItems(
  items: InvoiceItem[],
  sourceId: string,
  matchedItemId: string,
  reason: InvoiceDuplicateReason,
  options: { resolvedAt?: string; resolvedBy?: string } = {}
): DuplicateMergeResult | null {
  const source = items.find((item) => item.id === sourceId);
  const matched = items.find((item) => item.id === matchedItemId);
  if (!source || !matched || source.deletedAt || matched.deletedAt) return null;

  const [canonical, duplicate] = chooseCanonical(source, matched);
  const fields = { ...canonical.fields };
  const filledFields: InvoiceFieldKey[] = [];
  for (const key of Object.keys(fields) as InvoiceFieldKey[]) {
    if (key === "direction") {
      if (
        fields.direction === "unset" &&
        (duplicate.fields.direction === "income" || duplicate.fields.direction === "expense")
      ) {
        fields.direction = duplicate.fields.direction;
        filledFields.push(key);
      }
      continue;
    }
    if (key === "docType") {
      if (fields.docType === "unknown" && duplicate.fields.docType !== "unknown") {
        fields.docType = duplicate.fields.docType;
        filledFields.push(key);
      }
      continue;
    }
    const duplicateValue = duplicate.fields[key];
    if (isEmptyField(fields[key]) && !isEmptyField(duplicateValue)) {
      fields[key] = duplicateValue;
      filledFields.push(key);
    }
  }
  const confidence = { ...canonical.confidence };
  for (const field of filledFields) {
    confidence[field] = duplicate.confidence[field] ?? confidence[field] ?? 0;
  }

  const resolvedAt = options.resolvedAt || new Date().toISOString();
  const baseDecision = { reason, resolvedAt, resolvedBy: options.resolvedBy };
  const nextItems = items.map((item) => {
    if (item.id === canonical.id) {
      const merged = {
        ...item,
        fields,
        confidence,
        detailRows: item.detailRows?.length ? item.detailRows : duplicate.detailRows,
        taxBreakdown: item.taxBreakdown?.length ? item.taxBreakdown : duplicate.taxBreakdown,
        sourcePositions: item.sourcePositions || duplicate.sourcePositions,
        templateId: item.templateId || duplicate.templateId,
      };
      return upsertDuplicateDecision(merged, {
        ...baseDecision,
        kind: "merged",
        matchedItemId: duplicate.id,
        filledFields,
      });
    }
    if (item.id === duplicate.id) {
      const archived = {
        ...item,
        deletedAt: item.deletedAt || resolvedAt,
        mergedIntoId: canonical.id,
        mergedAt: resolvedAt,
      };
      return upsertDuplicateDecision(archived, {
        ...baseDecision,
        kind: "merged",
        matchedItemId: canonical.id,
      });
    }
    return item;
  });
  return { items: nextItems, canonicalId: canonical.id, mergedId: duplicate.id, filledFields };
}

function csvCell(value: string | number): string {
  const text = String(value ?? "");
  const neutralized = /^[=+@]/.test(text) || /^-(?![0-9])/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

export function docTypeLabel(docType: InvoiceDocType): string {
  return docType === "receipt" ? "領収書" : docType === "invoice" ? "請求書" : "未判定";
}

export function statusLabel(status: InvoiceItem["status"]): string {
  return status === "confirmed" ? "確認済み" : status === "review" ? "確認待ち" : status;
}

export function duplicateLabel(reason: DuplicateMatch["reason"]): string {
  return reason === "number" ? "同一番号" : "同額・同月";
}

export function paymentStatusLabel(status: "unpaid" | "paid"): string {
  return status === "paid" ? "入金済み" : "未入金";
}

export function buildLedgerRows(
  items: InvoiceItem[],
  duplicateMap: Record<string, DuplicateMatch[]>,
  templates: InvoiceTemplate[]
): LedgerRow[] {
  const templateNames = new Map(templates.map((template) => [template.id, template.name]));
  const rows = items
    .filter((item) => item.status === "review" || item.status === "confirmed")
    .map((item) => {
      const stats = itemQualityStats(item.confidence);
      return {
        id: item.id,
        date: item.fields.issueDate || "",
        docType: item.fields.docType,
        issuer: item.fields.issuer || "未設定",
        category: item.fields.category || "",
        number: item.fields.invoiceNumber || item.fields.receiptNumber || "",
        total: itemAmount(item),
        status: item.status,
        templateName: item.templateId ? templateNames.get(item.templateId) : undefined,
        duplicateReasons: (duplicateMap[item.id] || []).map((match) => match.reason),
        paymentStatus: item.paymentStatus || "unpaid",
        avgConfidence: stats.avg,
        lowConfidenceCount: stats.lowCount,
      };
    });
  rows.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return rows;
}

export function ledgerCsv(rows: LedgerRow[]): string {
  const lines: (string | number)[][] = [
    ["日付", "種別", "発行元", "番号", "合計金額", "状態", "テンプレート", "重複", "勘定科目", "支払状況", "平均信頼度", "低信頼度"],
  ];
  for (const row of rows) {
    lines.push([
      row.date,
      docTypeLabel(row.docType),
      row.issuer,
      row.number,
      row.total,
      statusLabel(row.status),
      row.templateName || "",
      row.duplicateReasons.map(duplicateLabel).join(" / "),
      row.category,
      paymentStatusLabel(row.paymentStatus),
      row.avgConfidence,
      row.lowConfidenceCount,
    ]);
  }
  return lines.map((line) => line.map((cell) => csvCell(cell)).join(",")).join("\r\n");
}

export interface LedgerRowWithClient extends LedgerRow {
  clientName: string;
}

// 締め済み月報: a monthly close report with a header block, line items,
// totals and the unpaid balance — the deliverable of the monthly close step.
export function monthlyCloseCsv(
  rows: LedgerRow[],
  options: { clientName: string; month: string; closedAt?: string; companyName?: string }
): string {
  const lines: (string | number)[][] = [];
  lines.push(["月次締めレポート"]);
  lines.push(["顧客", options.clientName]);
  lines.push(["対象月", options.month]);
  if (options.companyName) lines.push(["発行者", options.companyName]);
  lines.push(["締め日時", options.closedAt || new Date().toLocaleString("ja-JP")]);
  lines.push([]);
  lines.push(["日付", "種別", "発行元", "番号", "合計金額", "状態", "勘定科目", "支払状況"]);
  for (const row of rows) {
    lines.push([
      row.date,
      docTypeLabel(row.docType),
      row.issuer,
      row.number,
      row.total,
      statusLabel(row.status),
      row.category,
      paymentStatusLabel(row.paymentStatus),
    ]);
  }
  const totals = ledgerTotals(rows);
  lines.push([]);
  lines.push(["件数", totals.count]);
  lines.push(["合計金額", totals.total]);
  lines.push(["未入金残高", totals.unpaidTotal]);
  return lines.map((line) => line.map((cell) => csvCell(cell)).join(",")).join("\r\n");
}

export function ledgerCsvWithClient(rows: LedgerRowWithClient[]): string {
  const lines: (string | number)[][] = [
    ["顧客", "日付", "種別", "発行元", "番号", "合計金額", "状態", "テンプレート", "重複", "勘定科目", "支払状況", "平均信頼度", "低信頼度"],
  ];
  for (const row of rows) {
    lines.push([
      row.clientName,
      row.date,
      docTypeLabel(row.docType),
      row.issuer,
      row.number,
      row.total,
      statusLabel(row.status),
      row.templateName || "",
      row.duplicateReasons.map(duplicateLabel).join(" / "),
      row.category,
      paymentStatusLabel(row.paymentStatus),
      row.avgConfidence,
      row.lowConfidenceCount,
    ]);
  }
  return lines.map((line) => line.map((cell) => csvCell(cell)).join(",")).join("\r\n");
}

export function ledgerTotals(rows: LedgerRow[]): { count: number; total: number; unpaidTotal: number } {
  let total = 0;
  let unpaidTotal = 0;
  for (const row of rows) {
    const parsed = Number(String(row.total || "").replace(/,/g, ""));
    if (Number.isFinite(parsed)) {
      total += parsed;
      if (row.paymentStatus !== "paid") unpaidTotal += parsed;
    }
  }
  return { count: rows.length, total, unpaidTotal };
}

export function unpaidSchedule(rows: LedgerRow[]): UnpaidScheduleRow[] {
  const map = new Map<string, UnpaidScheduleRow>();
  for (const row of rows) {
    if (row.paymentStatus === "paid") continue;
    const period = row.date ? row.date.slice(0, 7) : "未設定";
    const key = `${period}|${row.issuer}`;
    const entry = map.get(key) || { period, issuer: row.issuer, count: 0, total: 0 };
    entry.count++;
    entry.total += Number(String(row.total || "").replace(/,/g, "")) || 0;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => {
    if (a.period !== b.period) return a.period < b.period ? -1 : 1;
    return a.issuer.localeCompare(b.issuer, "ja");
  });
}

export function unpaidScheduleCsv(rows: UnpaidScheduleRow[]): string {
  const lines: (string | number)[][] = [
    ["期間", "発行元", "件数", "未収金額"],
  ];
  for (const row of rows) {
    lines.push([row.period, row.issuer, row.count, row.total]);
  }
  return lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
}
