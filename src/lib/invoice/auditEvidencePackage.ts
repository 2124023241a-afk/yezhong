import { csvCell, invoiceCsv } from "./csv.ts";
import { exportAuditCsv, type AuditIntegrityResult } from "./auditTrail.ts";
import type { CorrectionLogEntry } from "./localDb.ts";
import { asciiFilename, planSourceDocuments, sha256Hex, type SourceDocumentEntry } from "./sourceDocuments.ts";
import type { InvoiceItem } from "./types.ts";

export const AUDIT_EVIDENCE_SCHEMA_VERSION = 1;

const INCLUDED_STATUSES = new Set(["confirmed", "review"]);

const LIMITATIONS = [
  "本パッケージのハッシュチェーンと SHA256SUMS.txt は、端末内で作成・保存されたデータの整合性確認を補助するものです。",
  "外部タイムスタンプ、第三者認証、JIIMA認証、税務・会計・法律上の証明を提供するものではありません。",
  "原票が missing の書類は、パッケージ利用者が元ファイルを確認・追加する必要があります。",
  "最終的な保存期間、帳簿記載、申告内容の適否は利用者または専門家が確認してください。",
] as const;

export interface AuditEvidenceManifest {
  packageType: "audit-evidence";
  schemaVersion: number;
  generatedAt: string;
  month: string;
  clientName: string;
  operator: string;
  documentCount: number;
  auditEventCount: number;
  correctionCount: number;
  auditIntegrity: AuditIntegrityResult;
  sourceDocuments: {
    included: number;
    missing: number;
    entries: Pick<SourceDocumentEntry, "itemId" | "path" | "hash" | "status">[];
  };
  limitations: string[];
}

export interface AuditEvidencePackageOptions {
  clientName: string;
  month: string;
  items: InvoiceItem[];
  corrections: CorrectionLogEntry[];
  reportPdf: Blob;
  audit: AuditIntegrityResult;
  operator: string;
  sourceFiles?: Map<string, File>;
  generatedAt?: string;
}

export interface AuditEvidencePackageResult {
  bytes: Uint8Array;
  blob: Blob;
  filename: string;
  manifest: AuditEvidenceManifest;
}

export interface AuditEvidencePreview {
  month: string;
  items: InvoiceItem[];
  corrections: CorrectionLogEntry[];
  auditEvents: number;
}

function monthOf(item: InvoiceItem): string {
  return (item.fields?.issueDate || "").slice(0, 7);
}

// 月次監査レポートと監査証跡パッケージで同じ対象範囲を使う。
export function selectAuditEvidenceItems(items: InvoiceItem[], month: string): InvoiceItem[] {
  return items
    .filter(
      (item) =>
        !item.deletedAt &&
        INCLUDED_STATUSES.has(item.status) &&
        monthOf(item) === month
    )
    .sort((a, b) => {
      const date = (a.fields?.issueDate || "").localeCompare(b.fields?.issueDate || "");
      if (date !== 0) return date;
      return (a.fileName || a.id).localeCompare(b.fileName || b.id, "ja");
    });
}

export function auditEvidenceMonths(items: InvoiceItem[]): string[] {
  return [...new Set(items
    .filter((item) => !item.deletedAt && INCLUDED_STATUSES.has(item.status) && monthOf(item))
    .map(monthOf))]
    .sort((a, b) => b.localeCompare(a));
}

export function selectAuditEvidenceCorrections(
  corrections: CorrectionLogEntry[],
  items: InvoiceItem[],
): CorrectionLogEntry[] {
  const ids = new Set(items.map((item) => item.id));
  return corrections
    .filter((entry) => ids.has(entry.itemId))
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function buildAuditEvidencePreview(
  items: InvoiceItem[],
  corrections: CorrectionLogEntry[],
  month: string,
): AuditEvidencePreview {
  const monthItems = selectAuditEvidenceItems(items, month);
  const monthCorrections = selectAuditEvidenceCorrections(corrections, monthItems);
  const auditEvents = countAuditEvents(monthItems);
  return { month, items: monthItems, corrections: monthCorrections, auditEvents };
}

function countAuditEvents(items: InvoiceItem[]): number {
  return items.reduce((count, item) => {
    if (item.auditEvents?.length) return count + item.auditEvents.length;
    return count + (item.audit ? 1 : 0);
  }, 0);
}

function readmeFor(manifest: AuditEvidenceManifest): string {
  const missingLine = manifest.sourceDocuments.missing
    ? `未収録の原票があります。documents/MISSING.txt を確認してください（${manifest.sourceDocuments.missing}件）。`
    : "対象書類の原票はすべて収録されています。";
  return [
    "【監査証跡パッケージ 読込方法】",
    "",
    `顧客: ${manifest.clientName || "未設定"}`,
    `対象月: ${manifest.month}`,
    `生成日時: ${manifest.generatedAt}`,
    `出力者: ${manifest.operator || "未設定"}`,
    "",
    "1. ZIPを任意のフォルダへ展開してください。",
    "2. report.pdf は対象月の月次監査レポートです。",
    "3. audit-events.csv は対象書類の操作履歴とハッシュチェーンです。",
    "4. documents.csv は対象書類の主要項目、corrections.csv は修正履歴です。",
    "5. documents/ には原票と収録索引を格納しています。",
    missingLine,
    "6. manifest.json に対象範囲・検証結果・収録状況を記録しています。",
    "7. SHA256SUMS.txt で、このパッケージ内のファイル完全性を確認できます。",
    "",
    "PowerShell: Get-FileHash <ファイル名> -Algorithm SHA256",
    "macOS/Linux: sha256sum -c SHA256SUMS.txt",
    "",
    "【重要な制約】",
    ...LIMITATIONS,
  ].join("\r\n");
}

function correctionsCsv(items: InvoiceItem[], corrections: CorrectionLogEntry[]): string {
  const names = new Map(items.map((item) => [item.id, item.fileName || item.id]));
  const rows = corrections.map((entry) => [
    entry.at,
    entry.id,
    entry.itemId,
    names.get(entry.itemId) || "",
    entry.field,
    entry.from,
    entry.to,
  ]);
  return [
    ["修正日時", "修正ID", "文書ID", "ファイル名", "項目", "修正前", "修正後"],
    ...rows,
  ].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function toManifestEntries(entries: SourceDocumentEntry[]): AuditEvidenceManifest["sourceDocuments"]["entries"] {
  return entries.map(({ itemId, path, hash, status }) => ({ itemId, path, hash, status }));
}

export async function createAuditEvidencePackage(
  options: AuditEvidencePackageOptions,
): Promise<AuditEvidencePackageResult> {
  const { default: JSZip } = await import("jszip");
  const generatedAt = options.generatedAt || new Date().toISOString();
  const monthItems = selectAuditEvidenceItems(options.items, options.month);
  const monthCorrections = selectAuditEvidenceCorrections(options.corrections, monthItems);
  const sourcePlan = await planSourceDocuments(monthItems, options.sourceFiles);
  const included = sourcePlan.entries.filter((entry) => entry.status === "included").length;
  const missing = sourcePlan.entries.length - included;

  const manifest: AuditEvidenceManifest = {
    packageType: "audit-evidence",
    schemaVersion: AUDIT_EVIDENCE_SCHEMA_VERSION,
    generatedAt,
    month: options.month,
    clientName: options.clientName,
    operator: options.operator,
    documentCount: monthItems.length,
    auditEventCount: countAuditEvents(monthItems),
    correctionCount: monthCorrections.length,
    auditIntegrity: options.audit,
    sourceDocuments: {
      included,
      missing,
      entries: toManifestEntries(sourcePlan.entries),
    },
    limitations: [...LIMITATIONS],
  };

  const zip = new JSZip();
  const documents = zip.folder("documents");
  const hashes = new Map<string, string>();
  const addText = async (path: string, content: string) => {
    zip.file(path, content);
    hashes.set(path, await sha256Hex(content));
  };
  const addBlob = async (path: string, content: Blob) => {
    const bytes = await content.arrayBuffer();
    zip.file(path, bytes);
    hashes.set(path, await sha256Hex(bytes));
  };

  await addText("README.txt", readmeFor(manifest));
  await addText("manifest.json", JSON.stringify(manifest, null, 2));
  await addBlob("report.pdf", options.reportPdf);
  await addText("audit-events.csv", exportAuditCsv(monthItems));
  await addText("documents.csv", invoiceCsv(monthItems));
  await addText("corrections.csv", correctionsCsv(monthItems, monthCorrections));

  const documentsReadme = sourcePlan.missingReport
    ? "このパッケージで取得できなかった原票があります。MISSING.txt を確認してください。"
    : "対象書類の原票はすべて収録されています。";
  await addText("documents/README.txt", documentsReadme);
  await addText("documents/documents-index.csv", sourcePlan.indexCsv);
  if (sourcePlan.missingReport) {
    await addText("documents/MISSING.txt", sourcePlan.missingReport);
  }
  for (const entry of sourcePlan.entries) {
    if (!entry.file || !entry.path) continue;
    const path = entry.path;
    documents?.file(path.replace(/^documents\//, ""), await entry.file.arrayBuffer());
    hashes.set(path, entry.hash);
  }

  const sums = [...hashes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, hash]) => {
      if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error(`invalid hash for ${path}`);
      return `${hash}  ${path}`;
    })
    .join("\r\n") + "\r\n";
  zip.file("SHA256SUMS.txt", sums);

  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const filename = `audit-evidence-${options.month}-${asciiFilename(options.clientName || "client")}.zip`;
  return {
    bytes,
    blob: new Blob([copy.buffer], { type: "application/zip" }),
    filename,
    manifest,
  };
}
