// 各ボード共通の「書類を撮影して入力」ヘルパー。
// 会計ボードの OCR＋抽出エンジンを再利用し、発行元・日付・金額を返す。

import { ocrFileDetailed } from "../utils/converters";
import { extractFields } from "./invoice/extractors";
import type { FieldPosition, InvoiceFieldKey, InvoiceFields } from "./invoice/types";

export interface BoardOcrResult {
  text: string;
  clientName: string;
  date: string;
  amount: number;
  notes: string;
  /** 会計ボードと同じ抽出器が返した全項目。業種側は根拠がある項目だけを使う。 */
  fields: InvoiceFields;
  confidence: Record<InvoiceFieldKey, number>;
  sourcePositions: Partial<Record<InvoiceFieldKey, FieldPosition>>;
}

export async function ocrBoardDocument(file: File): Promise<BoardOcrResult> {
  const res = await ocrFileDetailed(file);
  const extracted = extractFields(res.lines, res.pageWidth, res.pageHeight);
  const fields = extracted.fields;
  const amount = parseInt((fields.amount || fields.total || "").replace(/[^\d]/g, ""), 10) || 0;
  return {
    text: res.text,
    clientName: fields.issuer || "",
    date: fields.issueDate || "",
    amount,
    notes: fields.notes || "",
    fields,
    confidence: extracted.confidence,
    sourcePositions: extracted.sourcePositions,
  };
}
