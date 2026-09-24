// 原票（PDF/画像）の収録計画。
// 電子帳簿保存パック（ZIP）へ書き込む前に、どの原票を収録できたか・
// その SHA-256 は何か・どれが欠けているかを確定させる。

import type { InvoiceItem } from "./types";
import { csvCell } from "./csv.ts";

export function asciiFilename(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "export";
}

export async function sha256Hex(data: string | ArrayBuffer): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function csvRow(cells: string[]): string {
  return cells.map(csvCell).join(",");
}

export interface SourceDocumentEntry {
  itemId: string;
  /** ZIP 内パス。未収録の場合は空文字。 */
  path: string;
  /** 収録時は実ファイルから算出したハッシュ、未収録時は取込時に記録したハッシュ。 */
  hash: string;
  status: "included" | "missing";
  file?: File;
}

export interface SourceDocumentPlan {
  entries: SourceDocumentEntry[];
  indexCsv: string;
  /** 未収録の原票がある場合のみ内容が入る（MISSING.txt 用）。 */
  missingReport: string;
}

// セッション内に残っている原票のみ収録し、取得できない分は missing として明示する。
export async function planSourceDocuments(
  items: InvoiceItem[],
  sourceFiles?: Map<string, File>,
): Promise<SourceDocumentPlan> {
  const entries: SourceDocumentEntry[] = [];
  const rows: string[][] = [["文書ID", "ファイル名", "SHA-256", "サイズ(bytes)", "MIME", "収録", "パス"]];
  const missingLines: string[] = [];
  for (const item of items) {
    const file = sourceFiles?.get(item.id);
    if (!file) {
      entries.push({ itemId: item.id, path: "", hash: item.sourceFileHash || "", status: "missing" });
      rows.push([
        item.id,
        item.fileName,
        item.sourceFileHash || "",
        item.sourceFileSize ? String(item.sourceFileSize) : "",
        item.sourceFileMime || "",
        "missing",
        "",
      ]);
      missingLines.push(`${item.id}\t${item.fileName}\t${item.fields.issuer || ""}\t${item.fields.issueDate || ""}`);
      continue;
    }
    const path = `documents/${item.id}-${asciiFilename(file.name) || "document"}`;
    const hash = await sha256Hex(await file.arrayBuffer());
    entries.push({ itemId: item.id, path, hash, status: "included", file });
    rows.push([item.id, file.name, hash, String(file.size), file.type || "", "included", path]);
  }
  return {
    entries,
    indexCsv: rows.map(csvRow).join("\r\n"),
    missingReport: missingLines.length
      ? [
          "以下は書き出し時に端末内へ保持されていなかったため、原票ファイルを収録できませんでした。",
          "元の請求書・領収書ファイルを documents/ に追加してください（再アップロード後に書き出すと自動収録されます）。",
          "",
          "文書ID\tファイル名\t発行元\t発行日",
          ...missingLines,
        ].join("\r\n")
      : "",
  };
}
