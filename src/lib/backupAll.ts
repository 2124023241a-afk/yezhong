// 全ボード（会計・建設・介護・物流・小売）をまとめて暗号化バックアップ/復元する。
// 暗号化は既存の AES-GCM + PBKDF2 を再利用。キーは端末内のみ。

import { encryptBackupJson, decryptBackupJson, isEncryptedBackup } from "./invoice/backupCrypto";
import {
  loadInvoiceItemsAsync, loadInvoiceBatchesAsync, loadInvoiceClientsAsync, loadInvoiceTemplatesAsync,
  loadCorrectionsAsync, loadIssuerMasterAsync, loadCustomCategoryMapAsync,
  saveInvoiceItemsAsync, saveInvoiceBatchesAsync, saveInvoiceClientsAsync, saveInvoiceTemplatesAsync,
  saveCorrectionsAsync, saveIssuerMasterAsync, saveCustomCategoryMapAsync,
} from "./invoice/localDbAsync";
import {
  loadProjectsAsync, loadPhotosAsync, loadLogsAsync, loadPhasesAsync, loadInspectionsAsync,
  loadCostsAsync, saveProjectsAsync, savePhotosAsync, saveLogsAsync, savePhasesAsync, saveInspectionsAsync,
  saveCostsAsync,
} from "./construction/storage";
import type { ConstructionCostDocument } from "./construction/types";
import {
  loadClientsAsync, loadRecordsAsync, loadChecksAsync, loadBillingDocumentsAsync,
  saveClientsAsync, saveRecordsAsync, saveChecksAsync, saveBillingDocumentsAsync,
} from "./care/storage";
import type { CareBillingDocument } from "./care/types";
import { loadVehiclesAsync, loadTripsAsync, saveVehiclesAsync, saveTripsAsync } from "./logistics/storage";
import { loadExpensesAsync, loadRevenuesAsync, saveExpensesAsync, saveRevenuesAsync } from "./retail/storage";
import type { RetailRevenue } from "./retail/types";
import type { SourceDocumentBackup } from "./invoice/backup";
import {
  collectAllSourceDocumentBackups,
  collectSourceDocumentBackups,
  sourceDocumentBackupToFile,
} from "./invoice/sourceFileArchive";
import { deleteSourceFilesAsync, loadSourceFilesAsync, saveSourceFileAsync } from "./invoice/sourceFileStore";
import {
  inspectBackupSnapshot,
  readBackupArraySnapshot,
  summarizeBackupSnapshot,
  type BackupInspection,
  type BackupSnapshot,
  type BackupSummary,
} from "./backupAllCore";

export const LAST_BACKUP_KEY = "ft-last-backup";
export const BACKUP_REMIND_DAYS = 14;

export type AllBackup = BackupSnapshot;

export type RestorePhase = "input" | "decrypt" | "validate" | "snapshot" | "write";

export interface RestoreResult {
  snapshot: BackupSnapshot;
  summary: BackupSummary;
  safeSnapshotRecords: number;
}

export class BackupRestoreError extends Error {
  readonly phase: RestorePhase;
  readonly issues: string[];
  readonly rollbackAttempted: boolean;
  readonly rollbackOk: boolean | null;

  constructor(
    phase: RestorePhase,
    issues: string[],
    rollbackAttempted = false,
    rollbackOk: boolean | null = null,
  ) {
    super(issues[0] || "復元に失敗しました");
    this.name = "BackupRestoreError";
    this.phase = phase;
    this.issues = issues;
    this.rollbackAttempted = rollbackAttempted;
    this.rollbackOk = rollbackOk;
  }
}

export const ALL_BACKUP_VERSION = 3;

export interface CollectAllBackupOptions {
  // 原票は容量が大きいため、軽量な同期（API 連携など）では除外できる。
  includeSourceDocuments?: boolean;
  // v3 で追加した建設原価・介護請求資料・小売売上は、API 同期では送らない。
  includeExtendedBoardData?: boolean;
}

export async function collectAllBackup(options: CollectAllBackupOptions = {}): Promise<AllBackup> {
  const includeSourceDocuments = options.includeSourceDocuments !== false;
  const includeExtendedBoardData = options.includeExtendedBoardData !== false;
  const [invoiceItems, invoiceBatches, invoiceClients, invoiceTemplates, corrections, issuerMaster, customCategories,
    constructionProjects, constructionPhotos, constructionLogs, constructionPhases, constructionInspections, constructionCosts,
    careClients, careRecords, careChecks, careBillingDocuments,
    logisticsVehicles, logisticsTrips,
    retailExpenses, retailRevenues] = await Promise.all([
    loadInvoiceItemsAsync(), loadInvoiceBatchesAsync(), loadInvoiceClientsAsync(), loadInvoiceTemplatesAsync(),
    loadCorrectionsAsync(), loadIssuerMasterAsync(), loadCustomCategoryMapAsync(),
    loadProjectsAsync(), loadPhotosAsync(), loadLogsAsync(), loadPhasesAsync(), loadInspectionsAsync(), loadCostsAsync(),
    loadClientsAsync(), loadRecordsAsync(), loadChecksAsync(), loadBillingDocumentsAsync(),
    loadVehiclesAsync(), loadTripsAsync(),
    loadExpensesAsync(), loadRevenuesAsync(),
  ]);
  let sourceDocuments: SourceDocumentBackup[] = [];
  if (includeSourceDocuments) {
    try {
      const sourceFiles = await loadSourceFilesAsync();
      sourceDocuments = await collectSourceDocumentBackups(invoiceItems, sourceFiles);
    } catch (err) {
      throw new Error(
        `原票ファイルを読み込めないため、バックアップを中止しました。${err instanceof Error ? ` (${err.message})` : ""}`,
      );
    }
  }
  return {
    version: ALL_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    invoice: {
      items: invoiceItems, batches: invoiceBatches, clients: invoiceClients, templates: invoiceTemplates,
      corrections, issuerMaster, customCategories,
      // 原票は復元時に itemId で紐付けるため、invoice 側にも参照を残す。
      sourceDocuments: sourceDocuments.length ? sourceDocuments : undefined,
    },
    construction: {
      projects: constructionProjects, photos: constructionPhotos, logs: constructionLogs,
      phases: constructionPhases, inspections: constructionInspections,
      ...(includeExtendedBoardData ? { costs: constructionCosts } : {}),
    },
    care: {
      clients: careClients, records: careRecords, checks: careChecks,
      ...(includeExtendedBoardData ? { billingDocuments: careBillingDocuments } : {}),
    },
    logistics: { vehicles: logisticsVehicles, trips: logisticsTrips },
    retail: {
      expenses: retailExpenses,
      ...(includeExtendedBoardData ? { revenues: retailRevenues } : {}),
    },
  };
}

export async function backupAllEncrypted(password: string): Promise<void> {
  const data = await collectAllBackup();
  const inspection = inspectBackupSnapshot(data);
  if (!inspection.ok) throw new Error(`バックアップを検証できません: ${inspection.issues.join(" / ")}`);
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

function invalidInspection(issues: string[]): BackupInspection {
  return { ok: false, snapshot: null, summary: null, issues };
}

async function inspectPayload(payload: unknown, password: string): Promise<BackupInspection> {
  if (!isEncryptedBackup(payload)) return invalidInspection(["不正なバックアップファイルです"]);
  const json = await decryptBackupJson(payload, password);
  if (!json) return invalidInspection(["パスワードが違うか、ファイルが壊れています"]);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return invalidInspection(["バックアップの内容を読み取れません"]);
  }
  return inspectBackupSnapshot(parsed);
}

export async function inspectEncryptedBackup(file: File, password: string): Promise<BackupInspection> {
  let payload: unknown;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    return invalidInspection(["バックアップファイルの形式が不正です"]);
  }
  return inspectPayload(payload, password);
}

async function writeSnapshot(snapshot: BackupSnapshot): Promise<void> {
  const inv = snapshot.invoice;
  const sourceDocuments = Array.isArray(inv.sourceDocuments) ? inv.sourceDocuments as SourceDocumentBackup[] : [];
  await Promise.all([
    saveInvoiceItemsAsync(sanitizeArraySafe(inv.items)),
    saveInvoiceBatchesAsync(sanitizeArraySafe(inv.batches)),
    saveInvoiceClientsAsync(sanitizeArraySafe(inv.clients)),
    saveInvoiceTemplatesAsync(sanitizeArraySafe(inv.templates)),
    saveCorrectionsAsync(sanitizeArraySafe(inv.corrections)),
    saveIssuerMasterAsync(sanitizeArraySafe(inv.issuerMaster)),
    saveCustomCategoryMapAsync((inv.customCategories as Record<string, string[]>) || {}),
  ]);
  await Promise.all(sourceDocuments.map((document) => saveSourceFileAsync(document.itemId, sourceDocumentBackupToFile(document))));

  const con = snapshot.construction;
  const costs = readBackupArraySnapshot<ConstructionCostDocument>(con.costs);
  await Promise.all([
    saveProjectsAsync(sanitizeArraySafe(con.projects)),
    savePhotosAsync(sanitizeArraySafe(con.photos)),
    saveLogsAsync(sanitizeArraySafe(con.logs)),
    savePhasesAsync(sanitizeArraySafe(con.phases)),
    saveInspectionsAsync(sanitizeArraySafe(con.inspections)),
    // v2 以前には無い項目なので、未収録・破損時は端末内の既存データを残す。
    ...(costs ? [saveCostsAsync(costs)] : []),
  ]);
  const care = snapshot.care;
  const billingDocuments = readBackupArraySnapshot<CareBillingDocument>(care.billingDocuments);
  await Promise.all([
    saveClientsAsync(sanitizeArraySafe(care.clients)),
    saveRecordsAsync(sanitizeArraySafe(care.records)),
    saveChecksAsync(sanitizeArraySafe(care.checks)),
    ...(billingDocuments ? [saveBillingDocumentsAsync(billingDocuments)] : []),
  ]);
  const log = snapshot.logistics;
  await Promise.all([
    saveVehiclesAsync(sanitizeArraySafe(log.vehicles)),
    saveTripsAsync(sanitizeArraySafe(log.trips)),
  ]);
  const ret = snapshot.retail;
  const revenues = readBackupArraySnapshot<RetailRevenue>(ret.revenues);
  await Promise.all([
    saveExpensesAsync(sanitizeArraySafe(ret.expenses)),
    ...(revenues ? [saveRevenuesAsync(revenues)] : []),
  ]);
}

interface SafeSnapshot {
  snapshot: BackupSnapshot;
  sourceFileIds: Set<string>;
  totalRecords: number;
}

async function captureSafeSnapshot(): Promise<SafeSnapshot> {
  const [snapshot, sourceFiles] = await Promise.all([
    collectAllBackup({ includeSourceDocuments: false }),
    loadSourceFilesAsync(),
  ]);
  const sourceDocuments = await collectAllSourceDocumentBackups(sourceFiles);
  const rollbackSnapshot: BackupSnapshot = {
    ...snapshot,
    invoice: {
      ...snapshot.invoice,
      sourceDocuments: sourceDocuments.length ? sourceDocuments : undefined,
    },
  };
  return {
    snapshot: rollbackSnapshot,
    sourceFileIds: new Set(sourceFiles.keys()),
    totalRecords: summarizeBackupSnapshot(rollbackSnapshot).totalRecords,
  };
}

async function rollbackTo(safe: SafeSnapshot): Promise<void> {
  await writeSnapshot(safe.snapshot);
  const currentFiles = await loadSourceFilesAsync();
  const extraIds = [...currentFiles.keys()].filter((id) => !safe.sourceFileIds.has(id));
  await deleteSourceFilesAsync(extraIds);
}

export async function restoreAllFromPayload(payload: unknown, password: string): Promise<RestoreResult> {
  const inspection = await inspectPayload(payload, password);
  if (!inspection.ok) throw new BackupRestoreError("validate", inspection.issues);

  let safe: SafeSnapshot;
  try {
    safe = await captureSafeSnapshot();
  } catch (err) {
    throw new BackupRestoreError("snapshot", [
      `安全スナップショットを作成できないため復元を中止しました。${err instanceof Error ? ` (${err.message})` : ""}`,
    ]);
  }

  try {
    await writeSnapshot(inspection.snapshot);
  } catch (err) {
    let rollbackOk = false;
    try {
      await rollbackTo(safe);
      rollbackOk = true;
    } catch (rollbackError) {
      console.error("restore rollback failed", rollbackError);
    }
    throw new BackupRestoreError("write", [
      `書込み中にエラーが発生しました。${err instanceof Error ? ` (${err.message})` : ""}`,
      rollbackOk ? "復元前のデータへ戻しました。" : "自動ロールバックにも失敗しました。バックアップを保持してください。",
    ], true, rollbackOk);
  }

  return {
    snapshot: inspection.snapshot,
    summary: inspection.summary,
    safeSnapshotRecords: safe.totalRecords,
  };
}

export async function restoreAllFromEncrypted(file: File, password: string): Promise<RestoreResult> {
  let payload: unknown;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    throw new BackupRestoreError("input", ["バックアップファイルの形式が不正です"]);
  }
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
