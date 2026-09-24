import { validateRegistrationNumber } from "./validators.ts";

export type CreatorDocType = "invoice" | "receipt" | "quotation" | "delivery";
export type TaxRounding = "floor" | "round" | "ceil";

export const DOC_TYPE_LABELS: Record<CreatorDocType, string> = {
  invoice: "請求書",
  receipt: "領収書",
  quotation: "見積書",
  delivery: "納品書",
};

export interface InvoiceDraftRow {
  itemName: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
}

export interface InvoiceDraft {
  docType: CreatorDocType;
  issuer: string;
  clientName: string;
  clientAddress: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  /** 適格請求書の「課税資産の譲渡等を行った年月日」に代わる対象期間（任意）。 */
  periodStart?: string;
  periodEnd?: string;
  paymentTerm: string;
  paymentMethod: string;
  bankInfo: string;
  registrationNumber: string;
  notes: string;
  taxIncluded: boolean;
  /** 税率ごとの消費税額に対する端数処理。 */
  taxRounding?: TaxRounding;
  /** 源泉徴収（報酬・料金等の支払い時）を行うか。 */
  withholding?: boolean;
  rows: InvoiceDraftRow[];
  sentAt?: string;
  paidAt?: string;
}

export interface DraftAmounts {
  subtotal: number;
  tax: number;
  total: number;
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function emptyDraft(): InvoiceDraft {
  return {
    docType: "invoice",
    issuer: "",
    clientName: "",
    clientAddress: "",
    invoiceNumber: "",
    issueDate: today(),
    dueDate: "",
    periodStart: "",
    periodEnd: "",
    paymentTerm: "",
    paymentMethod: "銀行振込",
    bankInfo: "",
    registrationNumber: "",
    notes: "",
    taxIncluded: true,
    taxRounding: "floor",
    withholding: false,
    rows: [
      { itemName: "", quantity: 1, unitPrice: 0, taxRate: 10 },
    ],
  };
}

export function convertDraft(draft: InvoiceDraft, docType: CreatorDocType): InvoiceDraft {
  return {
    ...draft,
    docType,
    rows: draft.rows.map((row) => ({ ...row })),
    sentAt: undefined,
    paidAt: undefined,
  };
}

export function rowAmounts(row: InvoiceDraftRow): DraftAmounts {
  const quantity = Math.max(0, Number(row.quantity) || 0);
  const unitPrice = Math.max(0, Number(row.unitPrice) || 0);
  const rate = Math.max(0, Number(row.taxRate) || 0);
  const subtotal = Math.round(quantity * unitPrice);
  const tax = Math.round((subtotal * rate) / 100);
  return { subtotal, tax, total: subtotal + tax };
}

export function draftTotals(draft: InvoiceDraft): DraftAmounts {
  // 適格請求書: 消費税は「税率ごとに合計してから1回だけ端数処理」が原則。
  const breakdown = draftTaxBreakdown(draft);
  const subtotal = breakdown.reduce((sum, bucket) => sum + bucket.subtotal, 0);
  const tax = breakdown.reduce((sum, bucket) => sum + bucket.tax, 0);
  return { subtotal, tax, total: subtotal + tax };
}

export interface TaxBucket {
  rate: number;
  subtotal: number;
  tax: number;
}

export function draftTaxBreakdown(draft: InvoiceDraft): TaxBucket[] {
  const buckets = new Map<number, TaxBucket>();
  for (const row of draft.rows) {
    const quantity = Math.max(0, Number(row.quantity) || 0);
    const unitPrice = Math.max(0, Number(row.unitPrice) || 0);
    const subtotal = Math.round(quantity * unitPrice);
    const rate = Math.max(0, Number(row.taxRate) || 0);
    const bucket = buckets.get(rate) || { rate, subtotal: 0, tax: 0 };
    bucket.subtotal += subtotal;
    buckets.set(rate, bucket);
  }
  // 税率ごとに1回だけ端数処理（切捨て・四捨五入・切上げは事業者選択制）。
  const rounding = draft.taxRounding ?? "floor";
  for (const bucket of buckets.values()) {
    const tax = (bucket.subtotal * bucket.rate) / 100;
    bucket.tax = rounding === "round" ? Math.round(tax) : rounding === "ceil" ? Math.ceil(tax) : Math.floor(tax);
  }
  return [...buckets.values()].sort((a, b) => b.rate - a.rate);
}

// 源泉徴収税額（報酬・料金等）: 100万円以下は 10.21%、超過分は 20.42%、1円未満切捨て。
export function withholdingTax(base: number): number {
  const amount = Math.max(0, Math.floor(base));
  if (amount <= 1_000_000) return Math.floor(amount * 0.1021);
  return Math.floor(1_000_000 * 0.1021) + Math.floor((amount - 1_000_000) * 0.2042);
}

export function draftWithholding(draft: InvoiceDraft): { tax: number; net: number } {
  const totals = draftTotals(draft);
  if (!draft.withholding) return { tax: 0, net: totals.total };
  const tax = withholdingTax(totals.subtotal);
  return { tax, net: totals.total - tax };
}

export function formatYen(value: number): string {
  return `${Math.round(value).toLocaleString("ja-JP")} 円`;
}

export interface IndustryTemplate {
  id: string;
  label: string;
  paymentMethod: string;
  paymentTerm: InvoicePaymentTermKey;
  notes: string;
  defaultRows: InvoiceDraftRow[];
}

export const INDUSTRY_TEMPLATES: IndustryTemplate[] = [
  {
    id: "construction",
    label: "建設業",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "御請求申し上げます。ご検収の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "工事請負代金（詳細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "it",
    label: "IT・ソフトウェア",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "ご請求申し上げます。お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "システム開発・保守サポート費用（詳細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "consulting",
    label: "コンサルティング",
    paymentMethod: "銀行振込",
    paymentTerm: "15th_next_month",
    notes: "ご請求申し上げます。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "コンサルティングサービス料（時間単価×稼働時間）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "retail",
    label: "小売・卸売",
    paymentMethod: "銀行振込",
    paymentTerm: "same_month_end",
    notes: "商品代金のご請求です。納品後、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "商品代金（明細は納品書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "medical",
    label: "医療・介護",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "診療報酬・サービス提供料のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "診療・サービス提供料（明細は明細書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "education",
    label: "教育・研修",
    paymentMethod: "銀行振込",
    paymentTerm: "15th_next_month",
    notes: "受講料のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "受講料（コース内容は案内の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "freelance",
    label: "フリーランス",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "ご請求申し上げます。納品後、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "役務提供料（業務内容は納品物の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "hospitality",
    label: "宿泊・観光",
    paymentMethod: "銀行振込",
    paymentTerm: "same_month_end",
    notes: "ご宿泊・ご利用の代金を申し受けます。ご請求の通りお支払いをお願い申し上げます。",
    defaultRows: [
      { itemName: "宿泊料（1泊・シングル）", quantity: 1, unitPrice: 12000, taxRate: 10 },
      { itemName: "朝食代", quantity: 1, unitPrice: 1500, taxRate: 10 },
      { itemName: "宴会・会議利用料", quantity: 1, unitPrice: 0, taxRate: 10 },
    ],
  },
  {
    id: "realestate",
    label: "不動産",
    paymentMethod: "銀行振込",
    paymentTerm: "same_month_end",
    notes: "仲介手数料・管理費等のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [
      { itemName: "仲介手数料（賃貸契約に伴う）", quantity: 1, unitPrice: 0, taxRate: 10 },
      { itemName: "事務手数料", quantity: 1, unitPrice: 0, taxRate: 10 },
    ],
  },
  {
    id: "manufacturing",
    label: "製造業",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "製品・部品代金のご請求です。ご検収の上、お振込のほどお願い申し上げます。",
    defaultRows: [
      { itemName: "製品・部品代金（明細は納品書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 },
      { itemName: "送料", quantity: 1, unitPrice: 0, taxRate: 10 },
    ],
  },
  {
    id: "logistics",
    label: "物流",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "運送・配送料金のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "運送・配送サービス料（明細は配送明細の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "medical_admin",
    label: "医療事務",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "診療・サービス提供に関する代金のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "診療報酬・サービス提供料（明細は診療明細書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "translation",
    label: "多言語翻訳",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "翻訳・ローカライズ作業のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "翻訳・ローカライズ作業料（明細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "accounting",
    label: "会計・税務",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "ご請求申し上げます。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "税務・会計サービス料（明細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "customer_service",
    label: "カスタマーサポート",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "サポートサービス料のご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "サポートサービス料（明細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "hr",
    label: "採用・人事",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "採用・人事サービスに関するご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "採用・人事サービス料（明細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
  {
    id: "legal",
    label: "法務",
    paymentMethod: "銀行振込",
    paymentTerm: "end_next_month",
    notes: "法務サービスに関するご請求です。ご確認の上、お振込のほどお願い申し上げます。",
    defaultRows: [{ itemName: "法務サービス料（明細は見積書の通り）", quantity: 1, unitPrice: 0, taxRate: 10 }],
  },
];

export function findIndustryTemplate(id: string): IndustryTemplate | undefined {
  return INDUSTRY_TEMPLATES.find((template) => template.id === id);
}

export function serializeDraft(draft: InvoiceDraft): string {
  return JSON.stringify(draft);
}

export function parseDraft(raw: string | null): InvoiceDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<InvoiceDraft>;
    if (!parsed || !Array.isArray(parsed.rows)) return null;
    return {
      docType:
        parsed.docType === "receipt" ||
        parsed.docType === "quotation" ||
        parsed.docType === "delivery"
          ? parsed.docType
          : "invoice",
      issuer: String(parsed.issuer || ""),
      clientName: String(parsed.clientName || ""),
      clientAddress: String(parsed.clientAddress || ""),
      invoiceNumber: String(parsed.invoiceNumber || ""),
      issueDate: String(parsed.issueDate || today()),
      dueDate: String(parsed.dueDate || ""),
      periodStart: String(parsed.periodStart || ""),
      periodEnd: String(parsed.periodEnd || ""),
      paymentTerm: String(parsed.paymentTerm || ""),
      paymentMethod: String(parsed.paymentMethod || ""),
      bankInfo: String(parsed.bankInfo || ""),
      registrationNumber: String(parsed.registrationNumber || ""),
      notes: String(parsed.notes || ""),
      taxIncluded: parsed.taxIncluded !== false,
      taxRounding:
        parsed.taxRounding === "round" || parsed.taxRounding === "ceil"
          ? parsed.taxRounding
          : "floor",
      withholding: parsed.withholding === true,
      sentAt: typeof parsed.sentAt === "string" ? parsed.sentAt : undefined,
      paidAt: typeof parsed.paidAt === "string" ? parsed.paidAt : undefined,
      rows: parsed.rows.slice(0, 200).map((row) => ({
        itemName: String(row.itemName || ""),
        quantity: Number(row.quantity) || 0,
        unitPrice: Number(row.unitPrice) || 0,
        taxRate: Number(row.taxRate) || 0,
      })),
    };
  } catch {
    return null;
  }
}

export interface StoredDraft {
  id: string;
  name: string;
  updatedAt: string;
  draft: InvoiceDraft;
  recurring?: { interval: "monthly" | "quarterly"; lastSent: string };
}

export function newDraftId(): string {
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadStoredDrafts(raw: string | null): StoredDraft[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const drafts: StoredDraft[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const candidate = entry as Partial<StoredDraft>;
      const draft = parseDraft(candidate.draft ? JSON.stringify(candidate.draft) : null);
      if (!draft) continue;
      drafts.push({
        id: String(candidate.id || newDraftId()),
        name: String(candidate.name || "新規請求書"),
        updatedAt: String(candidate.updatedAt || ""),
        draft,
      });
    }
    return drafts.slice(0, 50);
  } catch {
    return [];
  }
}

export function upsertStoredDraft(
  list: StoredDraft[],
  id: string,
  draft: InvoiceDraft,
  name?: string
): StoredDraft[] {
  const now = new Date().toISOString();
  const existing = list.find((entry) => entry.id === id);
  if (existing) {
    return list.map((entry) =>
      entry.id === id
        ? { ...entry, name: name ?? entry.name, updatedAt: now, draft }
        : entry
    );
  }
  return [...list, { id, name: name || "新規請求書", updatedAt: now, draft }];
}

export function removeStoredDraft(list: StoredDraft[], id: string): StoredDraft[] {
  return list.filter((entry) => entry.id !== id);
}

export function duplicateDraft(draft: InvoiceDraft): InvoiceDraft {
  return {
    ...draft,
    invoiceNumber: draft.invoiceNumber ? `${draft.invoiceNumber}（コピー）` : "",
    rows: draft.rows.map((row) => ({ ...row })),
    sentAt: undefined,
    paidAt: undefined,
  };
}

export interface InvoiceCompanyProfile {
  issuer: string;
  registrationNumber: string;
  bankInfo: string;
  paymentMethod: string;
  notes: string;
}

export function companyProfileFromDraft(draft: InvoiceDraft): InvoiceCompanyProfile {
  return {
    issuer: draft.issuer,
    registrationNumber: draft.registrationNumber,
    bankInfo: draft.bankInfo,
    paymentMethod: draft.paymentMethod,
    notes: draft.notes,
  };
}

export function applyCompanyProfile(
  draft: InvoiceDraft,
  profile: InvoiceCompanyProfile | null
): InvoiceDraft {
  if (!profile) return draft;
  return {
    ...draft,
    issuer: profile.issuer,
    registrationNumber: profile.registrationNumber,
    bankInfo: profile.bankInfo,
    paymentMethod: profile.paymentMethod,
    notes: profile.notes,
  };
}

export function loadCompanyProfile(raw: string | null): InvoiceCompanyProfile | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<InvoiceCompanyProfile>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      issuer: String(parsed.issuer || ""),
      registrationNumber: String(parsed.registrationNumber || ""),
      bankInfo: String(parsed.bankInfo || ""),
      paymentMethod: String(parsed.paymentMethod || ""),
      notes: String(parsed.notes || ""),
    };
  } catch {
    return null;
  }
}

export function serializeCompanyProfile(profile: InvoiceCompanyProfile): string {
  return JSON.stringify(profile);
}

export interface InvoiceClientEntry {
  id: string;
  name: string;
  address: string;
  updatedAt: string;
}

export function loadClientEntries(raw: string | null): InvoiceClientEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const list: InvoiceClientEntry[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const candidate = entry as Partial<InvoiceClientEntry>;
      const name = String(candidate.name || "").trim();
      if (!name) continue;
      list.push({
        id: String(candidate.id || newDraftId()),
        name,
        address: String(candidate.address || ""),
        updatedAt: String(candidate.updatedAt || ""),
      });
    }
    return list.slice(0, 200);
  } catch {
    return [];
  }
}

export function serializeClientEntries(list: InvoiceClientEntry[]): string {
  return JSON.stringify(list);
}

export function upsertClientEntry(
  list: InvoiceClientEntry[],
  entry: InvoiceClientEntry
): InvoiceClientEntry[] {
  const now = new Date().toISOString();
  const existing = list.find((item) => item.id === entry.id);
  if (existing) {
    return list.map((item) =>
      item.id === entry.id
        ? { ...item, name: entry.name, address: entry.address, updatedAt: now }
        : item
    );
  }
  return [...list, { ...entry, updatedAt: now }];
}

export function removeClientEntry(
  list: InvoiceClientEntry[],
  id: string
): InvoiceClientEntry[] {
  return list.filter((item) => item.id !== id);
}

export function applyClientEntry(
  draft: InvoiceDraft,
  entry: InvoiceClientEntry
): InvoiceDraft {
  return {
    ...draft,
    clientName: entry.name,
    clientAddress: entry.address,
  };
}

export type InvoicePaymentTermKey =
  | "custom"
  | "end_next_month"
  | "15th_next_month"
  | "same_month_end";

export const PAYMENT_TERM_OPTIONS: {
  value: InvoicePaymentTermKey;
  label: string;
}[] = [
  { value: "custom", label: "任意（手入力）" },
  { value: "end_next_month", label: "翌月末払い" },
  { value: "15th_next_month", label: "15日締め翌月15日払い" },
  { value: "same_month_end", label: "月末締め当月月末払い" },
];

export const PAYMENT_TERM_LABELS: Record<InvoicePaymentTermKey, string> = {
  custom: "任意（手入力）",
  end_next_month: "翌月末払い",
  "15th_next_month": "15日締め翌月15日払い",
  same_month_end: "月末締め当月月末払い",
};

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function dueDateForPaymentTerm(
  issueDate: string,
  term: string
): string {
  const date = parseIsoDate(issueDate);
  if (!date) return "";
  if (term === "end_next_month") {
    return isoDate(new Date(date.getFullYear(), date.getMonth() + 2, 0));
  }
  if (term === "15th_next_month") {
    return isoDate(new Date(date.getFullYear(), date.getMonth() + 1, 15));
  }
  if (term === "same_month_end") {
    return isoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0));
  }
  return "";
}

export function draftsConsolidatedCsv(drafts: StoredDraft[]): string {
  const rows: (string | number)[][] = [
    [
      "請求書名",
      "請求先",
      "番号",
      "発行日",
      "支払期限",
      "送付状況",
      "入金状況",
      "品名",
      "数量",
      "単価",
      "税率(%)",
      "税抜金額",
      "消費税",
      "金額",
    ],
  ];
  for (const entry of drafts) {
    const draft = entry.draft;
    if (!draft.rows.length) {
      const totals = draftTotals(draft);
      rows.push([
        entry.name,
        draft.clientName,
        draft.invoiceNumber,
        draft.issueDate,
        draft.dueDate,
        draft.sentAt ? "送付済み" : "未送付",
        draft.paidAt ? "入金済み" : "未入金",
        "",
        "",
        "",
        "",
        totals.subtotal,
        totals.tax,
        totals.total,
      ]);
      continue;
    }
    for (const row of draft.rows) {
      const amounts = rowAmounts(row);
      rows.push([
        entry.name,
        draft.clientName,
        draft.invoiceNumber,
        draft.issueDate,
        draft.dueDate,
        draft.sentAt ? "送付済み" : "未送付",
        draft.paidAt ? "入金済み" : "未入金",
        row.itemName,
        row.quantity,
        row.unitPrice,
        row.taxRate,
        amounts.subtotal,
        amounts.tax,
        amounts.total,
      ]);
    }
  }
  return rows
    .map((row) => row.map((cell) => csvCell(cell)).join(","))
    .join("\r\n");
}

export function nextInvoiceNumber(drafts: StoredDraft[], now = new Date()): string {
  const year = now.getFullYear();
  let maxSequence = 0;
  for (const entry of drafts) {
    const match = String(entry.draft.invoiceNumber || "").match(
      /(?:^|[^0-9])(20\d{2})[^0-9]*(\d{1,6})(?!\d)/
    );
    if (!match) continue;
    if (Number(match[1]) !== year) continue;
    maxSequence = Math.max(maxSequence, Number(match[2]));
  }
  return `INV-${year}-${String(maxSequence + 1).padStart(4, "0")}`;
}

export interface InvoiceNumberingConfig {
  prefix: string;
  width: number;
}

export interface InvoiceNumberingCounter {
  lastYear: number;
  lastNumber: number;
}

export const DEFAULT_NUMBERING_CONFIG: InvoiceNumberingConfig = { prefix: "INV-", width: 4 };

export function formatInvoiceNumber(
  config: InvoiceNumberingConfig,
  counter: InvoiceNumberingCounter,
  now = new Date()
): string {
  return `${config.prefix}${now.getFullYear()}-${String(counter.lastNumber).padStart(config.width, "0")}`;
}

export function inferMaxSequence(drafts: StoredDraft[], year = new Date().getFullYear()): number {
  let maxSequence = 0;
  for (const entry of drafts) {
    const match = String(entry.draft.invoiceNumber || "").match(
      /(?:^|[^0-9])(20\d{2})[^0-9]*(\d{1,6})(?!\d)/
    );
    if (!match) continue;
    if (Number(match[1]) !== year) continue;
    maxSequence = Math.max(maxSequence, Number(match[2]));
  }
  return maxSequence;
}

export function loadNumberingConfig(raw: string | null): InvoiceNumberingConfig {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<InvoiceNumberingConfig>;
      if (typeof parsed.prefix === "string" && typeof parsed.width === "number" && parsed.width >= 1 && parsed.width <= 9) {
        return { prefix: parsed.prefix.slice(0, 12), width: parsed.width };
      }
    } catch {}
  }
  return { ...DEFAULT_NUMBERING_CONFIG };
}

export function serializeNumberingConfig(config: InvoiceNumberingConfig): string {
  return JSON.stringify(config);
}

export function loadNumberingCounters(raw: string | null): Record<string, InvoiceNumberingCounter> {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, Partial<InvoiceNumberingCounter>>;
      const out: Record<string, InvoiceNumberingCounter> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value?.lastYear === "number" && typeof value.lastNumber === "number") {
          out[key] = { lastYear: value.lastYear, lastNumber: value.lastNumber };
        }
      }
      return out;
    } catch {}
  }
  return {};
}

export function serializeNumberingCounters(map: Record<string, InvoiceNumberingCounter>): string {
  return JSON.stringify(map);
}

function csvCell(value: string | number): string {
  const text = String(value ?? "");
  const neutralized = /^[=+@]/.test(text) || /^-(?![0-9])/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

export function draftCsv(draft: InvoiceDraft): string {
  const totals = draftTotals(draft);
  const rows: (string | number)[][] = [
    ["品名", "数量", "単価", "税率(%)", "税抜金額", "消費税", "金額"],
  ];
  for (const row of draft.rows) {
    const amounts = rowAmounts(row);
    rows.push([
      row.itemName,
      row.quantity,
      row.unitPrice,
      row.taxRate,
      amounts.subtotal,
      amounts.tax,
      amounts.total,
    ]);
  }
  rows.push(["合計", "", "", "", totals.subtotal, totals.tax, totals.total]);
  return rows.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\r\n");
}

export function emailTemplate(draft: InvoiceDraft): { subject: string; body: string } {
  const typeLabel = DOC_TYPE_LABELS[draft.docType];
  const subject = `【${typeLabel}】${draft.issuer || "自社"}より ${draft.clientName || "御中"}`.trim();
  const body = [
    `${draft.clientName || "様"}`,
    "",
    "平素より大変お世話になっております。",
    `${draft.issuer || "自社"}です。`,
    `このたび下記の${typeLabel}をお送りいたします。お忙しいところ恐れ入りますが、ご確認のほどよろしくお願いいたします。`,
    "",
    `【${typeLabel}】`,
    `番号: ${draft.invoiceNumber || "-"}`,
    `発行日: ${draft.issueDate || "-"}`,
    draft.dueDate ? `支払期限: ${draft.dueDate}` : "",
    `金額: ${formatYen(draftTotals(draft).total)}`,
    draft.notes ? `備考: ${draft.notes}` : "",
    "",
    "業種AIで作成",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
  return { subject, body };
}

export function parseDraftCsv(text: string): InvoiceDraftRow[] {
  const rows: InvoiceDraftRow[] = [];
  const lines = String(text || "").split(/\r?\n/);
  for (const line of lines) {
    const cells = line.split(",").map((cell) => cell.trim());
    if (cells.length < 3) continue;
    const itemName = cells[0].replace(/^"|"$/g, "");
    const quantity = Number(cells[1].replace(/,/g, ""));
    const unitPrice = Number(cells[2].replace(/,/g, ""));
    if (!itemName || !Number.isFinite(quantity) || !Number.isFinite(unitPrice)) continue;
    const taxRate = Number(cells[3]?.replace(/%/g, "") || 10);
    rows.push({
      itemName,
      quantity: Math.max(0, quantity),
      unitPrice: Math.max(0, unitPrice),
      taxRate: Number.isFinite(taxRate) ? Math.max(0, taxRate) : 10,
    });
  }
  return rows.slice(0, 200);
}

export type InvoiceCheckItemKey =
  | "issuer"
  | "registrationNumber"
  | "clientName"
  | "issueDate"
  | "rows"
  | "taxRate"
  | "total";

export interface InvoiceCheckItem {
  key: InvoiceCheckItemKey;
  ok: boolean;
}

export function invoiceChecklist(draft: InvoiceDraft): InvoiceCheckItem[] {
  if (draft.docType !== "invoice") return [];
  const totals = draftTotals(draft);
  const hasItem = draft.rows.some((row) => row.itemName.trim() !== "" && row.unitPrice > 0);
  const hasTaxRate = draft.rows.some((row) => row.taxRate > 0);
  return [
    { key: "issuer", ok: draft.issuer.trim() !== "" },
    { key: "registrationNumber", ok: validateRegistrationNumber(draft.registrationNumber).status === "valid" },
    { key: "clientName", ok: draft.clientName.trim() !== "" },
    { key: "issueDate", ok: draft.issueDate.trim() !== "" },
    { key: "rows", ok: hasItem },
    { key: "taxRate", ok: hasTaxRate },
    { key: "total", ok: totals.total > 0 },
  ];
}
