// 監査証跡（SHA-256 ハッシュチェーン）。
// 各取引（InvoiceItem）の内容変更をハッシュで連鎖させ、改ざん防止の
// 代替措置（電子帳簿保存法・JIIMA 認証の要件）に対応する。

import type { InvoiceItem } from "./types";

export interface AuditStamp {
  hash: string;
  prevHash: string;
  contentHash: string;
  ts: string;
  op: string;
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function contentOf(item: InvoiceItem): string {
  const { audit: _audit, ...rest } = item;
  return JSON.stringify(rest);
}

// 内容が変わっている場合のみ新しいスタンプを付与する。
export async function stampItem(item: InvoiceItem, op?: string): Promise<InvoiceItem> {
  const content = contentOf(item);
  const contentHash = await sha256(content);
  if (item.audit && item.audit.contentHash === contentHash) {
    return item;
  }
  const prevHash = item.audit?.hash || "";
  const hash = await sha256(content + "|" + prevHash);
  return {
    ...item,
    audit: {
      hash,
      prevHash,
      contentHash,
      ts: new Date().toISOString(),
      op: op || (item.audit ? "update" : "create"),
    },
  };
}

export async function stampItems(items: InvoiceItem[]): Promise<InvoiceItem[]> {
  return Promise.all(items.map((i) => stampItem(i)));
}

// ハッシュの整合性を検証（改ざん検知）。
export async function verifyItemAudit(item: InvoiceItem): Promise<{ valid: boolean; reason?: string }> {
  if (!item.audit) return { valid: false, reason: "no-audit" };
  const content = contentOf(item);
  const contentHash = await sha256(content);
  if (contentHash !== item.audit.contentHash) return { valid: false, reason: "content-mismatch" };
  const hash = await sha256(content + "|" + item.audit.prevHash);
  if (hash !== item.audit.hash) return { valid: false, reason: "hash-mismatch" };
  return { valid: true };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// 監査チェーンの整合性を一括検証（改ざん・欠損の検出）。
export async function verifyAuditIntegrity(items: InvoiceItem[]): Promise<{ valid: number; invalid: number; issues: string[] }> {
  const issues: string[] = [];
  let valid = 0;
  let invalid = 0;
  for (const item of items) {
    const r = await verifyItemAudit(item);
    if (r.valid) {
      valid += 1;
    } else {
      invalid += 1;
      if (r.reason === "no-audit") {
        issues.push(`${item.id}: 監査スタンプなし`);
      } else if (r.reason === "content-mismatch") {
        issues.push(`${item.id}: 内容がハッシュと一致しません（改ざんの可能性）`);
      } else {
        issues.push(`${item.id}: ハッシュチェーン不整合`);
      }
    }
  }
  return { valid, invalid, issues };
}

// 監査証跡CSV（操作履歴の出力）。
export function exportAuditCsv(items: InvoiceItem[]): string {
  const rows = items
    .filter((i) => i.audit)
    .sort((a, b) => (a.audit?.ts || "").localeCompare(b.audit?.ts || ""))
    .map((i) => [
      i.audit?.ts || "",
      i.audit?.op || "",
      i.fields?.issuer || "",
      i.fields?.amount || i.fields?.total || "",
      i.audit?.hash || "",
      i.audit?.prevHash || "",
      i.audit?.contentHash || "",
    ]);
  return [
    ["操作日時", "操作", "発行元", "金額", "ハッシュ", "前ハッシュ", "内容ハッシュ"],
    ...rows,
  ]
    .map((r) => r.map(csvCell).join(","))
    .join("\r\n");
}