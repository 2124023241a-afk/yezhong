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

export const LAST_BACKUP_KEY = "ft-last-backup";
export const BACKUP_REMIND_DAYS = 14;

export interface AllBackup {
  version: 1;
  exportedAt: string;
  invoice: Record<string, unknown>;
  construction: Record<string, unknown>;
  care: Record<string, unknown>;
  logistics: Record<string, unknown>;
  retail: Record<string, unknown>;
}

export async function collectAllBackup(): Promise<AllBackup> {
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
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    invoice: { items: invoiceItems, batches: invoiceBatches, clients: invoiceClients, templates: invoiceTemplates, corrections, issuerMaster, customCategories },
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

export async function restoreAllFromPayload(payload: EncryptedBackupPayload, password: string): Promise<boolean> {
  const json = await decryptBackupJson(payload, password);
  if (!json) throw new Error("パスワードが違うか、ファイルが壊れています");
  const parsed = JSON.parse(json) as AllBackup;
  const inv = parsed.invoice as Record<string, unknown>;
  await Promise.all([
    saveInvoiceItemsAsync(sanitizeArraySafe(inv.items)),
    saveInvoiceBatchesAsync(sanitizeArraySafe(inv.batches)),
    saveInvoiceClientsAsync(sanitizeArraySafe(inv.clients)),
    saveInvoiceTemplatesAsync(sanitizeArraySafe(inv.templates)),
    saveCorrectionsAsync(sanitizeArraySafe(inv.corrections)),
    saveIssuerMasterAsync(sanitizeArraySafe(inv.issuerMaster)),
    saveCustomCategoryMapAsync((inv.customCategories as Record<string, string[]>) || {}),
  ]);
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