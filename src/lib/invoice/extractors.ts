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

export function normalizeText(value: string, preserveLongVowel = false): string {
  return value
    .replace(/ー/g, preserveLongVowel ? "ー" : "-")
    .normalize("NFKC")
    .replace(/\u3000/g, " ")
    .replace(/[Ａ-Ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[：:]/g, ":")
    .replace(/[－−]/g, "-")
    .replace(/[，、]/g, ",")
    .replace(/[．・]/g, ".")
    .replace(/\s+/g, " ")
    .replace(/([\u3040-\u30ff\u4e00-\u9fff])\s+(?=[\u3040-\u30ff\u4e00-\u9fff])/g, "$1")
    .trim();
}

/**
 * Receipt titles are short, often low-contrast thermal prints. OCR frequently
 * turns 領収書 / 領収証 into visually similar characters such as 頭收書 /
 * 領收書 / 頭收証. Normalize only these well-known title variants; doing this
 * globally would corrupt unrelated item names and issuer text.
 */
function normalizeReceiptTitleVariants(value: string): string {
  return value.replace(/[領頭]/g, "領").replace(/[収收]/g, "収").replace(/[書証]/g, "書");
}

/**
 * Many retail receipts have no readable title: convenience-store thermal
 * paper often loses 領収書 entirely while keeping a registration number,
 * purchase date, tax-object line, and register vocabulary. Require several
 * independent retail signals so an ordinary invoice is not reclassified.
 */
function hasRetailReceiptSignals(lines: OcrLineData[]): boolean {
  const text = normalizeText(lines.map((line) => line.text).join("\n"));
  // 登録番号はラベルの直後に 12〜15 桁が続く形を基本にする。感熱紙では
  // T が落ちたり、OCR が数字の途中に "/" を混ぜたりするため、ラベル付きの
  // 場合は区切り記号を許容する。ラベルなしの T 番号も引き続き受理する。
  const hasRegistration =
    /(?:登[録錄]番[号號])[:;]?\s*(?:T\s*)?\d(?:[\s/]?\d){11,14}/.test(text) ||
    /T\s*\d(?:[\s/]?\d){12,13}/.test(text);
  const hasPurchaseDate = /(?:\d{2,4}[年/.-]\d{1,2}|R\d{1,2}[./年]\d{1,2})/.test(text);
  const hasRegisterVocabulary =
    /お客[様样祿禄]?控|クレジット売上|クレジット|ブレジット|売上票|領収|領收|真收|收訂正|レジ袋|レ[ジシ]|お買上|ご購入|ご利用明細|ご利用ありがとう|お預り?|お釣|おつり|買上点数|合[计計]点数/.test(
      text
    );
  const hasPaymentVocabulary =
    /支払方法|クレジット|ブレジット|デビット|d払い|WAON|現金|電子マネー|お預り|お預かり|お釣|おつり/.test(text);
  const hasRetailTotal =
    /(?:合[計言営营叶计]|小[計计]|小营门|総合計|総計|現計|TOTAL|計)[額额十叶士]?\s*[¥￥]?\s*\d[\d,.]*/i.test(
      text
    );
  // Thermal receipts frequently lose the kanji in 課税対象: PaddleOCR returns
  // 对象/象 for 対象 and drops the % sign. Accept a rate or tax word within a
  // few characters of the object marker instead of requiring an exact phrase.
  const hasTaxObject =
    /(?:\d{1,2}\s*[%％め效放]|内税|外税|課税|课税|標準税率|軽[減减]税率)[^\n]{0,4}(?:対象|对象|象|対|对)|税対象額|内消[費费][税科理]|外税/.test(
      text
    );
  const hasInvoiceVocabulary =
    /請求書|請求明細|請求金額|ご請求|入金期限|支払期限|振込先|御中|様\s*$|適格請求書/m.test(text);

  const retailSpecificSignalCount = [
    hasRegisterVocabulary,
    hasRetailTotal,
    hasTaxObject,
  ].filter(Boolean).length;

  return (
    !hasInvoiceVocabulary &&
    hasPurchaseDate &&
    ((hasRegistration && retailSpecificSignalCount >= 2) ||
      (!hasRegistration &&
        hasRetailTotal &&
        hasTaxObject &&
        (hasRegisterVocabulary || hasPaymentVocabulary)))
  );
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
  // OCR が通貨記号を「€」などに誤読しても、直後の金額は採用する。
  let match = normalized.match(/[¥￥€]?\s*([\d,]+(?:[.,]\d+)?)/);
  if (!match) return null;
  let raw = match[1];
  // OCR misreads thousands separators:
  //   "294,.800" -> "294,800"
  //   "1.195"    -> "1195"
  raw = raw.replace(/,\s?\./, ".").replace(/,/g, "");
  if (/^\d+\.\d{1,2}$/.test(raw)) {
    // 小数として読める値は、消費税計算で使えるようそのまま小数を保つ。
    const [whole, fraction] = raw.split(".");
    if (fraction === "00") return whole;
  } else if (/^\d+\.\d{3}$/.test(raw)) {
    // 日本語の書証で小数第3位まで使う場面はないため、3桁区切りの誤読として扱う。
    raw = raw.replace(".", "");
  }
  return raw;
}

// 消費税/税額行から税額を抽出する。OCRが「%」を「め」等と誤読して
// 税率(10/8)を税額と誤認しないよう、行内の金額トークンの最大値を採用する。
function parseTaxAmount(value: string): string | null {
  const cleaned = cleanOcrDigits(normalizeText(value))
    .replace(/\(\s*\d{1,2}\s*[%め％]\d?\)?/g, " ")
    .replace(/\d{1,2}\s*[%め％]/g, " ")
    .replace(/([\d,])\s+(?=\d)/g, "$1");
  const labeledAmounts = Array.from(
    cleaned.matchAll(/(?:内消費税(?:等)?|消費税(?:等)?|税額|内税)\s*:?\s*(?:(?:8|10)\s+)?[¥￥]?\s*(\d[\d,.]*)/g)
  );
  if (labeledAmounts.length) {
    const labeled = labeledAmounts[labeledAmounts.length - 1]?.[1];
    if (labeled) return labeled.replace(/[.,](?=\d{3}(?:,|$))/g, "").replace(/,/g, "");
  }
  const tokens = (cleaned.match(/\d[\d,.]*/g) || [])
    .map((t) => parseInt(t.replace(/\./g, ",").replace(/,/g, ""), 10))
    .filter((n) => Number.isFinite(n) && n >= 100);
  if (!tokens.length) return null;
  return String(Math.max(...tokens));
}

export function parseDateText(value: string): string | null {
  const text = cleanOcrDigits(normalizeText(value));
  const eraMatch = text.match(/(令和|平成|昭和|R)\s*(\d{1,2})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})\s*日?/i);
  if (eraMatch) {
    let year = parseInt(eraMatch[2], 10);
    if (eraMatch[1] === "令和" || /^r$/i.test(eraMatch[1])) year += 2018;
    else if (eraMatch[1] === "平成") year += 1988;
    else if (eraMatch[1] === "昭和") year += 1925;
    return `${year}-${pad2(parseInt(eraMatch[3], 10))}-${pad2(parseInt(eraMatch[4], 10))}`;
  }
  const match = text.match(/(\d{2,4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})\s*日?/);
  if (!match) return null;
  let year = parseInt(match[1], 10);
  if (year < 100) year += 2000;
  return `${year}-${pad2(parseInt(match[2], 10))}-${pad2(parseInt(match[3], 10))}`;
}

function parseInvoiceNumber(value: string): string | null {
  const match = normalizeText(value).match(/([A-Za-z0-9][A-Za-z0-9_/-]{1,40})/);
  return match ? match[1] : null;
}

function parseRegistrationNumberText(value: string): string | null {
  const text = normalizeText(value);
  const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const labeled = compact.match(/T(\d{13})(?!\d)/);
  if (labeled) return `T${labeled[1]}`;
  if (/登録番号|適格請求書発行事業者登録番号/.test(text)) {
    const digits = compact.match(/(\d{13})(?!\d)/);
    if (digits) return `T${digits[1]}`;
  }
  const one = compact.match(/(?:^|[^0-9])1(\d{13})(?!\d)/);
  return one ? `T${one[1]}` : null;
}

function parsePaymentMethodText(value: string): string | null {
  const text = normalizeText(value, true);
  if (/クレジット(?:支払)?/.test(text)) return "クレジット";
  if (/\b(?:iD|ID)(?:支払)?/.test(text)) return "iD";
  if (/PayPay/i.test(text)) return "PayPay";
  if (/電子マネ[ー-]/.test(text)) return "電子マネー";
  if (/コ[ー-]ド決済/.test(text)) return "コード決済";
  if (/一括払い/.test(text)) return "一括払い";
  if (/口座振替/.test(text)) return "口座振替";
  if (/銀行振込|振込/.test(text)) return "振込";
  if (/現金/.test(text)) return "現金";
  if (/コンビニ/.test(text)) return "コンビニ";
  return null;
}

function isPointOrMembershipLine(text: string): boolean {
  return /ポイント|点数|会員|獲得|付与|利用可能|残高/.test(text);
}

function isTotalContextNoise(text: string): boolean {
  return /クレジット|電子マネ|コード決済|お預かり|お釣り|釣銭|支払|税率|対象|内消費税|うち消費税|合計点数/.test(text);
}

function parseTaxIncludedText(value: string): "税込" | "税抜" | null {
  const text = normalizeText(value);
  if (/外税|税抜|税拔|税达/.test(text)) return "税抜";
  if (/税込|内税|内机|内消費税|内消管税|うち消費税|うち税等/.test(text)) return "税込";
  return null;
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
  parse?: (value: string) => string | null,
  scanFromEnd = false,
  rejectLine?: (text: string) => boolean,
  allowNumericContinuation = false,
  requireWordBoundary = false
): LabelResult {
  const sortedLabels = [...labels].sort((a, b) => b.length - a.length);
  const indexes = Array.from({ length: lines.length }, (_, index) => index);
  if (scanFromEnd) indexes.reverse();
  for (const index of indexes) {
    const normalized = normalizeText(lines[index].text);
    const label = sortedLabels.find((candidate) => normalized.includes(candidate));
    if (!label) continue;
    // 「商品名」が「品名」ラベルに部分一致して列見出し行を拾うのを防ぐ。
    // ラベルの直前が文字・数字なら別語の一部とみなす。
    const labelIndex = normalized.indexOf(label);
    if (requireWordBoundary && labelIndex > 0 && /[\p{L}\p{N}]/u.test(normalized[labelIndex - 1])) continue;
    if (rejectLine?.(normalized)) continue;
    let raw = normalized
      .slice(normalized.indexOf(label) + label.length)
      .replace(/^[:：\s]+/, "")
      .trim();
    let sourceLine = lines[index];
    // 番号が「NTT-」+ 改行 +（支払期限行）+「2026040123456」のように
    // 途中に別項目を挟んで分断されることがある。英数字だけの断片が
    // 1〜2行先までにある場合のみ連結する。
    const hasDelimiterContinuation = /[-/]$/.test(raw);
    // 請求書番号が「INV-2026」+ 改行 +「0042」のように分かれる場合、
    // 英字を含む先頭断片の次に数字だけが続くときのみ連結する。
    const hasBareContinuation =
      allowNumericContinuation &&
      /^[A-Za-z][A-Za-z0-9_/-]*\d[A-Za-z0-9_/-]*$/.test(raw) &&
      raw.length >= 5;
    if (hasDelimiterContinuation || hasBareContinuation) {
      const page = lines[index].page || 1;
      let skipped = 0;
      for (let offset = 1; offset <= 3 && index + offset < lines.length; offset++) {
        const candidateLine = lines[index + offset];
        if ((candidateLine.page || 1) !== page) break;
        const candidate = normalizeText(candidateLine.text);
        if (!candidate) continue;
        const fragment = hasBareContinuation
          ? candidate.match(/^\d{2,12}$/)?.[0]
          : candidate.match(/^[A-Za-z0-9][A-Za-z0-9_/-]{2,40}$/)?.[0];
        if (fragment && /\d/.test(fragment)) {
          raw += hasBareContinuation && !/[-/]$/.test(raw) ? `-${fragment}` : fragment;
          sourceLine = candidateLine;
          break;
        }
        // 挟まった行は「支払期限: 2026年4月30日」のようなラベル付き項目に限る。
        if (!/[:：]/.test(candidate) || skipped >= 2) break;
        skipped++;
      }
    }
    const value = parse ? parse(raw) : normalizeText(raw) || null;
    if (value) return { value, raw, line: sourceLine };
    const next = lines[index + 1];
    if (next && (next.page || 1) === (lines[index].page || 1)) {
      const nextValue = parse ? parse(next.text) : normalizeText(next.text) || null;
      if (nextValue) return { value: nextValue, raw: next.text, line: next };
    }
  }
  return { value: "", raw: "" };
}

function findLine(lines: OcrLineData[], test: (text: string) => boolean): OcrLineData | undefined {
  return lines.find((line) => test(normalizeText(line.text)));
}

const KANA_VOICING_GROUPS = [
  ["カ", "ガ"],
  ["キ", "ギ"],
  ["ク", "グ"],
  ["ケ", "ゲ"],
  ["コ", "ゴ"],
  ["サ", "ザ"],
  ["シ", "ジ"],
  ["ス", "ズ"],
  ["セ", "ゼ"],
  ["ソ", "ゾ"],
  ["タ", "ダ"],
  ["チ", "ヂ"],
  ["ツ", "ヅ"],
  ["テ", "デ"],
  ["ト", "ド"],
  ["ハ", "バ", "パ"],
  ["ヒ", "ビ", "ピ"],
  ["フ", "ブ", "プ"],
  ["ヘ", "ベ", "ペ"],
  ["ホ", "ボ", "ポ"],
];
const KANA_BASE = new Map<string, string>();
for (const group of KANA_VOICING_GROUPS) {
  for (const kana of group) KANA_BASE.set(kana, group[0]);
}

function correctOcrIssuerKana(value: string): string {
  return value.replace(
    /([\u30a1-\u30ff])([\u30a1-\u30ff])([ー-])/g,
    (match, first: string, second: string, separator: string) => {
      const base = KANA_BASE.get(first);
      return base && KANA_BASE.get(second) === base && first !== second
        ? `${first}${separator}`
        : match;
    }
  );
}

function extractIssuer(lines: OcrLineData[]): LabelResult {
  const clean = (text: string): string =>
    correctOcrIssuerKana(normalizeText(text, true))
      .replace(/^(発行|発行者|請求元|発行元|御中|殿|様)\s*[:：]?\s*/i, "")
      .replace(/\s*(様|御中|殿|行)$/, "");
  const isRecipient = (text: string): boolean =>
    /御中|ご請求先|請求先|請求書宛先|Bill\s*To|宛先|届け先/i.test(text);
  const looksLikeName = (text: string): boolean =>
    /株式会社|合同会社|有限会社|合名会社|個人事業主|事務所|法人|Inc\.?|Corp\.?|Ltd\.?/i.test(text);

  for (let index = 0; index < lines.length; index++) {
    const text = normalizeText(lines[index].text);
    if (!/(?:請求元|発行元|発行者|差出人|From)/i.test(text)) continue;
    const inline = text
      .replace(/請求元|発行元|発行者|差出人|From/gi, " ")
      .replace(/^[\s/／:：-]+|[\s/／:：-]+$/g, "");
    if (inline && looksLikeName(inline) && !isRecipient(inline)) {
      return { value: clean(inline), raw: lines[index].text, line: lines[index] };
    }
    for (let offset = 1; offset <= 3 && index + offset < lines.length; offset++) {
      const candidateLine = lines[index + offset];
      if ((candidateLine.page || 1) !== (lines[index].page || 1)) break;
      const candidate = normalizeText(candidateLine.text);
      if (!candidate || isRecipient(candidate)) continue;
      if (/^(?:Bill\s*To|ご請求先|請求先|発行日|支払期限|登録番号)/i.test(candidate)) break;
      if (looksLikeName(candidate)) {
        return { value: clean(candidate), raw: candidateLine.text, line: candidateLine };
      }
    }
  }

  const named = lines.find((line) => {
    const text = normalizeText(line.text);
    return looksLikeName(text) && !isRecipient(text);
  });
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
  const line = findLine(
    lines,
    (text) => parseRegistrationNumberText(text) !== null || /登録番号/.test(text)
  );
  if (!line) return { value: "", raw: "" };
  const value = parseRegistrationNumberText(line.text) || "";
  return { value, raw: line.text, line };
}

function extractPaymentMethod(lines: OcrLineData[]): LabelResult {
  const line = findLine(
    lines,
    (text) => parsePaymentMethodText(text) !== null
  );
  if (!line) return { value: "", raw: "" };
  const normalized = normalizeText(line.text, true);
  const after = normalized.split(":").pop()?.trim() || normalized;
  const method = parsePaymentMethodText(after) || "";
  return { value: method, raw: normalized, line };
}

function extractTaxAmountTotal(lines: OcrLineData[], maxExclusive = 0): LabelResult {
  const amounts = new Map<string, { value: string; line: OcrLineData }>();
  for (let index = 0; index < lines.length; index++) {
    const normalized = normalizeText(lines[index].text);
    const rateMatch =
      normalized.match(/(\d{1,2})\s*[%％め效放]/) ||
      normalized.match(/税率[^\d]*(\d{1,2})/);
    if (!rateMatch || !["8", "10"].includes(rateMatch[1])) continue;
    if (!/(消費税|税額|内税)/.test(normalized) || /小計|税抜|対象|課税/.test(normalized)) continue;

    const rate = `${rateMatch[1]}%`;
    const matchEnd = (rateMatch.index || 0) + rateMatch[0].length;
    let amount = parseAmountText(normalized.slice(matchEnd));
    let sourceLine = lines[index];
    if (!amount) {
      const next = lines[index + 1];
      if (next && (next.page || 1) === (lines[index].page || 1)) {
        const candidate = normalizeText(next.text);
        if (/^[¥￥]?\s*\d[\d,.]*\s*円?$/.test(candidate)) {
          amount = parseAmountText(candidate);
          sourceLine = next;
        }
      }
    }
    if (amount) amounts.set(rate, { value: amount, line: sourceLine });
  }
  if (amounts.size < 1) return { value: "", raw: "" };
  const kept = Array.from(amounts.values()).filter(
    (entry) => !maxExclusive || (Number(entry.value) || 0) < maxExclusive
  );
  if (kept.length < 1) return { value: "", raw: "" };
  const total = kept.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);
  if (!Number.isFinite(total) || total <= 0) return { value: "", raw: "" };
  if (maxExclusive && total >= maxExclusive) return { value: "", raw: "" };
  const last = kept.at(-1) as { value: string; line: OcrLineData };
  return { value: String(total), raw: last.line.text, line: last.line };
}

// 「内消費税等」のように税額ラベルと金額が改行で分かれる表記を拾う。
// ラベルより後ろに「対象」「小計」「税抜」がある場合は課税ベースなので採用しない。
function extractIncludedTax(lines: OcrLineData[], maxExclusive = 0): LabelResult {
  const labelRe = /(?:内消費税(?:等)?|うち消費税|内税|消費税(?:等)?|税額|外税計|税合計)/;
  const underBound = (amount: string): boolean =>
    !maxExclusive || (Number(amount) > 0 && Number(amount) < maxExclusive);
  for (let index = 0; index < lines.length; index++) {
    const normalized = normalizeText(lines[index].text);
    const found = normalized.match(labelRe);
    if (!found || found.index === undefined) continue;
    const after = normalized.slice(found.index + found[0].length);
    if (/対象|課税|小計|税抜/.test(after)) continue;
    const inline = parseTaxAmount(after);
    if (inline && underBound(inline)) return { value: inline, raw: normalized, line: lines[index] };
    // 金額が左右カラムに分かれ、税額が数行下に落ちることがある。
    const page = lines[index].page || 1;
    for (let offset = 1; offset <= 5 && index + offset < lines.length; offset++) {
      const candidateLine = lines[index + offset];
      if ((candidateLine.page || 1) !== page) break;
      const candidate = normalizeText(candidateLine.text);
      const match = candidate.match(/^[¥￥]?\s*(\d[\d,.]*)\s*円?\s*[)）]?$/);
      if (!match) continue;
      const amount = parseAmountText(match[1]);
      if (amount && underBound(amount)) return { value: amount, raw: candidate, line: candidateLine };
    }
  }
  return { value: "", raw: "" };
}

function extractIssueDate(lines: OcrLineData[]): LabelResult {
  const labeled = readByLabel(
    lines,
    [
      "発行年月日",
      "ご利用年月日",
      "取引年月日",
      "利用日付",
      "発行日",
      "利用日",
      "ご利用日",
      "買上日",
      "購入日",
      "取引日",
      "日付",
      "日時",
      "日",
    ],
    parseDateText
  );
  if (labeled.value) return labeled;

  const candidates = lines
    .map((line, index) => {
      const text = normalizeText(line.text);
      const value = parseDateText(text);
      if (!value) return null;
      const previousLine = index > 0 ? lines[index - 1] : undefined;
      const previous = previousLine && (previousLine.page || 1) === (line.page || 1)
        ? normalizeText(previousLine.text)
        : "";
      if (/有効期限|賞味期限|消費期限|ポイント.*期限|期限/.test(text) ||
          /有効期限|賞味期限|消費期限|ポイント.*期限|期限/.test(previous)) {
        return null;
      }
      const labelScore = /発行|利用|買上|購入|取引|日付|日時/.test(text) ? 100 : 0;
      const startScore = /^(?:\d{2,4}|R\d|令和|平成|昭和)/i.test(text) ? 70 : 40;
      return { value, line, index, score: labelScore + startScore };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const best = candidates[0];
  return best ? { value: best.value, raw: best.line.text, line: best.line } : { value: "", raw: "" };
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
    if ((lines[cursor].page || 1) !== (lines[index].page || 1)) break;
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
  const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
  const width = line.pageWidth && line.pageWidth > 0 ? line.pageWidth : pageWidth;
  const height = line.pageHeight && line.pageHeight > 0 ? line.pageHeight : pageHeight;
  const x = Math.min(0.999, clamp01(line.bbox.x0 / Math.max(1, width)));
  const y = Math.min(0.999, clamp01(line.bbox.y0 / Math.max(1, height)));
  const x1 = clamp01(line.bbox.x1 / Math.max(1, width));
  const y1 = clamp01(line.bbox.y1 / Math.max(1, height));
  const round = (value: number): number => Math.round(value * 10000) / 10000;
  return {
    x: round(x),
    y: round(y),
    w: round(Math.max(0.001, Math.min(1 - x, x1 - x))),
    h: round(Math.max(0.001, Math.min(1 - y, y1 - y))),
    page: Math.max(1, Math.floor(line.page || 1)),
  };
}

function nearestLine(
  lines: OcrLineData[],
  position: FieldPosition,
  pageWidth: number,
  pageHeight: number
): OcrLineData | undefined {
  const page = Math.max(1, Math.floor(position.page || 1));
  const pageLine = lines.find((line) => Math.max(1, Math.floor(line.page || 1)) === page);
  const targetWidth = pageLine?.pageWidth && pageLine.pageWidth > 0 ? pageLine.pageWidth : pageWidth;
  const targetHeight = pageLine?.pageHeight && pageLine.pageHeight > 0 ? pageLine.pageHeight : pageHeight;
  const cx = (position.x + position.w / 2) * targetWidth;
  const cy = (position.y + position.h / 2) * targetHeight;
  let best: OcrLineData | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    if (Math.max(1, Math.floor(line.page || 1)) !== page) continue;
    const linePageWidth = line.pageWidth && line.pageWidth > 0 ? line.pageWidth : pageWidth;
    const linePageHeight = line.pageHeight && line.pageHeight > 0 ? line.pageHeight : pageHeight;
    const lx = (line.bbox.x0 + line.bbox.x1) / 2;
    const ly = (line.bbox.y0 + line.bbox.y1) / 2;
    const distance = Math.hypot(
      (lx - cx) / Math.max(1, linePageWidth),
      (ly - cy) / Math.max(1, linePageHeight)
    );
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
      return parseRegistrationNumberText(text);
    case "paymentMethod":
      return parsePaymentMethodText(text);
    case "docType":
      return text.includes("領収書") ? "receipt" : text.includes("請求書") ? "invoice" : "unknown";
    case "taxIncluded":
      return parseTaxIncludedText(text);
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

interface ReceiptBodyRow {
  cy: number;
  h: number;
  lines: OcrLineData[];
}

// 感熱紙のレシートは品名ラベルを持たないことが多く、OCR でも店名・住所・
// 登録番号・日付などのヘッダー行が本文に混ざる。ヘッダーと合計欄の間に
// 現れる「左側の品名 + 右側の金額」という版面特徴から最初の商品名を推定する。
const RECEIPT_BODY_TITLE_RE =
  /(領収書|領収証|領収|レシート|売上票|お客[様樣]?控|お客さま控|お買上明細|ご利用明細|買上票)/;
const RECEIPT_BODY_HEADER_RE =
  /(登録番号|登录番号|事業者登録|電話|电话|話[:：]|话[:：]|TEL|FAX|EL[:：]?\s*\d|レジ\s*No?\.?\s*\d|レシ\s*No?\.?\s*\d|責任者|担当者|店[:：]|店舗[:：]|店$|No\.?\s*\d)/i;
const RECEIPT_BODY_ADDRESS_RE =
  /(〒|丁目|番地|都道府県|東京都|大阪府|京都府|株式会社|有限会社|合同会社|http|\.jp|\.com|[\w.+-]+@[\w.-]+|\d{1,4}-\d{1,4}-\d{3,4})/i;
const RECEIPT_BODY_DATE_RE = /^\d{2,4}[/.\-年]\d{1,2}[/.\-月]\d{1,2}/;
const RECEIPT_BODY_TOTALS_RE =
  /(小計|合計|合言|合叶|合計士|総合計|総計|現計|消費税|税込|税対象|対象額|对象|内税|外税|お預り|お預かり|預り|お釣|おつり|釣り|クレジット|支払|ポイント|買上点数|合計点数|内訳)/;
// 明細表の列見出し行（「商品名 単価 数量 金額」など）。商品名ではない。
const RECEIPT_BODY_COLUMN_RE =
  /^(?:商品名|商品|品名|品目|名称|摘要|明細|内容|数量|点数|単価|单価|金額|税込|税率|単位|値引|割引)$/;
// 品名の下に続く規格・容量・型番だけの行。商品名として採用しない。
const RECEIPT_BODY_SPEC_RE = /^(?:本体|内容量|容量|規格|型番|品番|商品コード|JAN|入数)/;
const RECEIPT_BODY_MEASURE_RE = /^\d+(?:\.\d+)?\s*(?:ml|mL|g|kg|L|個|枚|本|袋|箱|パック|枚入|個入|セット)$/;
const RECEIPT_BODY_BARCODE_RE = /\d{8,}/;
// 部門・分類の見出し行（"8.アクセサリ" など）。商品名ではない。
const RECEIPT_BODY_SECTION_RE = /^\d{1,3}\s*[.．、)）]\s*\S/;

function isReceiptColumnHeader(text: string): boolean {
  const tokens = normalizeText(text, true).split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => RECEIPT_BODY_COLUMN_RE.test(token));
}

// ヘッダー帯（店名・住所・電話・登録番号・日付・タイトル・列見出し）に
// 属する行かどうか。行ごとに判定するのは、日付行に OCR のゴミ文字が
// 混ざって「26年01月05日」で始まらない場合を取り逃さないため。
// バーコードは本文の商品ごとにも印字されるため、ここには含めない。
function isReceiptHeaderText(text: string): boolean {
  const n = normalizeText(text, true);
  if (!n) return false;
  return (
    RECEIPT_BODY_HEADER_RE.test(n) ||
    RECEIPT_BODY_TITLE_RE.test(n) ||
    RECEIPT_BODY_DATE_RE.test(n) ||
    RECEIPT_BODY_ADDRESS_RE.test(n) ||
    isReceiptColumnHeader(n)
  );
}

// 品名セルから除外すべき行。ヘッダー帯に加え、本文中に混ざるバーコードや
// 会員番号も品名ではない。
function isReceiptMarkerText(text: string): boolean {
  return isReceiptHeaderText(text) || RECEIPT_BODY_BARCODE_RE.test(normalizeText(text, true));
}

function groupReceiptBodyRows(lines: OcrLineData[]): ReceiptBodyRow[] {
  const sorted = [...lines].sort((a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2);
  const rows: ReceiptBodyRow[] = [];
  for (const line of sorted) {
    const cy = (line.bbox.y0 + line.bbox.y1) / 2;
    const h = Math.max(1, line.bbox.y1 - line.bbox.y0);
    const last = rows[rows.length - 1];
    if (last && Math.abs(cy - last.cy) <= Math.max(0.6 * Math.max(h, last.h), 10)) {
      last.lines.push(line);
      last.cy = (last.cy * (last.lines.length - 1) + cy) / last.lines.length;
      last.h = Math.max(last.h, h);
    } else {
      rows.push({ cy, h, lines: [line] });
    }
  }
  return rows;
}

// 右側の金額セル。文字が少なく数字を含む行だけを金額とみなす。
function receiptAmountCell(line: OcrLineData, pageWidth: number): boolean {
  if (line.bbox.x0 <= pageWidth * 0.5) return false;
  const text = normalizeText(line.text);
  if ((text.match(/[\p{L}]/gu) || []).length >= 4) return false;
  if (/\d\s*-\s*\d/.test(text)) return false; // 電話番号・登録番号
  if (/^\d{10,}$/.test(text.replace(/[,\s]/g, ""))) return false; // バーコード・会員番号
  return /^[¥￥,\s]*[\d,]/.test(text);
}

function receiptRowHasPrice(row: ReceiptBodyRow, pageWidth: number): boolean {
  return row.lines.some((line) => {
    const text = normalizeText(line.text);
    if (/[¥￥]\s*\d/.test(text)) return true; // 行内価格（"大盛¥1,180内" など）
    if (/\d+\s*円/.test(text)) return true; // "有料レジ袋3円"
    return receiptAmountCell(line, pageWidth);
  });
}

// バーコードだけで構成された行かどうか。感熱紙には「バーコード行 + 品名行」で
// 1 商品を組み、金額をバーコード行に埋め込む紙面がある。
function isReceiptBarcodeOnlyRow(row: ReceiptBodyRow, pageWidth: number): boolean {
  const barcodeLine = row.lines.find((line) => RECEIPT_BODY_BARCODE_RE.test(normalizeText(line.text, true)));
  if (!barcodeLine) return false;
  // 「No.00032391」のような伝票番号・登録番号はヘッダー項目であり、
  // 商品のバーコード行ではない。
  if (isReceiptHeaderText(barcodeLine.text)) return false;
  return !receiptRowNameText(row, pageWidth);
}

function isReceiptBodyNoise(text: string): boolean {
  const n = normalizeText(text, true);
  if (n.length < 2) return true;
  if (/^(?:shift|control|option|command|capslock|fn)$/i.test(n)) return true;
  if (/^[\d,.:円￥¥\-*/]+$/.test(n)) return true;
  if (RECEIPT_BODY_BARCODE_RE.test(n)) return true;
  if (RECEIPT_BODY_DATE_RE.test(n)) return true;
  if (RECEIPT_BODY_HEADER_RE.test(n)) return true;
  if (RECEIPT_BODY_ADDRESS_RE.test(n)) return true;
  if (RECEIPT_BODY_TITLE_RE.test(n)) return true;
  if (RECEIPT_BODY_SECTION_RE.test(n)) return true;
  if (isReceiptColumnHeader(n)) return true;
  if (!/[ぁ-んァ-ヶ一-龠a-zA-Z]/.test(n)) return true;
  if ((n.match(/[\p{L}]/gu) || []).length < 3) return true;
  return false;
}

function isReceiptSpecLine(text: string): boolean {
  const n = normalizeText(text, true);
  if (!n) return true;
  return RECEIPT_BODY_SPEC_RE.test(n) || RECEIPT_BODY_MEASURE_RE.test(n);
}

function receiptRowNameText(row: ReceiptBodyRow, pageWidth: number): string {
  const split = pageWidth * 0.55;
  return row.lines
    .filter((line) => line.bbox.x1 <= split || line.bbox.x0 < split * 0.6)
    .filter((line) => !isReceiptMarkerText(line.text))
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)
    .map((line) =>
      normalizeText(line.text, true)
        // 行内価格の記号が商品名に連結した OCR 結果（"フラ¥2,849"）から
        // 価格だけを除く。円表記は「有料レジ袋 3円」のように品名の一部に
        // なるため、ここでは通貨記号付きの金額だけを対象にする。
        .replace(/[¥￥]\s*\d[\d,]*\s*円?/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((text) => text && !/^[\d,.:]+$/.test(text))
    // 右カラムからはみ出した 1 文字だけの規格・記号（"公" など）は品名に混ぜない。
    .filter((text) => (text.match(/[\p{L}\p{N}]/gu) || []).length >= 2)
    .join(" ")
    .trim();
}

function receiptRowHasRightCell(row: ReceiptBodyRow, pageWidth: number): boolean {
  const split = pageWidth * 0.55;
  return row.lines.some((line) => {
    const text = normalizeText(line.text, true);
    return line.bbox.x0 >= split * 0.6 && !!text && !isReceiptMarkerText(text);
  });
}

function receiptRowHasLeftItemCell(row: ReceiptBodyRow, pageWidth: number): boolean {
  return row.lines.some((line) => {
    const text = normalizeText(line.text, true);
    return (
      line.bbox.x0 >= pageWidth * 0.15 &&
      line.bbox.x1 <= pageWidth * 0.75 &&
      !!text &&
      !isReceiptMarkerText(text)
    );
  });
}

// 行内価格の左に残る規格（"大盛" など）。商品名の補足としてだけ使う。
function receiptRowRightSpecText(row: ReceiptBodyRow, pageWidth: number): string {
  const split = pageWidth * 0.55;
  return row.lines
    .filter((line) => line.bbox.x1 > split && line.bbox.x0 >= split * 0.6)
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)
    .map((line) =>
      normalizeText(line.text, true)
        .replace(/[¥￥]?\s*\d[\d,]*\s*円?/g, " ")
        .replace(/[内外込]\s*$/, " ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((text) => text && text.length <= 8 && (text.match(/[\p{L}]/gu) || []).length >= 2)
    .filter((text) => !isReceiptBodyNoise(text) && !isReceiptSpecLine(text))
    .join(" ")
    .trim();
}

function joinReceiptName(name: string, extra: string): string {
  const trimmed = extra.trim();
  if (!trimmed || name.includes(trimmed)) return name;
  return `${name} ${trimmed}`.trim();
}

function extractReceiptBodyItemName(
  lines: OcrLineData[],
  pageWidth: number
): { value: string; line: OcrLineData } | null {
  if (!lines.length || !(pageWidth > 0)) return null;
  const rows = groupReceiptBodyRows(lines);
  if (!rows.length) return null;

  // 合計欄の開始位置。合計ラベルと同一視覚行に金額がある行だけを採用する。
  let totalsY = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const text = normalizeText(row.lines.map((line) => line.text).join(" "));
    if (RECEIPT_BODY_TITLE_RE.test(text)) continue;
    if (!RECEIPT_BODY_TOTALS_RE.test(text)) continue;
    if (!receiptRowHasPrice(row, pageWidth)) continue;
    totalsY = row.cy;
    break;
  }

  const body = rows.filter((row) => row.cy < totalsY);
  if (!body.length) return null;

  // ヘッダー帯の終端。店名・住所・電話・登録番号・日付・タイトル・列見出しの
  // うち最も下に現れた行までをヘッダーとみなす。本文の商品ごとに印字される
  // バーコードを終端に使わないよう、バーコードは対象外にしている。
  // マーカーが一件も無い場合は最初の金額行を本文開始の目安にする。
  let bodyY = Number.NEGATIVE_INFINITY;
  for (const row of body) {
    if (row.lines.some((line) => isReceiptHeaderText(line.text))) {
      bodyY = Math.max(bodyY, row.cy);
    }
  }
  // 感熱紙では伝票番号などのヘッダーが最初の商品行より下に回り込むことが
  // ある。既にヘッダーが現れた後の「左側の品名 + 右側の金額」行が、全体の
  // ヘッダー終端より上にある場合だけ、その直前までをヘッダー帯として扱う。
  const earlyItem = body.find((row) => {
    const name = receiptRowNameText(row, pageWidth);
    const hasHeaderBefore = body.some(
      (candidate) => candidate.cy < row.cy && candidate.lines.some((line) => isReceiptHeaderText(line.text))
    );
    return (
      hasHeaderBefore &&
      !!name &&
      !isReceiptBodyNoise(name) &&
      !isReceiptSpecLine(name) &&
      receiptRowHasLeftItemCell(row, pageWidth) &&
      receiptRowHasPrice(row, pageWidth)
    );
  });
  if (earlyItem && earlyItem.cy < bodyY) {
    const earlyHeaderY = body
      .filter(
        (row) => row.cy < earlyItem.cy && row.lines.some((line) => isReceiptHeaderText(line.text))
      )
      .reduce((max, row) => Math.max(max, row.cy), Number.NEGATIVE_INFINITY);
    if (Number.isFinite(earlyHeaderY)) bodyY = earlyHeaderY;
  }
  if (!Number.isFinite(bodyY)) {
    const firstPriceRow = body.find((row) => receiptRowHasPrice(row, pageWidth));
    bodyY = firstPriceRow ? firstPriceRow.cy : Number.NEGATIVE_INFINITY;
  }

  const isNameLike = (text: string): boolean =>
    !!text && !isReceiptBodyNoise(text) && !isReceiptSpecLine(text);

  for (let i = 0; i < body.length; i++) {
    const row = body[i];
    if (row.cy < bodyY) continue;
    const name = receiptRowNameText(row, pageWidth);
    if (!isNameLike(name)) continue;
    // 「バーコード行 + 品名行」の紙面では、金額がバーコード行に埋め込まれて
    // 本文に独立した金額行が現れない。直前がバーコードだけの行なら、この
    // 品名行を最初の商品として採用する。
    const previous = body[i - 1];
    if (previous && isReceiptBarcodeOnlyRow(previous, pageWidth)) {
      return {
        value: joinReceiptName(name, receiptRowRightSpecText(row, pageWidth)),
        line: row.lines[0],
      };
    }
    if (receiptRowHasPrice(row, pageWidth)) {
      return {
        value: joinReceiptName(name, receiptRowRightSpecText(row, pageWidth)),
        line: row.lines[0],
      };
    }
    // 品名の直後（規格・容量行を挟んでもよい）に金額があれば、この行が商品名。
    for (let j = i + 1; j < body.length && j <= i + 3; j++) {
      const gap = body[j].cy - row.cy;
      if (gap > 2 * Math.max(row.h, body[j].h)) break;
      const nextIsName = isNameLike(receiptRowNameText(body[j], pageWidth));
      if (receiptRowHasPrice(body[j], pageWidth)) {
        if (!nextIsName) return { value: name, line: row.lines[0] };
        // 現行が独立した右セルを持つ商品行なら、金額が OCR で読めなくても
        // 次の商品行に先を越させない。
        if (receiptRowHasRightCell(row, pageWidth)) return { value: name, line: row.lines[0] };
        break;
      }
      if (nextIsName) break;
    }
  }
  return null;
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
  if (fields.docType === "unknown") {
    const hasReceiptTitle = lines.some((line) =>
      /^(?:納品書[（(]?\s*)?(?:領収書|領収証)|^(?:レシート|レシ-ト|お買上票)/.test(
        normalizeReceiptTitleVariants(normalizeText(line.text))
      )
    );
    const hasInvoiceTitle = lines.some((line) =>
      /^(?:INVOICE\s*[/／]?\s*)?(?:ご利用料金)?請求書|^請求明細/.test(normalizeText(line.text))
    );
    const looksLikeReceipt = lines.some((line) =>
      /領収書|領収証|レシ[-ー]?ト|お買上票|ご利用明細/.test(
        normalizeReceiptTitleVariants(normalizeText(line.text))
      )
    );
    const looksLikeInvoice = lines.some((line) =>
      /^(?:INVOICE\s*[/／]?\s*)?(?:ご利用料金)?請求書|^請求明細/.test(normalizeText(line.text))
    );
    const hasRetailSignals = hasRetailReceiptSignals(lines);
    fields.docType =
      hasReceiptTitle && !hasInvoiceTitle
        ? "receipt"
        : hasInvoiceTitle
          ? "invoice"
          : looksLikeReceipt && !looksLikeInvoice
            ? "receipt"
            : looksLikeInvoice
              ? "invoice"
              : hasRetailSignals
                ? "receipt"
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

  const invoiceNumber = readByLabel(
    lines,
    ["請求書番号", "請求書No", "請求番号", "No."],
    parseInvoiceNumber,
    false,
    undefined,
    true
  );
  if (!fields.invoiceNumber && invoiceNumber.value) {
    fields.invoiceNumber = invoiceNumber.value;
    confidence.invoiceNumber = 88;
    sourcePositions.invoiceNumber = sourcePosition(invoiceNumber.line, pageWidth, pageHeight);
  }

  const receiptNumber = readByLabel(
    lines,
    ["領収書番号", "レシートNo"],
    parseInvoiceNumber,
    false,
    undefined,
    true
  );
  if (!fields.receiptNumber && receiptNumber.value) {
    fields.receiptNumber = receiptNumber.value;
    confidence.receiptNumber = 88;
    sourcePositions.receiptNumber = sourcePosition(receiptNumber.line, pageWidth, pageHeight);
  }

  const issueDate = extractIssueDate(lines);
  if (!fields.issueDate && issueDate.value) {
    fields.issueDate = issueDate.value;
    confidence.issueDate = issueDate.line ? 92 : 75;
    sourcePositions.issueDate = sourcePosition(issueDate.line, pageWidth, pageHeight);
  } else if (fields.issueDate && issueDate.value === fields.issueDate && issueDate.line) {
    confidence.issueDate = Math.max(confidence.issueDate, 70);
    sourcePositions.issueDate = sourcePosition(issueDate.line, pageWidth, pageHeight);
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

  const totalLabels = ["税込合計", "合計（税込）", "お支払合計", "総計", "合言十", "合叶", "合計", "現計"]
    .sort((a, b) => b.length - a.length);
  let total: LabelResult = { value: "", raw: "" };
  for (let i = lines.length - 1; i >= 0; i--) {
    const text = normalizeText(lines[i].text);
    if (isPointOrMembershipLine(text)) continue;
    const label = totalLabels.find((candidate) => text.includes(candidate));
    if (!label) continue;
    const afterLabel = text.slice(text.indexOf(label) + label.length).replace(/^[:：\s]+/, "").trim();
    const candidates: Array<{ text: string; line: OcrLineData }> = [];
    if (afterLabel) candidates.push({ text: afterLabel, line: lines[i] });
    const next = lines[i + 1];
    if (next && (next.page || 1) === (lines[i].page || 1)) candidates.push({ text: normalizeText(next.text), line: next });
    const picked = candidates.find((candidate) => !isTotalContextNoise(candidate.text) && parseAmountText(candidate.text));
    if (!picked) continue;
    const value = parseAmountText(picked.text);
    if (!value) continue;
    total = { value, raw: picked.text, line: picked.line };
    break;
  }
  if (!fields.total && total.value) {
    fields.total = total.value;
    confidence.total = 85;
    sourcePositions.total = sourcePosition(total.line, pageWidth, pageHeight);
  }
  if (!fields.total && fields.docType === "receipt") {
    for (let i = lines.length - 1; i >= 0; i--) {
      const text = normalizeText(lines[i].text);
      if (!/^[金計]$/.test(text)) continue;
      const next = lines[i + 1];
      if (!next || (next.page || 1) !== (lines[i].page || 1)) continue;
      const value = parseAmountText(next.text);
      if (value) {
        fields.total = value;
        confidence.total = 65;
        sourcePositions.total = sourcePosition(next, pageWidth, pageHeight);
        break;
      }
    }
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
      if (isPointOrMembershipLine(text)) continue;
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
  // 税額は合計金額を上限として検証する（合計より大きい税額は誤読）。
  const totalNumber = Number(parseAmountText(fields.total) || "0");
  const upsideBound = Number.isFinite(totalNumber) && totalNumber > 0 ? totalNumber : 0;
  const taxTotal = extractTaxAmountTotal(lines, upsideBound);
  const includedTax = taxTotal.value ? { value: "", raw: "" } : extractIncludedTax(lines, upsideBound);
  const tax = taxTotal.value
    ? taxTotal
    : includedTax.value
      ? includedTax
      : readByLabel(lines, ["消費税", "税額"], parseTaxAmount);
  if (!fields.tax && tax.value) {
    fields.tax = tax.value;
    confidence.tax = 85;
    sourcePositions.tax = sourcePosition(tax.line, pageWidth, pageHeight);
  }
  // 税額フォールバック: 「内消費税等」等の表記ゆれにも対応。
  if (!fields.tax) {
    for (const line of lines) {
      if (/消費税|税額|内税|税等/.test(normalizeText(line.text))) {
        const v = parseTaxAmount(line.text);
        if (v && (!upsideBound || Number(v) < upsideBound)) {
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

  if (!fields.amount && fields.docType === "receipt" && fields.total) {
    fields.amount = fields.total;
    confidence.amount = Math.max(confidence.amount, confidence.total);
    sourcePositions.amount = sourcePositions.total;
  } else {
    const amount = readByLabel(lines, ["金額", "合計"], parseAmountText);
    if (!fields.amount && amount.value) {
      fields.amount = amount.value;
      confidence.amount = 85;
      sourcePositions.amount = sourcePosition(amount.line, pageWidth, pageHeight);
    }
  }

  let taxIncludedLine = findLine(lines, (text) => parseTaxIncludedText(text) !== null);
  let taxIncludedValue = taxIncludedLine ? parseTaxIncludedText(taxIncludedLine.text) : null;
  if (!taxIncludedLine) {
    taxIncludedLine = findLine(
      lines,
      (text) => /(?:\d{1,2})\s*[%％め效放]?\s*(?:税)?\s*(?:対象|对象|課税|课税)/.test(text) && !/外税/.test(text)
    );
    if (taxIncludedLine) taxIncludedValue = "税込";
  }
  if (!fields.taxIncluded && taxIncludedValue) {
    fields.taxIncluded = taxIncludedValue;
  }
  if (taxIncludedLine && taxIncludedValue) {
    confidence.taxIncluded = 75;
    sourcePositions.taxIncluded = sourcePosition(taxIncludedLine, pageWidth, pageHeight);
  }

  // 感熱紙レシートの列見出し「商品名」は「品名」を部分一致で含むため、
  // 語境界を要求してラベル本体と取り違えないようにする。
  const itemName = readByLabel(
    lines,
    ["但し書き", "項目", "品名"],
    (value) => normalizeText(value) || null,
    false,
    undefined,
    false,
    true
  );
  if (!fields.itemName && itemName.value) {
    fields.itemName = itemName.value;
    confidence.itemName = 80;
    sourcePositions.itemName = sourcePosition(itemName.line, pageWidth, pageHeight);
  }

  // 品名ラベルがない感熱紙レシートは、本文の「左側の品名 + 右側の金額」から
  // 最初の商品名を推定する。請求書・見積書には適用しない。
  if (!fields.itemName && fields.docType === "receipt") {
    const bodyItem = extractReceiptBodyItemName(lines, pageWidth);
    if (bodyItem) {
      fields.itemName = bodyItem.value;
      confidence.itemName = 60;
      sourcePositions.itemName = sourcePosition(bodyItem.line, pageWidth, pageHeight);
    }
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

  // 2) 複数税率の小計を1つしか拾えなかったケースを total - tax で補正する。
  //    税額が課税ベースに対して妥当な比率のときだけ適用する。
  if (total > 0 && tax > 0 && subtotal > 0 && subtotal + tax !== total) {
    const implied = total - tax;
    const ratio = implied > 0 ? tax / implied : 0;
    if (implied > subtotal && ratio >= 0.04 && ratio <= 0.15) {
      setAmount("subtotal", implied);
    }
  }

  // 3) Infer subtotal from detail rows when the sum is fully consistent.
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

  // 4) Derive the missing part when total and one part are present, and the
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
  const direct = new Map<string, string>();
  const subtotal = new Map<string, string>();
  const tax = new Map<string, string>();
  const rateOrder: string[] = [];
  const amountToken = (text: string): string | null => {
    const match = normalizeText(text).match(/[¥￥]?\s*(\d[\d,.]*)/);
    return match ? match[1] : null;
  };

  for (let index = 0; index < lines.length; index++) {
    const normalized = normalizeText(lines[index].text);
    const rateMatch =
      normalized.match(/(\d{1,2})\s*[%％め效放]/) ||
      normalized.match(/税率[^\d]*(\d{1,2})/);
    if (!rateMatch) continue;
    const rateValue = rateMatch[1];
    if (rateValue !== "8" && rateValue !== "10") continue;
    const rate = rateValue + "%";
    if (!rateOrder.includes(rate)) rateOrder.push(rate);

    const matchIndex = rateMatch.index || 0;
    const matchEnd = matchIndex + rateMatch[0].length;
    let amount =
      amountToken(normalized.slice(matchEnd)) ||
      amountToken(normalized.slice(0, matchIndex).split(/\s+/).slice(-2).join(" "));
    if (!amount) {
      for (let offset = 1; offset <= 2 && index + offset < lines.length; offset++) {
        const candidate = normalizeText(lines[index + offset].text);
        if (/(\d{1,2})\s*[%％め效放]/.test(candidate)) break;
        if (!/^[¥￥]?\s*\d[\d,.]*\s*円?\s*[)）]?$/.test(candidate)) continue;
        amount = amountToken(candidate);
        if (amount) break;
      }
    }
    if (!amount) continue;

    const isTaxOnly = /内消費税|消費税等|消費税額|税額|内税/.test(normalized) && !/対象|課税|小計|税抜/.test(normalized);
    const isSubtotal = /小計|税抜/.test(normalized) && !isTaxOnly;
    if (isTaxOnly) tax.set(rate, amount);
    else if (isSubtotal) subtotal.set(rate, amount);
    else if (!direct.has(rate)) direct.set(rate, amount);
  }

  const out: TaxBreakdownEntry[] = [];
  for (const rate of rateOrder) {
    const directAmount = direct.get(rate);
    if (directAmount) {
      out.push({ rate, amount: directAmount });
      continue;
    }
    const base = subtotal.get(rate);
    const taxAmount = tax.get(rate);
    if (base && taxAmount) {
      const baseNumber = Number(parseAmountText(base) || "0");
      const taxNumber = Number(parseAmountText(taxAmount) || "0");
      if (baseNumber > 0 && taxNumber > 0) out.push({ rate, amount: String(baseNumber + taxNumber) });
    } else if (base) {
      out.push({ rate, amount: base });
    }
  }
  return out.slice(0, 4);
}

export type TaxableAmountField = "taxable8Amount" | "taxable10Amount";

const RATE_MARK = "[%％め效放]";
// Some receipts print "8.0%" / "10.0%"; allow the decimal tail before the mark.
const RATE_TOKEN = new RegExp(`(\\d{1,2})(?:\\.0+)?\\s*${RATE_MARK}`);

/**
 * Find the rate that a taxable-object label refers to. Receipts print both
 * "10%対象" and "税率10%対象", and OCR sometimes reads the percent sign as a
 * lookalike or drops it entirely. Return the 8/10 rate together with the
 * position where the rate token ends so amounts after it can be scanned.
 */
function matchTaxableRate(value: string): { rate: string; index: number; end: number } | null {
  const normalized = normalizeText(value);
  const patterns = [RATE_TOKEN, /税率[^\d]*(\d{1,2})/];
  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (!match || match.index === undefined) continue;
    const rate = match[1];
    if (rate !== "8" && rate !== "10") continue;
    return { rate, index: match.index, end: match.index + match[0].length };
  }
  return null;
}

/**
 * Some POS receipts print the light-rate base as "税対象額(軽)" without a
 * numeric percent sign, while the standard-rate row is a bare "税対象額".
 * Treat the qualifier as an implicit 8%/10% only when the label itself
 * carries that vocabulary.
 */
function matchQualifiedTaxableRate(value: string): { rate: string; index: number; end: number } | null {
  const normalized = normalizeText(value);
  if (!/(税対象額|税抜対象額|課税対象額|税込金額)/.test(normalized)) return null;
  if (/[（(]?\s*軽\s*[）)]?/.test(normalized)) {
    const index = normalized.indexOf("軽");
    return { rate: "8", index, end: index + 1 };
  }
  return null;
}

/**
 * Normalize a taxable-object amount the same way other money fields are
 * handled: OCR writes "1.191" for 1191, "€1.100" for 1100, and scanned
 * receipts sometimes prefix the amount with "+".
 */
function taxableAmountToken(value: string): string | null {
  return parseAmountText(value.replace(/^[+＋]\s*/, ""));
}

/**
 * Extract tax-exclusive taxable-object amounts separately from the tax
 * breakdown. Receipt labels such as "10%対象" and "小計（税抜8%）" describe
 * the taxable base; the final tax-inclusive subtotal is a different field.
 */
export function extractTaxableAmounts(lines: OcrLineData[]): Partial<Record<TaxableAmountField, string>> {
  const direct = new Map<string, string>();
  const subtotal = new Map<string, string>();
  const isAmountOnlyLine = (text: string): boolean => {
    const cleaned = normalizeText(text).replace(/^[+＋]\s*/, "");
    // OCR writes a thousands separator as a leading comma/dot when the first
    // digit is lost: ".624" / ",624". Accept those only when a separator is
    // present, so unrelated short numbers are not treated as amounts.
    return /^[¥￥€]?\s*([\d,]*\d|\d,\d+)\s*円?\s*[)）]?$/.test(cleaned) && /[\d]/.test(cleaned);
  };
  // A plausible money value, used when scanning neighboring rows backwards.
  // Long pure-digit runs are identifiers (e.g. card/registration fragments such
  // as "0000000031010"), not amounts, and must not be adopted as a taxable base.
  const isPlausibleMoneyLine = (text: string): boolean => {
    const cleaned = normalizeText(text).replace(/^[+＋]\s*/, "");
    if (!isAmountOnlyLine(cleaned)) return false;
    const digits = cleaned.replace(/[^\d]/g, "");
    return digits.length > 0 && digits.length <= 7;
  };

  // "税率8%対象" is printed above its amount, while "10%対象" sometimes
  // follows a line whose amount sits to the left of the label. Track the
  // nearest preceding bare amount so the reverse association is available.
  let previousAmount: string | null = null;
  const previousAmounts: Array<string | null> = [];
  // A bare "小計" amount is the tax-exclusive base for the next rate-labeled
  // object row on receipts that do not repeat the rate on the subtotal line.
  let pendingSubtotalBase: string | null = null;
  let pendingSubtotalLabelIndex = -1;

  for (let index = 0; index < lines.length; index++) {
    const normalized = normalizeText(lines[index].text);
    if (/^小計$/.test(normalized)) {
      pendingSubtotalLabelIndex = index;
    } else if (
      pendingSubtotalLabelIndex >= 0 &&
      index - pendingSubtotalLabelIndex <= 3 &&
      isAmountOnlyLine(normalized)
    ) {
      pendingSubtotalBase = taxableAmountToken(normalized) || pendingSubtotalBase;
    }
    const rateMatch = matchTaxableRate(normalized) || matchQualifiedTaxableRate(normalized);
    if (!rateMatch) {
      previousAmount = isPlausibleMoneyLine(normalized)
        ? taxableAmountToken(normalized) || previousAmount
        : previousAmount;
      previousAmounts.push(previousAmount);
      continue;
    }
    previousAmounts.push(null);
    const rateValue = rateMatch.rate;

    // Accept common OCR misreads of 対象 such as "对家" / "内机", and the
    // light-rate marker "軽8%" that Omnichannel receipts print before the
    // taxable amount.
    const isTaxObject =
      /対象|对象|对家|內机|内机|内税[对対]|效对象|放对象|税対象額/.test(normalized) ||
      /軽\s*\d{1,2}\s*%/.test(normalized);
    const isTaxLine =
      /内消費税|消費税[等额額]|税額|内税/.test(normalized) &&
      !/対象|对[象家]|内税[対对]|課税|税込金額/.test(normalized);
    // "外税8%" is the tax amount line. "外8%" is ambiguous: it follows a
    // 小計 as the tax-exclusive base, but repeats later to introduce the tax
    // amount. Only treat it as a base when the immediately preceding row was
    // the subtotal amount.
    const previousWasSubtotal = [1, 2].some(
      (offset) => index - offset >= 0 && /小計/.test(normalizeText(lines[index - offset].text))
    );
    const isSubtotalBase =
      /小計|税抜|税拔|税別|税込金額/.test(normalized) ||
      (/^外?\s*\d{1,2}\s*[%％]?\s*[)）]?$/.test(normalized) &&
        !/外税/.test(normalized) &&
        previousWasSubtotal);
    if (isTaxLine) continue;
    if (!isTaxObject && !isSubtotalBase) continue;

    const afterRateText = normalized.slice(rateMatch.end);
    // A bare "外8%" / "外X%" line has no inline amount; its amount is the
    // preceding 小計 value. Prefer that over a trailing tax line.
    const bareExteriorRate = /^外?\s*\d{1,2}\s*[%％]\s*[)）]?$/.test(normalized);
    let amount = bareExteriorRate ? null : taxableAmountToken(afterRateText);
    if (bareExteriorRate && previousAmount) amount = previousAmount;
    if (!amount) {
      // OCR often reads "消費税等" as "消費税达/消費税込", where the trailing
      // lookalike is followed by no amount. Strip a small set of known tax
      // vocabulary after the rate rather than scanning arbitrary trailing
      // text (which would pick up registration numbers further down).
      const afterRate = afterRateText.replace(/(消費税|内税|外税)[等达込込]?/g, " ");
      amount = taxableAmountToken(afterRate);
    }
    if (!amount) {
      for (let offset = 1; offset <= 2 && index + offset < lines.length; offset++) {
        const candidate = normalizeText(lines[index + offset].text);
        // "0.00%" / ".00%" rows are zero-rate placeholders printed before
        // the object amount, not a new rate label that should stop the scan.
        const isZeroRateNoise = /^[.．]?0*\.?0*%$/.test(candidate);
        if (!isZeroRateNoise && RATE_TOKEN.test(candidate)) break;
        if (isZeroRateNoise) continue;
        if (isTaxObject && /内消費税|消費税等|消費税額|税額|内税/.test(candidate)) break;
        // A line that starts with an amount and then tax vocabulary is still
        // the amount for this rate (e.g. "2,926消費税"); reject arbitrary
        // alphanumeric tails such as registration numbers.
        if (!isAmountOnlyLine(candidate) && !/^[¥￥€]?\s*[\d,.]+[\s)）]*[^\d\s]{0,4}$/.test(candidate)) continue;
        amount = taxableAmountToken(candidate);
        if (amount) break;
      }
    }
    if (!amount && previousAmount) {
      // A label can sit one or two rows below the amount column, e.g. a taxi
      // fare followed by "合計金額" and then "税率10%対象". Only look back a
      // couple of rows, and never jump across another rate or tax line.
      amount = previousAmount;
      for (let offset = 1; offset <= 2 && index - offset >= 0; offset++) {
        const candidate = normalizeText(lines[index - offset].text);
        if (RATE_TOKEN.test(candidate)) break;
        if (isPlausibleMoneyLine(candidate)) {
          amount = taxableAmountToken(candidate) || amount;
          break;
        }
        if (previousAmounts[index - offset]) {
          amount = previousAmounts[index - offset] as string;
          break;
        }
      }
    }
    if (!amount) continue;

    if (isTaxObject) {
      // A preceding bare 小計 is the tax-exclusive base only when the object
      // row is a tax-inclusive figure ("税達8.0%対象額") and no explicit
      // tax-exclusive object row ("税8%対象額") has set the direct base.
      const objectLooksInclusive = /税[达込]|税込|内税/.test(normalized);
      if (pendingSubtotalBase && !subtotal.has(rateValue)) {
        const objectValue = Number(taxableAmountToken(amount) || "0");
        const subtotalValue = Number(pendingSubtotalBase);
        // Treat 小計 as the base when the object row is explicitly inclusive
        // or when it is a larger (tax-inclusive) figure than the subtotal.
        if (objectLooksInclusive || (objectValue > 0 && subtotalValue > 0 && objectValue > subtotalValue)) {
          subtotal.set(rateValue, pendingSubtotalBase);
          previousAmount = pendingSubtotalBase;
          pendingSubtotalBase = null;
        }
      }
      if (!direct.has(rateValue)) direct.set(rateValue, amount);
    } else if (!subtotal.has(rateValue)) {
      subtotal.set(rateValue, amount);
      pendingSubtotalBase = null;
    }

    previousAmount = amount;
  }

  const out: Partial<Record<TaxableAmountField, string>> = {};
  for (const rate of ["8", "10"] as const) {
    // "小計（税抜X%）" is the explicit tax-exclusive base. Prefer it over a
    // later generic "X%対象" line, which can be an adjacent subtotal that
    // includes tax in some POS layouts.
    const amount = subtotal.get(rate) || direct.get(rate);
    const field: TaxableAmountField = rate === "8" ? "taxable8Amount" : "taxable10Amount";
    if (amount) out[field] = amount;
  }
  return out;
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
