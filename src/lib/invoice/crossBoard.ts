// 各ボード → 会計台账への連携（跨板块データの一元化）。
// 会計ボードのデフォルト顧客に取引として書き込み、OCR台账に合流させる。

import { EMPTY_INVOICE_FIELDS } from "./extractors";
import { DEFAULT_CLIENT_ID } from "./localDb";
import { suggestJournal } from "./journals";
import type { InvoiceBatch, InvoiceItem } from "./types";
import { stampItem } from "./auditTrail";
import {
  loadInvoiceBatchesAsync,
  loadInvoiceItemsAsync,
  saveInvoiceBatchesAsync,
  saveInvoiceItemsAsync,
} from "./localDbAsync";

export interface BoardLedgerEntry {
  clientName: string;
  date: string;
  amount: number;
  direction: "income" | "expense";
  memo: string;
  source: string;
}

export function newXid(prefix: string): string {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
}

export async function pushToLedger(e: BoardLedgerEntry): Promise<void> {
  const now = new Date().toISOString();
  const batchId = newXid("xb");
  const itemId = newXid("xi");
  const confidence = Object.fromEntries(
    Object.keys(EMPTY_INVOICE_FIELDS).map((key) => [key, 0])
  ) as Record<keyof typeof EMPTY_INVOICE_FIELDS, number>;
  const journal = suggestJournal({ direction: e.direction, amount: e.amount, notes: e.memo });
  const fields = {
    ...EMPTY_INVOICE_FIELDS,
    issuer: e.clientName,
    issueDate: e.date,
    subtotal: String(e.amount),
    total: String(e.amount),
    amount: String(e.amount),
    notes: `${e.memo}（${e.source}）`,
    category: journal.debit,
    direction: e.direction,
  };
  const batch: InvoiceBatch = {
    id: batchId,
    name: `[${e.source}] ${e.memo}`,
    clientId: DEFAULT_CLIENT_ID,
    status: "done",
    createdAt: now,
    updatedAt: now,
    itemIds: [itemId],
  };
  const item: InvoiceItem = {
    id: itemId,
    batchId,
    clientId: DEFAULT_CLIENT_ID,
    fileName: `[${e.source}] ${e.clientName} ${e.date}`,
    fileType: "image",
    status: "confirmed",
    ocrText: "",
    fields,
    confidence,
  };
  // 他ボードからの取込も監査チェーンの起点として記録する（算出不可の環境では素のまま保存）。
  const auditedItem = await stampItem(item, "board-sync").catch(() => item);
  const [items, batches] = await Promise.all([loadInvoiceItemsAsync(), loadInvoiceBatchesAsync()]);
  await Promise.all([
    saveInvoiceItemsAsync([auditedItem, ...items]),
    saveInvoiceBatchesAsync([batch, ...batches]),
  ]);
}
