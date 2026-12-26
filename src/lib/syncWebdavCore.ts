// WebDAV 同期で使う判定を UI / fetch から分離した純粋関数群。

export interface SyncEntry {
  name: string;
  size: number;
  lastModified: string | null;
}

export type PushConflictReason = "remote-changed" | "unseen-remote";

export interface PushConflict {
  latest: SyncEntry;
  baseline: string | null;
  reason: PushConflictReason;
}

export interface SyncSummary {
  count: number;
  totalSize: number;
  latest: SyncEntry | null;
}

function decodeXmlText(value: string): string {
  return value
    .trim()
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function readXmlField(block: string, field: string): string | null {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(
    new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.-]*:)?${escaped}>`, "i"),
  );
  return match ? decodeXmlText(match[1]) : null;
}

function parseContentLength(raw: string | null): number {
  if (!raw) return 0;
  const value = Number(raw.replace(/^"|"$/g, ""));
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function parseLastModified(raw: string | null): string | null {
  if (!raw) return null;
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function entryNameFromHref(href: string): string {
  const path = href.split(/[?#]/, 1)[0];
  const rawName = path.split("/").pop() || "";
  try {
    return decodeURIComponent(rawName);
  } catch {
    return rawName;
  }
}

export function parsePropfindEntries(xml: string, prefix: string, suffix: string): SyncEntry[] {
  const responses = [...xml.matchAll(/<(?:[A-Za-z_][\w.-]*:)?response\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?response>/gi)];
  const byName = new Map<string, SyncEntry>();
  for (const response of responses) {
    const block = response[1];
    const href = readXmlField(block, "href");
    if (!href) continue;
    const name = entryNameFromHref(href);
    if (!name.startsWith(prefix) || !name.endsWith(suffix)) continue;
    const entry: SyncEntry = {
      name,
      size: parseContentLength(readXmlField(block, "getcontentlength")),
      lastModified: parseLastModified(readXmlField(block, "getlastmodified")),
    };
    const existing = byName.get(name);
    if (!existing || entry.size > existing.size) byName.set(name, entry);
  }
  return sortSyncEntries([...byName.values()], prefix, suffix);
}

export function parseBackupNameTimestamp(name: string, prefix: string, suffix: string): number | null {
  if (!name.startsWith(prefix) || !name.endsWith(suffix)) return null;
  const stamp = name.slice(prefix.length, name.length - suffix.length);
  const match = stamp.match(/^(\d{4})-(\d{2})-(\d{2})[-T](\d{2})-(\d{2})-(\d{2})(?:-(\d{3}))?Z?$/);
  if (!match) return null;
  const timestamp = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
    Number(match[7] || "0"),
  );
  return Number.isFinite(timestamp) ? timestamp : null;
}

function entryTimestamp(entry: SyncEntry, prefix: string, suffix: string): number {
  const modified = entry.lastModified ? Date.parse(entry.lastModified) : NaN;
  if (Number.isFinite(modified)) return modified;
  return parseBackupNameTimestamp(entry.name, prefix, suffix) ?? 0;
}

export function sortSyncEntries(entries: SyncEntry[], prefix = "", suffix = ""): SyncEntry[] {
  return [...entries].sort((a, b) => {
    const timeDiff = entryTimestamp(b, prefix, suffix) - entryTimestamp(a, prefix, suffix);
    if (timeDiff !== 0) return timeDiff;
    return a.name < b.name ? 1 : a.name > b.name ? -1 : 0;
  });
}

export function summarizeSyncEntries(entries: SyncEntry[]): SyncSummary {
  return {
    count: entries.length,
    totalSize: entries.reduce((total, entry) => total + Math.max(0, entry.size), 0),
    latest: entries[0] ?? null,
  };
}

export function detectPushConflict(
  entries: SyncEntry[],
  baseline: string | null,
  prefix: string,
  suffix: string,
): PushConflict | null {
  const latest = sortSyncEntries(entries, prefix, suffix)[0];
  if (!latest) return null;
  if (!baseline) return { latest, baseline, reason: "unseen-remote" };
  if (latest.name !== baseline) return { latest, baseline, reason: "remote-changed" };
  return null;
}

export function selectEntriesToPrune(entries: SyncEntry[], maxKeep: number, prefix = "", suffix = ""): SyncEntry[] {
  if (!Number.isFinite(maxKeep) || maxKeep < 1) return sortSyncEntries(entries, prefix, suffix);
  return sortSyncEntries(entries, prefix, suffix).slice(Math.floor(maxKeep));
}

export function buildBackupName(now: Date, prefix: string, suffix: string): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-").replace("T", "-");
  return `${prefix}${stamp}${suffix}`;
}
