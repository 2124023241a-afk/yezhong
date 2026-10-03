// 全ボード（会計・建設・介護・物流・小売）をまとめて暗号化バックアップ/復元する。
// 暗号化は既存の AES-GCM + PBKDF2 を再利用。キーは端末内のみ。

import { encryptBackupJson, decryptBackupJson, isEncryptedBackup, type EncryptedBackupPayload } from "./invoice/backupCrypto";
import {
  loadInvoiceItemsAsync, loadInvoiceBatchesAsync, loadInvoiceClientsAsync, loadInvoiceTemplatesAsync,
  loadCorrectionsAsync, loadIssuerMasterAsync, loadCustomCategoryMapAsync,
  saveInvoiceItemsAsync, saveInvoiceBatchesAsync, saveInvoiceClientsAsync, saveInvoiceTemplatesAsync,
  saveCorrectionsAsync, saveIssuerMasterAsync, saveCustomCategoryMapAsync,
} from "./invoice/localDbAsync";
import {
  loadProjectsAsync, loadPhotosAsync, loadLogsAsync, loadPhasesAsync, loadInspectionsAsync,
  saveProjectsAsync, savePhotosAsync, saveLogsAsync, savePhasesAsync, saveInspectionsAsync,
} from "./construction/storage";
import { loadClientsAsync, loadRecordsAsync, loadChecksAsync, saveClientsAsync, saveRecordsAsync, saveChecksAsync } from "./care/storage";
import { loadVehiclesAsync, loadTripsAsync, saveVehiclesAsync, saveTripsAsync } from "./logistics/storage";
import { loadExpensesAsync, saveExpensesAsync } from "./retail/storage";
import type { SourceDocumentBackup } from "./invoice/backup";
import { collectSourceDocumentBackups, sourceDocumentBackupToFile } from "./invoice/sourceFileArchive";
import { loadSourceFilesAsync, saveSourceFileAsync } from "./invoice/sourceFileStore";

export const LAST_BACKUP_KEY = "ft-last-backup";
export const BACKUP_REMIND_DAYS = 14;

export interface AllBackup {
  version: 1 | 2;
  exportedAt: string;
  invoice: Record<string, unknown>;
  construction: Record<string, unknown>;
  care: Record<string, unknown>;
  logistics: Record<string, unknown>;
  retail: Record<string, unknown>;
}

const ALL_BACKUP_VERSION = 2;

export interface CollectAllBackupOptions {
  // 原票は容量が大きいため、軽量な同期（API 連携など）では除外できる。
  includeSourceDocuments?: boolean;
}

export async function collectAllBackup(options: CollectAllBackupOptions = {}): Promise<AllBackup> {
  const includeSourceDocuments = options.includeSourceDocuments !== false;
  const [invoiceItems, invoiceBatches, invoiceClients, invoiceTemplates, corrections, issuerMaster, customCategories,
    constructionProjects, constructionPhotos, constructionLogs, constructionPhases, constructionInspections,
    careClients, careRecords, careChecks,
    logisticsVehicles, logisticsTrips,
    retailExpenses] = await Promise.all([
    loadInvoiceItemsAsync(), loadInvoiceBatchesAsync(), loadInvoiceClientsAsync(), loadInvoiceTemplatesAsync(),
    loadCorrectionsAsync(), loadIssuerMasterAsync(), loadCustomCategoryMapAsync(),
    loadProjectsAsync(), loadPhotosAsync(), loadLogsAsync(), loadPhasesAsync(), loadInspectionsAsync(),
    loadClientsAsync(), loadRecordsAsync(), loadChecksAsync(),
    loadVehiclesAsync(), loadTripsAsync(),
    loadExpensesAsync(),
  ]);
  const sourceDocuments = includeSourceDocuments
    ? await loadSourceFilesAsync().catch((err) => {
      console.error("source document collect failed", err);
      return new Map<string, File>();
    }).then((sourceFiles) => collectSourceDocumentBackups(invoiceItems, sourceFiles))
    : [];
  return {
    version: ALL_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    invoice: {
      items: invoiceItems, batches: invoiceBatches, clients: invoiceClients, templates: invoiceTemplates,
      corrections, issuerMaster, customCategories,
      // 原票は復元時に itemId で紐付けるため、invoice 側にも参照を残す。
      sourceDocuments: sourceDocuments.length ? sourceDocuments : undefined,
    },
    construction: { projects: constructionProjects, photos: constructionPhotos, logs: constructionLogs, phases: constructionPhases, inspections: constructionInspections },
    care: { clients: careClients, records: careRecords, checks: careChecks },
    logistics: { vehicles: logisticsVehicles, trips: logisticsTrips },
    retail: { expenses: retailExpenses },
  };
}

export async function backupAllEncrypted(password: string): Promise<void> {
  const data = await collectAllBackup();
  const json = JSON.stringify(data);
  const encrypted = await encryptBackupJson(json, password);
  const blob = new Blob([JSON.stringify(encrypted)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `業種AI全ボードバックアップ-${new Date().toISOString().slice(0, 10)}.enc.json`;
  a.click();
  URL.revokeObjectURL(url);
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
  } catch {}
}

function sanitizeArraySafe<T>(raw: unknown): T[] {
  return Array.isArray(raw) ? (raw as T[]) : [];
}

function sanitizeSourceDocuments(raw: unknown): SourceDocumentBackup[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const doc = entry as Partial<SourceDocumentBackup>;
    if (
      typeof doc.itemId !== "string" || !doc.itemId ||
      typeof doc.name !== "string" ||
      typeof doc.dataBase64 !== "string" ||
      typeof doc.size !== "number" || !Number.isFinite(doc.size) || doc.size < 0
    ) {
      return [];
    }
    return [{
      itemId: doc.itemId,
      name: doc.name,
      type: typeof doc.type === "string" ? doc.type : "",
      size: doc.size,
      lastModified: typeof doc.lastModified === "number" && Number.isFinite(doc.lastModified) ? doc.lastModified : 0,
      dataBase64: doc.dataBase64,
    }];
  });
}

export async function restoreAllFromPayload(payload: EncryptedBackupPayload, password: string): Promise<boolean> {
  const json = await decryptBackupJson(payload, password);
  if (!json) throw new Error("パスワードが違うか、ファイルが壊れています");
  const parsed = JSON.parse(json) as AllBackup;
  const inv = parsed.invoice as Record<string, unknown>;
  // v1 のバックアップには原票が含まれないため、空配列として扱い既存データを壊さない。
  const sourceDocuments = sanitizeSourceDocuments(inv.sourceDocuments);
  await Promise.all([
    saveInvoiceItemsAsync(sanitizeArraySafe(inv.items)),
    saveInvoiceBatchesAsync(sanitizeArraySafe(inv.batches)),
    saveInvoiceClientsAsync(sanitizeArraySafe(inv.clients)),
    saveInvoiceTemplatesAsync(sanitizeArraySafe(inv.templates)),
    saveCorrectionsAsync(sanitizeArraySafe(inv.corrections)),
    saveIssuerMasterAsync(sanitizeArraySafe(inv.issuerMaster)),
    saveCustomCategoryMapAsync((inv.customCategories as Record<string, string[]>) || {}),
  ]);
  // 原票は itemId 単位で上書き保存する。壊れた base64 はスキップし、他の原票の復元を止めない。
  await Promise.all(sourceDocuments.map(async (document) => {
    try {
      await saveSourceFileAsync(document.itemId, sourceDocumentBackupToFile(document));
    } catch (err) {
      console.error("source document restore failed", document.itemId, err);
    }
  }));
  const con = parsed.construction as Record<string, unknown>;
  await Promise.all([
    saveProjectsAsync(sanitizeArraySafe(con.projects)),
    savePhotosAsync(sanitizeArraySafe(con.photos)),
    saveLogsAsync(sanitizeArraySafe(con.logs)),
    savePhasesAsync(sanitizeArraySafe(con.phases)),
    saveInspectionsAsync(sanitizeArraySafe(con.inspections)),
  ]);
  const care = parsed.care as Record<string, unknown>;
  await Promise.all([
    saveClientsAsync(sanitizeArraySafe(care.clients)),
    saveRecordsAsync(sanitizeArraySafe(care.records)),
    saveChecksAsync(sanitizeArraySafe(care.checks)),
  ]);
  const log = parsed.logistics as Record<string, unknown>;
  await Promise.all([
    saveVehiclesAsync(sanitizeArraySafe(log.vehicles)),
    saveTripsAsync(sanitizeArraySafe(log.trips)),
  ]);
  const ret = parsed.retail as Record<string, unknown>;
  await saveExpensesAsync(sanitizeArraySafe(ret.expenses));
  return true;
}

export async function restoreAllFromEncrypted(file: File, password: string): Promise<boolean> {
  const text = await file.text();
  const payload = JSON.parse(text) as unknown;
  if (!isEncryptedBackup(payload)) throw new Error("不正なバックアップファイルです");
  return restoreAllFromPayload(payload, password);
}

export function lastBackupAt(): number {
  try {
    return parseInt(localStorage.getItem(LAST_BACKUP_KEY) || "0", 10) || 0;
  } catch {
    return 0;
  }
}

export function backupDue(): boolean {
  const last = lastBackupAt();
  if (!last) return true;
  return Date.now() - last > BACKUP_REMIND_DAYS * 24 * 60 * 60 * 1000;
}
