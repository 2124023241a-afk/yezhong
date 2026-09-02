// 各ボード共通のシンプルなCSV解析（ヘッダー有無を問わない位置ベース）。
export function parseBoardCsv(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => l.split(/[,\t]/).map((c) => c.replace(/^"|"$/g, "").trim()));
}

export function pick(row: string[], idx: number): string {
  return (row[idx] || "").trim();
}

export function pickNum(row: string[], idx: number): number {
  const n = parseInt(String(pick(row, idx)).replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

// ヘッダー行かどうか（日本語キーワードを含めばスキップ）。
const HEADER_WORDS = ["日付", "工事", "荷主", "取引先", "区分", "売上", "経費", "現場", "車両", "運賃"];
export function isHeaderRow(row: string[]): boolean {
  return row.some((c) => HEADER_WORDS.includes(c));
}