import type { ExpenseCategory, PayMethod } from "./retail/types";
import type { ConstructionCostCategory } from "./construction/types";
import type { CareBillingCategory } from "./care/types";
import type { BoardOcrResult } from "./boardOcr";

type BoardFields = BoardOcrResult["fields"];

function normalized(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/\u3000/g, " ")
    .replace(/[ \t]+/g, "")
    .trim();
}

function searchable(result: BoardOcrResult): string {
  return normalized([
    result.text,
    result.fields.itemName,
    result.fields.category,
    result.fields.notes,
  ].filter(Boolean).join("\n"));
}

function amountText(result: BoardOcrResult): string {
  return result.fields.total || result.fields.amount || result.fields.subtotal || "";
}

function amountOf(result: BoardOcrResult): number {
  const fromFields = amountText(result).replace(/[^\d]/g, "");
  if (fromFields) return Number.parseInt(fromFields, 10) || 0;
  return result.amount;
}

/** 用途語の近くにある金額を優先し、請求書全体の合計へ安易に流用しない。 */
function amountNear(text: string, keyword: RegExp): number | undefined {
  const match = keyword.exec(text);
  if (!match || match.index == null) return undefined;
  const start = Math.max(0, match.index - 20);
  const end = Math.min(text.length, match.index + match[0].length + 90);
  const window = text.slice(start, end);
  const amounts = [...window.matchAll(/(?:¥|￥)?([0-9][0-9,]{2,})(?:\s*円)?/g)]
    .map((m) => Number.parseInt(m[1].replace(/,/g, ""), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  return amounts[0];
}

function hasAny(text: string, words: RegExp): boolean {
  return words.test(text);
}

function noteWithEvidence(result: BoardOcrResult, evidence: string): string {
  const parts = [
    result.fields.itemName,
    evidence,
    result.fields.invoiceNumber ? `番号: ${result.fields.invoiceNumber}` : "",
  ].filter(Boolean);
  return parts.join(" / ");
}

/** 荷主・請求先など、ラベル付きの取引先だけを本文から拾う。 */
function labeledParty(text: string, labels: string[]): string {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(new RegExp(`${escaped}(?:[:：])?([^\\n]{2,60})`));
    if (!match) continue;
    const value = match[1]
      .replace(/(御中|様|宛先|住所).*$/, "")
      .replace(/[〒\\d\\-—ー]{8,}.*$/, "")
      .trim();
    if (value) return value;
  }
  return "";
}

export interface LogisticsOcrMapping {
  kind: "fare" | "fuel" | "other";
  fare?: number;
  fuel?: number;
  fuelLiters?: number;
  clientName?: string;
  date?: string;
  notes: string;
}

export function mapLogisticsOcr(result: BoardOcrResult): LogisticsOcrMapping {
  const text = searchable(result);
  const amount = amountOf(result);
  const hasFare = hasAny(text, /運賃|運送料|配送料|輸送料|回送料|チャーター料/);
  const hasFuel = hasAny(text, /燃料|ガソリン|軽油|給油|燃料油/);
  const litersMatch = text.match(/([0-9]+(?:\.[0-9]+)?)(?:L|ℓ|リットル)/i);
  const fuelLiters = litersMatch ? Number.parseFloat(litersMatch[1]) : undefined;
  const clientName = labeledParty(result.text, ["荷主", "お客様", "得意先", "請求先", "宛先"]);
  const date = result.fields.issueDate || result.date;

  const fareAmount = amountNear(text, /運賃|運送料|配送料|輸送料|回送料|チャーター料/) ?? amount;
  const fuelAmount = amountNear(text, /燃料費|燃料油|ガソリン|軽油|給油/) ?? amount;
  if (hasFare && !hasFuel && fareAmount > 0) {
    return { kind: "fare", fare: fareAmount, clientName: clientName || undefined, date, notes: noteWithEvidence(result, "運賃として認識") };
  }
  if (hasFuel && !hasFare && fuelAmount > 0) {
    return { kind: "fuel", fuel: fuelAmount, fuelLiters, clientName: clientName || undefined, date, notes: noteWithEvidence(result, "燃料費として認識") };
  }
  return {
    kind: "other",
    clientName: clientName || undefined,
    date,
    notes: noteWithEvidence(result, hasFare && hasFuel ? "運賃・燃料が混在" : "金額の用途を確認"),
  };
}

export interface RetailOcrMapping {
  vendor?: string;
  date?: string;
  amount?: number;
  payMethod?: PayMethod;
  category?: ExpenseCategory;
  taxRate?: "8" | "10" | "none";
  note?: string;
}

export function mapRetailOcr(result: BoardOcrResult): RetailOcrMapping {
  const text = searchable(result);
  const amount = amountOf(result);
  const pay = result.fields.paymentMethod || "";
  let payMethod: PayMethod | undefined;
  if (/現金/.test(pay)) payMethod = "cash";
  else if (/振込|銀行|口座振替|引落/.test(pay)) payMethod = "transfer";
  else if (/カード|クレジット|VISA|Master|JCB|AMEX|AmericanExpress/i.test(pay)) payMethod = "card";
  else if (/iD|QUICPay|PayPay|楽天ペイ|d払い|電子マネー|コード払/.test(pay)) payMethod = "other";

  let category: ExpenseCategory | undefined;
  if (/電気|電力|ガス|水道|光熱/.test(text)) category = "utility";
  else if (/通信|電話|インターネット|回線|携帯|プロバイダ/.test(text)) category = "comm";
  else if (/事務用品|消耗品|文房具|洗剤|包装資材|備品/.test(text)) category = "consumables";
  else if (/交通|鉄道|タクシー|バス|駐車|高速/.test(text)) category = "travel";
  else if (/外注|業務委託|委託料|下請/.test(text)) category = "outsource";
  else if (/家賃|賃料|地代|賃借/.test(text)) category = "rent";
  else if (/仕入|商品|原材料|食材|納品/.test(text)) category = "shiiire";

  let taxRate: "8" | "10" | "none" | undefined;
  if (/非課税|不課税/.test(text)) taxRate = "none";
  else if (/8%|軽減税率/.test(text)) taxRate = "8";
  else if (/10%/.test(text) || /消費税/.test(text)) taxRate = "10";

  return {
    vendor: result.fields.issuer || result.clientName || undefined,
    date: result.fields.issueDate || result.date || undefined,
    amount: amount || undefined,
    payMethod,
    category,
    taxRate,
    note: noteWithEvidence(result, ""),
  };
}

export interface ConstructionCostOcrMapping {
  vendor?: string;
  date?: string;
  amount?: number;
  category: ConstructionCostCategory;
  invoiceNumber?: string;
  registrationNumber?: string;
  taxRate?: string;
  note?: string;
}

export function mapConstructionCostOcr(result: BoardOcrResult): ConstructionCostOcrMapping {
  const text = searchable(result);
  let category: ConstructionCostCategory = "other";
  let amountKeyword: RegExp | undefined;
  if (/生コン|セメント|鉄筋|鋼材|木材|砂利|砕石|資材|材料/.test(text)) {
    category = "material";
    amountKeyword = /材料費|資材費|材料代|生コン|セメント|鉄筋|鋼材|木材|砂利|砕石/;
  } else if (/外注|下請|工事費|施工費|作業費/.test(text)) {
    category = "subcontract";
    amountKeyword = /外注費|下請費|工事費|施工費|作業費/;
  } else if (/重機|建機|機械|レンタル|リース|ユンボ|クレーン/.test(text)) {
    category = "equipment";
    amountKeyword = /重機費|建機費|機械費|レンタル料|リース料|ユンボ|クレーン/;
  } else if (/運搬|交通|宿泊|旅費|燃料|軽油|ガソリン/.test(text)) {
    category = "expense";
    amountKeyword = /運搬費|交通費|宿泊費|旅費|燃料費|軽油|ガソリン/;
  } else if (/労務費|人工|手間賃/.test(text)) {
    category = "labor";
    amountKeyword = /労務費|人工費|手間賃/;
  }

  return {
    vendor: result.fields.issuer || result.clientName || undefined,
    date: result.fields.issueDate || result.date || undefined,
    amount: category === "other" ? undefined : amountNear(text, amountKeyword ?? /$^/) ?? amountOf(result) ?? undefined,
    category,
    invoiceNumber: result.fields.invoiceNumber || undefined,
    registrationNumber: result.fields.registrationNumber || undefined,
    taxRate: result.fields.taxRate || undefined,
    note: noteWithEvidence(result, category === "other" ? "原価区分を確認" : "原価として認識"),
  };
}

export interface CareBillingOcrMapping {
  issuer?: string;
  date?: string;
  amount?: number;
  category: CareBillingCategory;
  documentNumber?: string;
  registrationNumber?: string;
  note?: string;
}

export function mapCareBillingOcr(result: BoardOcrResult): CareBillingOcrMapping {
  const text = searchable(result);
  let category: CareBillingCategory = "other";
  if (/加算|処遇改善|特定処遇|ベースアップ|体制届/.test(text)) category = "addition";
  else if (/請求明細|請求書|介護報酬|利用者負担/.test(text)) category = "billing";
  else if (result.fields.docType === "receipt" || /領収書|領収証/.test(text)) category = "receipt";

  return {
    issuer: result.fields.issuer || result.clientName || undefined,
    date: result.fields.issueDate || result.date || undefined,
    amount: category === "other" ? undefined : amountOf(result) || undefined,
    category,
    documentNumber: result.fields.invoiceNumber || result.fields.receiptNumber || undefined,
    registrationNumber: result.fields.registrationNumber || undefined,
    note: noteWithEvidence(result, category === "other" ? "資料区分を確認" : "請求資料として認識"),
  };
}

export function appendOcrNote(current: string, addition: string): string {
  const existing = current.trim();
  const next = addition.trim();
  if (!next) return existing;
  if (!existing) return next;
  if (existing.includes(next)) return existing;
  return `${existing}\n${next}`;
}

export function buildOcrAuditNote(result: BoardOcrResult, kind: string): string {
  const lines = [
    `OCR取込（${kind}）`,
    result.fields.docType !== "unknown" ? `文書: ${result.fields.docType}` : "",
    result.fields.invoiceNumber ? `番号: ${result.fields.invoiceNumber}` : result.fields.receiptNumber ? `番号: ${result.fields.receiptNumber}` : "",
    result.fields.registrationNumber ? `登録番号: ${result.fields.registrationNumber}` : "",
  ];
  return lines.filter(Boolean).join(" / ");
}

export function fieldEvidence(fields: BoardFields, keys: (keyof BoardFields)[]): string {
  return keys.map((key) => String(fields[key] || "")).filter(Boolean).join(" / ");
}
