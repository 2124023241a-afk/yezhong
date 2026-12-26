// 全ボードバックアップで共有する、ブラウザに依存しない復元判定。

import type { SourceDocumentBackup } from "./invoice/backup";

export type BackupVersion = 1 | 2 | 3;
export type BackupBoard = "invoice" | "construction" | "care" | "logistics" | "retail";

export interface BackupSnapshot {
  version: BackupVersion;
  exportedAt: string;
  invoice: Record<string, unknown>;
  construction: Record<string, unknown>;
  care: Record<string, unknown>;
  logistics: Record<string, unknown>;
  retail: Record<string, unknown>;
}

export interface BackupSummary {
  version: BackupVersion;
  exportedAt: string;
  totalRecords: number;
  boards: Record<BackupBoard, number>;
  fields: Record<BackupBoard, Record<string, number>>;
  sourceDocumentCount: number;
  sourceDocumentBytes: number;
  warnings: string[];
}

export type BackupInspection =
  | { ok: true; snapshot: BackupSnapshot; summary: BackupSummary; issues: [] }
  | { ok: false; snapshot: null; summary: BackupSummary | null; issues: string[] };

const BOARD_FIELDS: Record<BackupBoard, readonly string[]> = {
  invoice: ["items", "batches", "clients", "templates", "corrections", "issuerMaster"],
  construction: ["projects", "photos", "logs", "phases", "inspections"],
  care: ["clients", "records", "checks"],
  logistics: ["vehicles", "trips"],
  retail: ["expenses"],
};

const EXTENDED_FIELDS: Partial<Record<BackupBoard, readonly string[]>> = {
  construction: ["costs"],
  care: ["billingDocuments"],
  retail: ["revenues"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decodedBase64Bytes(value: string): number | null {
  if (value === "") return 0;
  if (value.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return null;
  }
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return (value.length / 4) * 3 - padding;
}

export function inspectSourceDocuments(raw: unknown): {
  documents: SourceDocumentBackup[];
  bytes: number;
  issues: string[];
} {
  if (raw === undefined) return { documents: [], bytes: 0, issues: [] };
  if (!Array.isArray(raw)) {
    return { documents: [], bytes: 0, issues: ["原票データが配列ではありません"] };
  }
  const documents: SourceDocumentBackup[] = [];
  const issues: string[] = [];
  const ids = new Set<string>();
  raw.forEach((entry, index) => {
    if (!isRecord(entry)) {
      issues.push(`原票 #${index + 1} の形式が不正です`);
      return;
    }
    const itemId = entry.itemId;
    const name = entry.name;
    const type = entry.type;
    const size = entry.size;
    const lastModified = entry.lastModified;
    const dataBase64 = entry.dataBase64;
    if (typeof itemId !== "string" || !itemId || typeof name !== "string" || !name) {
      issues.push(`原票 #${index + 1} の識別情報が不正です`);
      return;
    }
    if (ids.has(itemId)) {
      issues.push(`原票 ${itemId} が重複しています`);
      return;
    }
    if (typeof size !== "number" || !Number.isFinite(size) || size < 0) {
      issues.push(`原票 ${itemId} のサイズが不正です`);
      return;
    }
    if (typeof type !== "string" || typeof lastModified !== "number" || !Number.isFinite(lastModified)) {
      issues.push(`原票 ${itemId} のメタデータが不正です`);
      return;
    }
    if (typeof dataBase64 !== "string") {
      issues.push(`原票 ${itemId} のデータがありません`);
      return;
    }
    const decodedBytes = decodedBase64Bytes(dataBase64);
    if (decodedBytes === null || decodedBytes !== size) {
      issues.push(`原票 ${itemId} のデータサイズが一致しません`);
      return;
    }
    ids.add(itemId);
    documents.push({ itemId, name, type, size, lastModified, dataBase64 });
  });
  return {
    documents,
    bytes: documents.reduce((total, document) => total + document.size, 0),
    issues,
  };
}

function readBoardCounts(snapshot: BackupSnapshot): {
  boards: Record<BackupBoard, number>;
  fields: Record<BackupBoard, Record<string, number>>;
} {
  const boards: Record<BackupBoard, number> = { invoice: 0, construction: 0, care: 0, logistics: 0, retail: 0 };
  const fields: Record<BackupBoard, Record<string, number>> = {
    invoice: {}, construction: {}, care: {}, logistics: {}, retail: {},
  };
  for (const board of Object.keys(BOARD_FIELDS) as BackupBoard[]) {
    const section = snapshot[board];
    for (const field of BOARD_FIELDS[board]) {
      const rows = section[field] as unknown[];
      fields[board][field] = rows.length;
      boards[board] += rows.length;
    }
    for (const field of EXTENDED_FIELDS[board] || []) {
      const rows = section[field];
      if (Array.isArray(rows)) {
        fields[board][field] = rows.length;
        boards[board] += rows.length;
      }
    }
  }
  return { boards, fields };
}

function buildWarningList(version: BackupVersion, invoice: Record<string, unknown>): string[] {
  const warnings: string[] = [];
  if (version < 3) warnings.push("旧形式のバックアップです。未収録の拡張データは端末内に残します。");
  if (invoice.sourceDocuments === undefined) warnings.push("このバックアップには原票ファイルが含まれていません。");
  return warnings;
}

export function summarizeBackupSnapshot(snapshot: BackupSnapshot): BackupSummary {
  const { boards, fields } = readBoardCounts(snapshot);
  const source = inspectSourceDocuments(snapshot.invoice.sourceDocuments);
  return {
    version: snapshot.version,
    exportedAt: snapshot.exportedAt,
    totalRecords: Object.values(boards).reduce((total, count) => total + count, 0),
    boards,
    fields,
    sourceDocumentCount: source.documents.length,
    sourceDocumentBytes: source.bytes,
    warnings: buildWarningList(snapshot.version, snapshot.invoice),
  };
}

export function inspectBackupSnapshot(raw: unknown): BackupInspection {
  const issues: string[] = [];
  if (!isRecord(raw)) return { ok: false, snapshot: null, summary: null, issues: ["バックアップの形式が不正です"] };

  const version = raw.version;
  if (version !== 1 && version !== 2 && version !== 3) {
    issues.push("対応していないバックアップバージョンです");
  }
  if (typeof raw.exportedAt !== "string" || !Number.isFinite(Date.parse(raw.exportedAt))) {
    issues.push("作成日時が不正です");
  }

  for (const board of Object.keys(BOARD_FIELDS) as BackupBoard[]) {
    const section = raw[board];
    if (!isRecord(section)) {
      issues.push(`${board} のデータがありません`);
      continue;
    }
    for (const field of [...BOARD_FIELDS[board], ...(EXTENDED_FIELDS[board] || [])]) {
      const value = section[field];
      const required = BOARD_FIELDS[board].includes(field) || version === 3;
      if (value === undefined && !required) continue;
      if (!Array.isArray(value)) issues.push(`${board}.${field} が配列ではありません`);
    }
  }

  const invoice = isRecord(raw.invoice) ? raw.invoice : null;
  if (!invoice || !isRecord(invoice.customCategories)) {
    issues.push("invoice.customCategories が不正です");
  }
  const source = inspectSourceDocuments(invoice?.sourceDocuments);
  issues.push(...source.issues);

  if (issues.length || (version !== 1 && version !== 2 && version !== 3)) {
    return { ok: false, snapshot: null, summary: null, issues };
  }

  const snapshot = raw as unknown as BackupSnapshot;
  return { ok: true, snapshot, summary: summarizeBackupSnapshot(snapshot), issues: [] };
}

export function readBackupArraySnapshot<T>(raw: unknown): T[] | null {
  return Array.isArray(raw) ? (raw as T[]) : null;
}
