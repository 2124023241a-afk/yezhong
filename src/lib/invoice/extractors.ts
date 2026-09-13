import type {
  FieldPosition,
  InvoiceDetailRow,
  InvoiceDocType,
  InvoiceFieldKey,
  InvoiceFields,
  InvoiceTemplate,
  LayoutFingerprint,
  OcrLineData,
  TaxBreakdownEntry,
} from "./types";
import { TEMPLATE_HINT_FIELDS } from "./ledger.ts";

export const EMPTY_INVOICE_FIELDS: InvoiceFields = {
  docType: "unknown",
  issuer: "",
  invoiceNumber: "",
  issueDate: "",
  dueDate: "",
  subtotal: "",
  tax: "",
  total: "",
  registrationNumber: "",
  paymentMethod: "",
  bankInfo: "",
  notes: "",
  receiptNumber: "",
  amount: "",
  taxIncluded: "",
  itemName: "",
  category: "",
  direction: "unset",
  taxRate: "10%",
};

const FIELD_KEYS: InvoiceFieldKey[] = [
  "docType",
  "issuer",
  "invoiceNumber",
  "issueDate",
  "dueDate",
  "subtotal",
  "tax",
  "total",
  "registrationNumber",
  "paymentMethod",
  "bankInfo",
  "notes",
  "receiptNumber",
  "amount",
  "taxIncluded",
  "itemName",
  "category",
  "direction",
  "taxRate",
];

export interface ExtractResult {
  fields: InvoiceFields;
  confidence: Record<InvoiceFieldKey, number>;
  sourcePositions: Partial<Record<InvoiceFieldKey, FieldPosition>>;
}

export interface TemplateMatch {
  template: InvoiceTemplate;
  score: number;
}

export type TemplateMatchReason =
  | "size"
  | "pageCount"
  | "layout"
  | "lowScore"
  | "noTemplates";

export interface TemplateMatchResult {
  match: TemplateMatch | null;
  reasons: TemplateMatchReason[];
  closestScore: number;
}

export function normalizeText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/\u3000/g, " ")
    .replace(/[Ａ-Ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[：:]/g, ":")
    .replace(/[－−ー]/g, "-")
    .replace(/[，、]/g, ",")
    .replace(/[．・]/g, ".")
    .replace(/\s+/g, " ")
    .replace(/([\u3040-\u30ff\u4e00-\u9fff])\s+(?=[\u3040-\u30ff\u4e00-\u9fff])/g, "$1")
    .trim();
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function cleanOcrDigits(value: string): string {
  return value
    .replace(/[Oo]/g, "0")
    .replace(/[l]/g, "1")
    .replace(/[I]/g, "1");
}

export function parseAmountText(value: string): string | null {
  const normalized = cleanOcrDigits(normalizeText(value))
    .replace(/\(\s*\d{1,2}\s*%\)/g, " ") // "消費税(10%) 350" -> the percentage must not be read as an amount
    .replace(/\d{1,2}\s*%/g, " ")
    .replace(/([\d,])\s+(?=\d)/g, "$1"); // OCR inserts spaces after commas: "3, 850"
  let match = normalized.match(/[¥￥]?\s*([\d,]+(?:[.,]\d+)?)/);
  if (!match) return null;
  let raw = match[1];
  // OCR misreads thousands separators: "294,.800" -> "294,800"
  raw = raw.replace(/,\s?\./, ",");
  if (/^\d{1,3}(?:,\d{3})*\.\d{3}$/.test(raw) || /^\d{1,3}\.\d{3}$/.test(raw)) {
    raw = raw.replace(/\.(?=\d{3}(?:,|$))/g, ",");
  }
  return raw.replace(/,/g, "");
}

// 消費税/税額行から税額を抽出する。OCRが「%」を「め」等と誤読して
// 税率(10/8)を税額と誤認しないよう、行内の金額トークンの最大値を採用する。
function parseTaxAmount(value: string): string | null {
  const cleaned = cleanOcrDigits(normalizeText(value))
    .replace(/\(\s*\d{1,2}\s*[%め％]\d?\)?/g, " ")
    .replace(/\d{1,2}\s*[%め％]/g, " ")
    .replace(/([\d,])\s+(?=\d)/g, "$1");
  const tokens = (cleaned.match(/\d[\d,.]*/g) || [])
    .map((t) => parseInt(t.replace(/\./g, ",").replace(/,/g, ""), 10))
    .filter((n) => Number.isFinite(n) && n >= 100);
  if (!tokens.length) return null;
  return String(Math.max(...tokens));
}

export function parseDateText(value: string): string | null {
  const text = cleanOcrDigits(normalizeText(value));
  const match = text.match(/(令和|平成|昭和)?\s*(\d{2,4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})\s*日?/);
  if (!match) return null;
  let year = parseInt(match[2], 10);
  if (match[1] === "令和") year += 2018;
  else if (match[1] === "平成") year += 1988;
  else if (match[1] === "昭和") year += 1925;
  else if (year < 100) year += 2000;
  return `${year}-${pad2(parseInt(match[3], 10))}-${pad2(parseInt(match[4], 10))}`;
}

function parseInvoiceNumber(value: string): string | null {
  const match = normalizeText(value).match(/([A-Za-z0-9][A-Za-z0-9_/-]{1,40})/);
  return match ? match[1] : null;
}

function emptyConfidence(): Record<InvoiceFieldKey, number> {
  return Object.fromEntries(FIELD_KEYS.map((key) => [key, 0])) as Record<InvoiceFieldKey, number>;
}

interface LabelResult {
  value: string;
  raw: string;
  line?: OcrLineData;
}

function readByLabel(
  lines: OcrLineData[],
  labels: string[],
  parse?: (value: string) => string | null
): LabelResult {
  const sortedLabels = [...labels].sort((a, b) => b.length - a.length);
  for (let index = 0; index < lines.length; index++) {
    const normalized = normalizeText(lines[index].text);
    const label = sortedLabels.find((candidate) => normalized.includes(candidate));
    if (!label) continue;
    const raw = normalized
      .slice(normalized.indexOf(label) + label.length)
      .replace(/^[:：\s]+/, "")
      .trim();
    const value = parse ? parse(raw) : normalizeText(raw) || null;
    if (value) return { value, raw, line: lines[index] };
    const next = lines[index + 1];
    if (next) {
      const nextValue = parse ? parse(next.text) : normalizeText(next.text) || null;
      if (nextValue) return { value: nextValue, raw: next.text, line: next };
    }
  }
  return { value: "", raw: "" };
}

function findLine(lines: OcrLineData[], test: (text: string) => boolean): OcrLineData | undefined {
  return lines.find((line) => test(normalizeText(line.text)));
}

function extractIssuer(lines: OcrLineData[]): LabelResult {
  const clean = (text: string): string =>
    normalizeText(text)
      .replace(/^(発行|発行者|請求元|発行元|御中|殿|様)\s*[:：]?\s*/i, "")
      .replace(/\s*(様|御中|殿|行)$/, "");
  const named = findLine(lines, (text) =>
    /(株式会社|合同会社|有限会社|合名会社|個人事業主|事務所|法人)/.test(text)
  );
  if (named) return { value: clean(named.text), raw: named.text, line: named };
  const first = lines.slice(0, Math.min(5, lines.length)).find((line) => {
    const text = normalizeText(line.text);
    return (
      text.length >= 2 &&
      !/^(請求書|領収書|見積書|納品書|No\.|T\d{13}|20\d{2}|令和|平成)/.test(text) &&
      !/^[\d,:：()（）\s円¥￥]+$/.test(text)
    );
  });
  return first
    ? { value: clean(first.text), raw: first.text, line: first }
    : { value: "", raw: "" };
}

function extractRegistration(lines: OcrLineData[]): LabelResult {
  const line = findLine(lines, (text) => /T\d{13}/.test(text) || /登録番号/.test(text));
  if (!line) return { value: "", raw: "" };
  const normalized = normalizeText(line.text);
  // OCR often misreads the leading T as "1" (T123... -> 1123...).
  const match = normalized.match(/[T1]\d{13}/);
  const value = match ? match[0].replace(/^1(?=\d{13}$)/, "T") : "";
  return { value, raw: line.text, line };
}

function extractPaymentMethod(lines: OcrLineData[]): LabelResult {
  const line = findLine(lines, (text) => /振込|口座振替|現金|クレジット|銀行振込|コンビニ/.test(text));
  if (!line) return { value: "", raw: "" };
  const normalized = normalizeText(line.text);
  const after = normalized.split(":").pop()?.trim() || normalized;
  const method = after.match(/(振込|口座振替|現金|クレジット|銀行振込|コンビニ)/)?.[1] || "";
  return { value: method, raw: normalized, line };
}

function extractMultiLine(lines: OcrLineData[], label: string, maxLines: number): LabelResult {
  const index = lines.findIndex((line) => normalizeText(line.text).includes(label));
  if (index < 0) return { value: "", raw: "" };
  // ラベル行に同じ行の内容があればそれを優先（「但し書き: 運送料」形式）。
  const inlineAfter = normalizeText(lines[index].text).split(label)[1]?.replace(/^[:：\s]+/, "").trim();
  if (inlineAfter) return { value: inlineAfter, raw: inlineAfter, line: lines[index] };
  const parts: string[] = [];
  let cursor = index + 1;
  while (cursor < lines.length && parts.length < maxLines) {
    const text = normalizeText(lines[cursor].text);
    if (!text || /(発行日|支払期限|小計|消費税|合計|T\d{13}|20\d{2})/.test(text)) break;
    parts.push(text);
    cursor++;
  }
  if (parts.length === 0) {
    const after = normalizeText(lines[index].text).split(label)[1]?.replace(/^[:：\s]+/, "").trim() || "";
    if (after) parts.push(after);
  }
  return { value: parts.join(" / "), raw: parts.join(" / "), line: lines[index] };
}

function sourcePosition(line: OcrLineData | undefined, pageWidth: number, pageHeight: number): FieldPosition | undefined {
  if (!line) return undefined;
  return {
    x: line.bbox.x0 / pageWidth,
    y: line.bbox.y0 / pageHeight,
    w: Math.max(0.001, (line.bbox.x1 - line.bbox.x0) / pageWidth),
    h: Math.max(0.001, (line.bbox.y1 - line.bbox.y0) / pageHeight),
  };
}

function nearestLine(
  lines: OcrLineData[],
  position: FieldPosition,
  pageWidth: number,
  pageHeight: number
): OcrLineData | undefined {
  const cx = (position.x + position.w / 2) * pageWidth;
  const cy = (position.y + position.h / 2) * pageHeight;
  let best: OcrLineData | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    const lx = (line.bbox.x0 + line.bbox.x1) / 2;
    const ly = (line.bbox.y0 + line.bbox.y1) / 2;
    const distance = Math.hypot((lx - cx) / pageWidth, (ly - cy) / pageHeight);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = line;
    }
  }
  return bestDistance <= 0.07 ? best : undefined;
}

function parseFieldFromLine(field: InvoiceFieldKey, text: string): string | null {
  switch (field) {
    case "invoiceNumber":
      return parseInvoiceNumber(text);
    case "issueDate":
    case "dueDate":
      return parseDateText(text);
    case "subtotal":
    case "tax":
    case "total":
    case "amount":
      return parseAmountText(text);
    case "registrationNumber":
      return normalizeText(text).match(/T\d{13}/)?.[0] || null;
    case "paymentMethod":
      return normalizeText(text).match(/(振込|口座振替|現金|クレジット|銀行振込|コンビニ)/)?.[1] || null;
    case "docType":
      return text.includes("領収書") ? "receipt" : text.includes("請求書") ? "invoice" : "unknown";
    case "taxIncluded":
      return text.includes("税込") ? "税込" : text.includes("税抜") ? "税抜" : null;
    default:
      return normalizeText(text) || null;
  }
}

export function applyTemplate(
  lines: OcrLineData[],
  template: InvoiceTemplate,
  pageWidth: number,
  pageHeight: number
): ExtractResult {
  const fields = { ...EMPTY_INVOICE_FIELDS };
  const confidence = emptyConfidence();
  const sourcePositions: Partial<Record<InvoiceFieldKey, FieldPosition>> = {};

  for (const [field, position] of Object.entries(template.fieldMapping) as [InvoiceFieldKey, FieldPosition][]) {
    const line = nearestLine(lines, position, pageWidth, pageHeight);
    const value = line ? parseFieldFromLine(field, line.text) : null;
    if (value) {
      if (field === "docType") {
        fields.docType = value as InvoiceDocType;
      } else if (field === "direction") {
        fields.direction = value === "income" || value === "expense" ? value : "unset";
      } else {
        fields[field] = value;
      }
      confidence[field] = 90;
      sourcePositions[field] = sourcePosition(line, pageWidth, pageHeight);
    }
  }

  for (const field of TEMPLATE_HINT_FIELDS) {
    if (field === "docType" || field === "direction") continue;
    const hint = template.fieldHints?.[field];
    if (hint && !fields[field]) {
      fields[field] = hint;
      confidence[field] = 96;
    }
  }

  return { fields, confidence, sourcePositions };
}

export function extractFields(
  lines: OcrLineData[],
  pageWidth: number,
  pageHeight: number,
  template?: InvoiceTemplate
): ExtractResult {
  const templateResult = template
    ? applyTemplate(lines, template, pageWidth, pageHeight)
    : null;
  const fields: InvoiceFields = templateResult ? templateResult.fields : { ...EMPTY_INVOICE_FIELDS };
  const confidence = templateResult ? templateResult.confidence : emptyConfidence();
  const sourcePositions: Partial<Record<InvoiceFieldKey, FieldPosition>> = templateResult
    ? templateResult.sourcePositions
    : {};
  const fullText = normalizeText(lines.map((line) => line.text).join("\n"));

  if (fields.docType === "unknown") {
    fields.docType = fullText.includes("領収書") && !fullText.includes("請求書")
      ? "receipt"
      : fullText.includes("請求書")
        ? "invoice"
        : "unknown";
    if (fields.docType !== "unknown") confidence.docType = 70;
  }

  if (fields.direction === "unset" || !fields.direction) {
    fields.direction = fields.docType === "receipt"
      ? "expense"
      : fields.docType === "invoice"
        ? "income"
        : "unset";
  }
  if (!fields.taxRate || fields.taxRate === "10%") {
    const breakdown = extractTaxBreakdown(lines);
    if (breakdown.length === 1) fields.taxRate = breakdown[0].rate;
  }
  if (!fields.taxRate) fields.taxRate = "10%";

  if (!fields.issuer) {
    const issuer = extractIssuer(lines);
    fields.issuer = issuer.value;
    if (issuer.value) {
      confidence.issuer = issuer.line && /(株式会社|合同会社|有限会社|合名会社|個人事業主|事務所)/.test(normalizeText(issuer.line.text)) ? 80 : 65;
      sourcePositions.issuer = sourcePosition(issuer.line, pageWidth, pageHeight);
    }
  }

  const invoiceNumber = readByLabel(lines, ["請求書番号", "請求書No", "請求番号", "No."], parseInvoiceNumber);
  if (!fields.invoiceNumber && invoiceNumber.value) {
    fields.invoiceNumber = invoiceNumber.value;
    confidence.invoiceNumber = 88;
    sourcePositions.invoiceNumber = sourcePosition(invoiceNumber.line, pageWidth, pageHeight);
  }

  const receiptNumber = readByLabel(lines, ["領収書番号", "レシートNo"], parseInvoiceNumber);
  if (!fields.receiptNumber && receiptNumber.value) {
    fields.receiptNumber = receiptNumber.value;
    confidence.receiptNumber = 88;
    sourcePositions.receiptNumber = sourcePosition(receiptNumber.line, pageWidth, pageHeight);
  }

  const issueDate = readByLabel(lines, ["発行日", "発行年月日", "日付", "日"], parseDateText);
  if (!fields.issueDate && issueDate.value) {
    fields.issueDate = issueDate.value;
    confidence.issueDate = issueDate.line ? 92 : 75;
    sourcePositions.issueDate = sourcePosition(issueDate.line, pageWidth, pageHeight);
  } else if (!fields.issueDate) {
    const dateLine = findLine(lines, (text) => /^(20\d{2}|令和|平成)/.test(text) && !!parseDateText(text));
    if (dateLine) {
      fields.issueDate = parseDateText(dateLine.text) || "";
      confidence.issueDate = 70;
      sourcePositions.issueDate = sourcePosition(dateLine, pageWidth, pageHeight);
    }
  }

  const dueDate = readByLabel(lines, ["お支払い期限", "支払期限", "支払期日", "振込期限"], parseDateText);
  if (!fields.dueDate && dueDate.value) {
    fields.dueDate = dueDate.value;
    confidence.dueDate = 90;
    sourcePositions.dueDate = sourcePosition(dueDate.line, pageWidth, pageHeight);
  }

  const subtotal = readByLabel(lines, ["小計（税抜）", "小計", "税抜金額", "本体価格"], parseAmountText);
  if (!fields.subtotal && subtotal.value) {
    fields.subtotal = subtotal.value;
    confidence.subtotal = 85;
    sourcePositions.subtotal = sourcePosition(subtotal.line, pageWidth, pageHeight);
  }

  const tax = readByLabel(lines, ["消費税", "税額"], parseTaxAmount);
  if (!fields.tax && tax.value) {
    fields.tax = tax.value;
    confidence.tax = 85;
    sourcePositions.tax = sourcePosition(tax.line, pageWidth, pageHeight);
  }

  const total = readByLabel(lines, ["税込合計", "合計（税込）", "お支払合計", "総計", "合計"], parseAmountText);
  if (!fields.total && total.value) {
    fields.total = total.value;
    confidence.total = 85;
    sourcePositions.total = sourcePosition(total.line, pageWidth, pageHeight);
  }

  const registration = extractRegistration(lines);
  if (!fields.registrationNumber && registration.value) {
    fields.registrationNumber = registration.value;
    confidence.registrationNumber = 98;
    sourcePositions.registrationNumber = sourcePosition(registration.line, pageWidth, pageHeight);
  }

  // 実レシート向けフォールバック: 「合計」等がOCR誤読（例: 合言十）されても拾う。
  if (!fields.total) {
    for (let i = 0; i < lines.length; i++) {
      const text = normalizeText(lines[i].text);
      if (/合計|合言|お買上|お会計|ご購入|総額/.test(text)) {
        const v = parseAmountText(text) || (i + 1 < lines.length ? parseAmountText(normalizeText(lines[i + 1].text)) : null);
        if (v) {
          fields.total = v;
          confidence.total = 60;
          break;
        }
      }
    }
  }
  // 税額フォールバック: 「内消費税等」等の表記ゆれにも対応。
  if (!fields.tax) {
    for (const line of lines) {
      if (/消費税|税額|内税|税等/.test(normalizeText(line.text))) {
        const v = parseTaxAmount(line.text);
        if (v) {
          fields.tax = v;
          confidence.tax = 55;
          break;
        }
      }
    }
  }

  const payment = extractPaymentMethod(lines);
  if (!fields.paymentMethod && payment.value) {
    fields.paymentMethod = payment.value;
    confidence.paymentMethod = 82;
    sourcePositions.paymentMethod = sourcePosition(payment.line, pageWidth, pageHeight);
  }

  const bank = extractMultiLine(lines, "振込先", 3);
  if (!fields.bankInfo && bank.value) {
    fields.bankInfo = bank.value;
    confidence.bankInfo = 75;
    sourcePositions.bankInfo = sourcePosition(bank.line, pageWidth, pageHeight);
  }

  const notesResult = extractMultiLine(lines, "備考", 3);
  if (!notesResult.value) {
    const itemResult = extractMultiLine(lines, "但し書き", 3);
    if (!fields.itemName && itemResult.value) {
      fields.itemName = itemResult.value;
      confidence.itemName = 80;
      sourcePositions.itemName = sourcePosition(itemResult.line, pageWidth, pageHeight);
    }
  } else if (!fields.notes) {
    fields.notes = notesResult.value;
    confidence.notes = 72;
    sourcePositions.notes = sourcePosition(notesResult.line, pageWidth, pageHeight);
  }

  const amount = readByLabel(lines, ["金額", "お預かり", "合計"], parseAmountText);
  if (!fields.amount && amount.value) {
    fields.amount = amount.value;
    confidence.amount = 85;
    sourcePositions.amount = sourcePosition(amount.line, pageWidth, pageHeight);
  }

  const taxIncludedLine = findLine(lines, (text) => text.includes("税込") || text.includes("税抜"));
  if (!fields.taxIncluded && taxIncludedLine) {
    fields.taxIncluded = taxIncludedLine.text.includes("税込") ? "税込" : "税抜";
    confidence.taxIncluded = 75;
    sourcePositions.taxIncluded = sourcePosition(taxIncludedLine, pageWidth, pageHeight);
  }

  const itemName = readByLabel(lines, ["但し書き", "項目", "品名"], (value) => normalizeText(value) || null);
  if (!fields.itemName && itemName.value) {
    fields.itemName = itemName.value;
    confidence.itemName = 80;
    sourcePositions.itemName = sourcePosition(itemName.line, pageWidth, pageHeight);
  }

  const reconciled = reconcileAmounts(fields);
  for (const key of reconciled.corrected) {
    confidence[key] = Math.max(confidence[key], 95);
  }

  return { fields: reconciled.fields, confidence, sourcePositions };
}

export function buildFingerprint(lines: OcrLineData[], pageWidth: number, pageHeight: number): LayoutFingerprint {
  const cols = 8;
  const rows = 12;
  const cells = new Set<number>();
  for (const line of lines) {
    const nx0 = Math.max(0, Math.min(cols - 1, Math.floor((line.bbox.x0 / pageWidth) * cols)));
    const nx1 = Math.max(0, Math.min(cols - 1, Math.floor(((line.bbox.x1 / pageWidth) * cols) - 0.001)));
    const ny0 = Math.max(0, Math.min(rows - 1, Math.floor((line.bbox.y0 / pageHeight) * rows)));
    const ny1 = Math.max(0, Math.min(rows - 1, Math.floor(((line.bbox.y1 / pageHeight) * rows) - 0.001)));
    for (let x = nx0; x <= nx1; x++) {
      for (let y = ny0; y <= ny1; y++) {
        cells.add(y * cols + x);
      }
    }
  }
  const hasStamp = lines.some((line) => /印|㊞|判/.test(line.text));
  const pageCount = lines.reduce((max, line) => Math.max(max, line.page || 1), 1);
  return {
    pageWidth,
    pageHeight,
    pageCount,
    blockCount: lines.length,
    cells: Array.from(cells),
    hasStamp,
  };
}

export function matchTemplate(
  fingerprint: LayoutFingerprint,
  templates: InvoiceTemplate[]
): TemplateMatchResult {
  if (!templates.length) {
    return { match: null, reasons: ["noTemplates"], closestScore: 0 };
  }
  const current = new Set(fingerprint.cells);
  let best: TemplateMatch | null = null;
  let closestScore = 0;
  const reasons = new Set<TemplateMatchReason>();
  for (const template of templates) {
    const f = template.fingerprint;
    const sameSize =
      Math.abs(f.pageWidth - fingerprint.pageWidth) / Math.max(fingerprint.pageWidth, 1) < 0.05 &&
      Math.abs(f.pageHeight - fingerprint.pageHeight) / Math.max(fingerprint.pageHeight, 1) < 0.05;
    const samePages = (f.pageCount ?? 1) === (fingerprint.pageCount ?? 1);
    if (!sameSize) {
      reasons.add("size");
      continue;
    }
    if (!samePages) {
      reasons.add("pageCount");
      continue;
    }
    const candidate = new Set(f.cells);
    const intersection = Array.from(current).filter((cell) => candidate.has(cell)).length;
    const union = new Set([...current, ...candidate]).size;
    const score = union ? intersection / union : 0;
    if (score > closestScore) closestScore = score;
    if (score >= 0.55 && (!best || score > best.score)) {
      best = { template, score };
    } else if (score > 0) {
      reasons.add("layout");
    }
  }
  if (best) {
    return { match: best, reasons: [], closestScore: best.score };
  }
  if (closestScore > 0 && closestScore < 0.55) reasons.add("lowScore");
  if (reasons.size === 0) reasons.add("layout");
  return { match: null, reasons: Array.from(reasons), closestScore };
}

export function requiredFieldKeys(docType: InvoiceDocType): InvoiceFieldKey[] {
  if (docType === "receipt") {
    return ["issuer", "issueDate", "amount", "taxIncluded"];
  }
  if (docType === "invoice") {
    return ["issuer", "issueDate", "subtotal", "tax", "total"];
  }
  return ["issuer", "issueDate"];
}

const DETAIL_HEADER_LABELS = ["品名", "項目", "内容", "摘要"];
const DETAIL_COLUMN_LABELS = ["数量", "単価", "単価（税抜）", "金額", "金額（税抜）", "税抜金額"];

export interface ReconciliationResult {
  fields: InvoiceFields;
  corrected: InvoiceFieldKey[];
}

// Fix the most expensive OCR errors on amounts using arithmetic self-checks:
//   total = subtotal + tax   (tax-inclusive totals)
//   subtotal = sum of detail rows when it matches the total (or total - tax)
// Only applies corrections backed by strong evidence; never guesses.
export function reconcileAmounts(
  fields: InvoiceFields,
  detailRows?: InvoiceDetailRow[]
): ReconciliationResult {
  const out = { ...fields };
  const corrected: InvoiceFieldKey[] = [];
  const amountOf = (value: string): number => {
    const parsed = parseAmountText(value);
    return parsed ? Number(parsed.replace(/,/g, "")) : 0;
  };
  const setAmount = (key: "subtotal" | "tax" | "total", value: number) => {
    if (value <= 0) return;
    out[key] = String(value);
    corrected.push(key);
  };

  const subtotal = amountOf(out.subtotal);
  const tax = amountOf(out.tax);
  const total = amountOf(out.total);

  // 1) total = subtotal + tax when both parts are present.
  if (subtotal > 0 && tax > 0) {
    const expected = subtotal + tax;
    if (total <= 0) {
      setAmount("total", expected);
    } else if (total !== expected && expected > 0) {
      const digitShift = total === expected * 10 || total === expected / 10 || total === expected * 100 || total === expected / 100;
      if (digitShift || Math.abs(total - expected) <= 2) {
        setAmount("total", expected);
      }
    }
  }

  // 2) Infer subtotal from detail rows when the sum is fully consistent.
  if (detailRows?.length && subtotal <= 0 && !corrected.includes("subtotal")) {
    const sum = detailRows.reduce((acc, row) => acc + amountOf(row.amount), 0);
    if (sum > 0) {
      const totalN = amountOf(out.total);
      const taxN = amountOf(out.tax);
      if (totalN > 0 && (sum === totalN || (taxN > 0 && sum === totalN - taxN))) {
        setAmount("subtotal", sum);
      }
    }
  }

  // 3) Derive the missing part when total and one part are present, and the
  //    gap looks like a plausible consumption tax (4%-15% of the base).
  if (total > 0 && subtotal > 0 && tax <= 0 && total > subtotal) {
    const gap = total - subtotal;
    const ratio = gap / subtotal;
    if (ratio >= 0.04 && ratio <= 0.15) {
      setAmount("tax", gap);
    }
  }
  if (total > 0 && tax > 0 && subtotal <= 0 && total > tax) {
    const implied = total - tax;
    if (tax / implied >= 0.04 && tax / implied <= 0.15) {
      setAmount("subtotal", implied);
    }
  }

  return { fields: out, corrected };
}

export function extractTaxBreakdown(lines: OcrLineData[]): TaxBreakdownEntry[] {
  const out: TaxBreakdownEntry[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const normalized = normalizeText(line.text);
    const rateMatch = normalized.match(/(\d{1,2})\s*[％%]/) || normalized.match(/税率[^\d]*(\d{1,2})/);
    if (!rateMatch) continue;
    const rate = rateMatch[1] + "%";
    const amountMatch = normalized.match(/(\d[\d,]*)\s*円?$/);
    const amount = amountMatch ? amountMatch[1] : "";
    if (!amount) continue;
    const key = rate + ":" + amount;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ rate, amount });
  }
  return out.slice(0, 4);
}

export function extractDetailRows(lines: OcrLineData[]): InvoiceDetailRow[] {
  const candidates = lines.filter((line) => line.words && line.words.length > 1);
  if (!candidates.length) return [];

  // 1) Locate the header band: a row (or same-y sibling rows) carrying an
  //    item-name label plus numeric column labels.
  let header: OcrLineData | undefined;
  let headerIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineWords = (line.words || []).map((w) => normalizeText(w.text));
    const hasNameLabel = lineWords.some((w) => DETAIL_HEADER_LABELS.some((label) => w.includes(label)));
    const numericLabels = lineWords.filter((w) => DETAIL_COLUMN_LABELS.some((label) => w.includes(label)));
    if (!hasNameLabel && numericLabels.length === 0) continue;
    const band = lines.filter((other) => {
      if (other === line) return false;
      const overlapY = Math.min(line.bbox.y1, other.bbox.y1) - Math.max(line.bbox.y0, other.bbox.y0);
      const headerHeight = Math.max(1, line.bbox.y1 - line.bbox.y0);
      return overlapY / headerHeight >= 0.5;
    });
    const allWords = [line, ...band].flatMap((l) => (l.words || []).map((w) => ({ ...w, text: normalizeText(w.text) })));
    const nameWord = allWords.find((w) => DETAIL_HEADER_LABELS.some((label) => w.text.includes(label)));
    const columnWords = allWords.filter((w) => DETAIL_COLUMN_LABELS.some((label) => w.text.includes(label)));
    if (nameWord && columnWords.length >= 2) {
      header = line;
      headerIndex = i;
      break;
    }
  }
  if (!header) return [];

  // 2) Column boundaries from the header band words (label x centers).
  const headerBand = [header, ...lines.filter((other) => {
    if (other === header) return false;
    const overlapY = Math.min(header.bbox.y1, other.bbox.y1) - Math.max(header.bbox.y0, other.bbox.y0);
    const headerHeight = Math.max(1, header.bbox.y1 - header.bbox.y0);
    return overlapY / headerHeight >= 0.5;
  })];
  const headerWords = headerBand
    .flatMap((l) => (l.words || []).map((w) => ({ ...w, text: normalizeText(w.text) })))
    .sort((a, b) => a.bbox.x0 - b.bbox.x0);
  const nameColumn = headerWords.find((w) => DETAIL_HEADER_LABELS.some((label) => w.text.includes(label)));
  const numericColumns = headerWords.filter((w) => DETAIL_COLUMN_LABELS.some((label) => w.text.includes(label)));
  if (!nameColumn || numericColumns.length === 0) return [];

  const boundaries: { kind: "quantity" | "unitPrice" | "amount"; x0: number; x1: number }[] = [];
  for (let i = 0; i < numericColumns.length; i++) {
    const current = numericColumns[i];
    const next = numericColumns[i + 1];
    const x1 = next ? (current.bbox.x1 + next.bbox.x0) / 2 : current.bbox.x1 + (current.bbox.x1 - current.bbox.x0) * 2;
    const kind = current.text.includes("数量") ? "quantity" : current.text.includes("単価") ? "unitPrice" : "amount";
    boundaries.push({ kind, x0: current.bbox.x0, x1 });
  }

  // 3) Body rows: lines below the header inside the table's x-range.
  const tableX0 = nameColumn.bbox.x0;
  const tableX1 = boundaries[boundaries.length - 1].x1;
  const rows: InvoiceDetailRow[] = [];
  for (let i = headerIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.bbox.y0 > header.bbox.y1 + (header.bbox.y1 - header.bbox.y0) * 6) break;
    if (line.bbox.x1 < tableX0 || line.bbox.x0 > tableX1) continue;
    const words = (line.words || [])
      .map((w) => ({ text: normalizeText(w.text), bbox: w.bbox, confidence: w.confidence }))
      .filter((w) => w.text.length > 0)
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    if (!words.length) continue;
    const nameText = words
      .filter((w) => w.bbox.x1 <= nameColumn.bbox.x1 + (boundaries[0] ? (boundaries[0].x0 - nameColumn.bbox.x1) * 0.4 : 0) || w.bbox.x0 < boundaries[0]?.x0)
      .filter((w) => !/^[\d,.:円￥¥]+$/.test(w.text))
      .map((w) => w.text)
      .join(" ");
    const numeric = words.filter((w) => /^\d[\d,.]*$/.test(w.text) && w.bbox.x0 >= boundaries[0]?.x0);
    const name = nameText.trim();
    if (!name || numeric.length === 0) continue;
    if (/(合計|小計|総計|消費税|税額|差引|請求額|内訳)/.test(name)) continue;

    const cells: Record<string, string> = {};
    for (const word of numeric) {
      const boundary = boundaries.find((b) => word.bbox.x0 >= b.x0 && word.bbox.x0 <= b.x1);
      const kind = boundary ? boundary.kind : "amount";
      cells[kind] = word.text;
    }
    const quantity = cells.quantity || "";
    const unitPrice = cells.unitPrice || "";
    const amount = cells.amount || "";
    const taxRate = header.text.includes("10%") ? "10%" : header.text.includes("8%") ? "8%" : "";
    rows.push({
      itemName: name,
      quantity,
      unitPrice,
      amount: amount || (quantity && unitPrice ? String(Math.round(Number(quantity.replace(/,/g, "")) * Number(unitPrice.replace(/,/g, "")))) : ""),
      taxRate,
    });
  }
  return rows.slice(0, 50);
}
