export type InvoiceDocType = "invoice" | "receipt" | "unknown";
export type InvoiceItemStatus = "queued" | "ocr" | "review" | "confirmed" | "error";
export type InvoiceAccountingSoftware = "none" | "freee" | "moneyforward" | "yayoi" | "other";
export type InvoiceExportFormat = "csv" | "excel" | "freee" | "moneyforward" | "kintone" | "yayoi";
export type InvoiceBatchStatus = "processing" | "review" | "done";
export type InvoiceOcrEngine = "fast" | "accurate";
export type InvoiceDuplicateReason = "number" | "amount";
export type InvoiceDuplicateDecisionKind = "distinct" | "ignored" | "merged";

export interface InvoiceDuplicateDecision {
  kind: InvoiceDuplicateDecisionKind;
  matchedItemId: string;
  reason: InvoiceDuplicateReason;
  resolvedAt: string;
  resolvedBy?: string;
  /** 統合時に主レコードへ補充した項目。 */
  filledFields?: InvoiceFieldKey[];
}

export interface InvoiceFields {
  docType: InvoiceDocType;
  issuer: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  subtotal: string;
  tax: string;
  total: string;
  registrationNumber: string;
  paymentMethod: string;
  bankInfo: string;
  notes: string;
  receiptNumber: string;
  amount: string;
  taxIncluded: string;
  itemName: string;
  category: string;
  direction: "income" | "expense" | "unset";
  taxRate: string;
}

export type InvoiceFieldKey = keyof InvoiceFields;

export interface OcrLineData {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  page: number;
  pageWidth?: number;
  pageHeight?: number;
  words?: OcrWordData[];
}

export interface OcrWordData {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface InvoiceDetailRow {
  itemName: string;
  quantity: string;
  unitPrice: string;
  amount: string;
  taxRate: string;
}

export interface TaxBreakdownEntry {
  rate: string;
  amount: string;
}

export interface InvoiceAuditEvent {
  hash: string;
  prevHash: string;
  contentHash: string;
  ts: string;
  op: string;
  /** 操作時点の原票 SHA-256。v4 以降のイベントで記録する。 */
  sourceFileHash?: string;
  /** 操作者（入力者）の表示名。v3 以降のイベントで記録する。未設定なら undefined。 */
  operator?: string;
  /** 操作時点の権限（admin / staff）。端末内の運用ルール。 */
  operatorRole?: string;
  version?: 1 | 2 | 3 | 4;
}

/** 旧監査イベントを読み込んだ際の、安定内容キーへの移行基準。 */
export interface InvoiceAuditBaseline {
  contentHash: string;
  eventHash: string;
  createdAt: string;
}

export interface LayoutFingerprint {
  pageWidth: number;
  pageHeight: number;
  pageCount?: number;
  blockCount: number;
  cells: number[];
  hasStamp: boolean;
}

export interface FieldPosition {
  x: number;
  y: number;
  w: number;
  h: number;
  page?: number;
}

export interface InvoiceTemplate {
  id: string;
  name: string;
  clientId?: string;
  createdAt: string;
  updatedAt: string;
  fingerprint: LayoutFingerprint;
  fieldMapping: Partial<Record<InvoiceFieldKey, FieldPosition>>;
  fieldHints?: Partial<Record<InvoiceFieldKey, string>>;
  usageCount?: number;
}

export interface InvoiceItem {
  id: string;
  batchId: string;
  clientId?: string;
  createdAt?: string;
  fileName: string;
  fileType: "pdf" | "image";
  status: InvoiceItemStatus;
  ocrText: string;
  fields: InvoiceFields;
  confidence: Record<InvoiceFieldKey, number>;
  templateId?: string;
  error?: string;
  previewDataUrl?: string;
  /** 原票ファイルの SHA-256（読み込み時に算出。算出できない環境では未設定）。 */
  sourceFileHash?: string;
  /** 原票ファイルのサイズ（bytes）と MIME タイプ。 */
  sourceFileSize?: number;
  sourceFileMime?: string;
  correctedAt?: string;
  fingerprint?: LayoutFingerprint;
  sourcePositions?: Partial<Record<InvoiceFieldKey, FieldPosition>>;
  paymentStatus?: "unpaid" | "paid";
  paidDate?: string;
  paidSource?: string;
  /** 論理削除（ゴミ箱）日時。設定された項目は台帳・集計・書き出しから除外し、記録は保持する。 */
  deletedAt?: string;
  /** 重複候補に対する確定済みの判断。同じ相手・理由の警告だけを抑制する。 */
  duplicateDecisions?: InvoiceDuplicateDecision[];
  /** 重複統合でこの項目を吸収した主レコード。 */
  mergedIntoId?: string;
  mergedAt?: string;
  audit?: InvoiceAuditEvent;
  auditEvents?: InvoiceAuditEvent[];
  auditBaseline?: InvoiceAuditBaseline;
  issuerMasterApplied?: InvoiceFieldKey[];
  qualityHint?: string;
  /** この書類の読み取りに実際に使われたOCRエンジン。 */
  ocrEngine?: InvoiceOcrEngine;
  detailRows?: InvoiceDetailRow[];
  taxBreakdown?: TaxBreakdownEntry[];
}

export interface InvoiceBatch {
  id: string;
  name: string;
  clientId?: string;
  status: InvoiceBatchStatus;
  createdAt: string;
  updatedAt: string;
  itemIds: string[];
}

export interface InvoiceClient {
  id: string;
  name: string;
  industry: string;
  accountingSoftware: InvoiceAccountingSoftware;
  defaultExportFormat: InvoiceExportFormat;
  createdAt: string;
  updatedAt: string;
}
