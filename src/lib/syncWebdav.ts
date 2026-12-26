// WebDAV（Nextcloud / 自前サーバー等）を使った全ボードの暗号化同期。
// サーバーには暗号化済みバックアップ blob だけを置く。キーは端末内のみ。

import { collectAllBackup, restoreAllFromPayload, type RestoreResult } from "./backupAll";
import { encryptBackupJson } from "./invoice/backupCrypto";
import {
  buildBackupName,
  detectPushConflict,
  parsePropfindEntries,
  selectEntriesToPrune,
  type PushConflict,
  type SyncEntry,
} from "./syncWebdavCore";

export type { PushConflict, SyncEntry, SyncSummary } from "./syncWebdavCore";

const PREFIX = "gyoshu-ai-backup-";
const SUFFIX = ".enc.json";
const MAX_KEEP = 7;

export interface WebdavConfig {
  url: string;
  user: string;
  pass: string;
}

export interface PushBackupResult {
  name: string;
  pruned: string[];
  pruneFailures: string[];
}

export interface PruneResult {
  removed: string[];
  failures: string[];
}

export class WebdavPushConflictError extends Error {
  readonly conflict: PushConflict;

  constructor(conflict: PushConflict) {
    super("remote-conflict");
    this.name = "WebdavPushConflictError";
    this.conflict = conflict;
  }
}

const CFG_KEY = "ft-webdav-config";
const BASELINE_KEY = "ft-webdav-last-sync";

export function loadWebdavConfig(): WebdavConfig | null {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as WebdavConfig;
    return c && typeof c.url === "string" && typeof c.user === "string" && typeof c.pass === "string" ? c : null;
  } catch {
    return null;
  }
}

export function saveWebdavConfig(c: WebdavConfig): void {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
  } catch {}
}

export function clearWebdavConfig(): void {
  try {
    localStorage.removeItem(CFG_KEY);
  } catch {}
}

function normalizeBase(url: string): string {
  return url.endsWith("/") ? url : url + "/";
}

function baselineId(cfg: WebdavConfig): string {
  return `${normalizeBase(cfg.url).replace(/\/+$/, "")}|${cfg.user}`;
}

function readBaselines(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(BASELINE_KEY) || "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, string>
      : {};
  } catch {
    return {};
  }
}

export function loadLastSyncedName(cfg: WebdavConfig): string | null {
  const name = readBaselines()[baselineId(cfg)];
  return typeof name === "string" && name ? name : null;
}

export function saveLastSyncedName(cfg: WebdavConfig, name: string): void {
  try {
    const baselines = readBaselines();
    baselines[baselineId(cfg)] = name;
    localStorage.setItem(BASELINE_KEY, JSON.stringify(baselines));
  } catch {}
}

function clearLastSyncedName(cfg: WebdavConfig): void {
  try {
    const baselines = readBaselines();
    delete baselines[baselineId(cfg)];
    localStorage.setItem(BASELINE_KEY, JSON.stringify(baselines));
  } catch {}
}

function utf8Base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function dav(
  url: string,
  cfg: WebdavConfig,
  method: string,
  headers: Record<string, string> = {},
  body?: BodyInit,
): Promise<Response> {
  return fetch(url, {
    method,
    headers: {
      Authorization: "Basic " + utf8Base64(`${cfg.user}:${cfg.pass}`),
      ...headers,
    },
    body,
  });
}

export async function testWebdav(cfg: WebdavConfig): Promise<boolean> {
  const base = normalizeBase(cfg.url);
  const res = await dav(base, cfg, "PROPFIND", { Depth: "0" });
  return res.ok || res.status === 207;
}

export async function listBackups(cfg: WebdavConfig): Promise<SyncEntry[]> {
  const base = normalizeBase(cfg.url);
  const res = await dav(base, cfg, "PROPFIND", {
    Depth: "1",
    "Content-Type": "application/xml; charset=utf-8",
  }, `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>`);
  if (!res.ok && res.status !== 207) throw new Error(`一覧取得失敗 (${res.status})`);
  return parsePropfindEntries(await res.text(), PREFIX, SUFFIX);
}

export async function pushBackup(
  cfg: WebdavConfig,
  backupPassword: string,
  options: { force?: boolean } = {},
): Promise<PushBackupResult> {
  const base = normalizeBase(cfg.url);
  const before = await listBackups(cfg);
  const baseline = loadLastSyncedName(cfg);
  const conflict = detectPushConflict(before, baseline, PREFIX, SUFFIX);
  if (conflict && !options.force) throw new WebdavPushConflictError(conflict);

  const data = await collectAllBackup();
  const encrypted = await encryptBackupJson(JSON.stringify(data), backupPassword);
  const payload = JSON.stringify(encrypted);
  const now = new Date();
  const name = buildBackupName(now, PREFIX, SUFFIX);
  const res = await dav(base + name, cfg, "PUT", { "Content-Type": "application/json" }, payload);
  if (!res.ok && res.status !== 201 && res.status !== 204) throw new Error(`アップロード失敗 (${res.status})`);
  saveLastSyncedName(cfg, name);

  const prune = await pruneOld(cfg, base, [
    { name, size: new TextEncoder().encode(payload).length, lastModified: now.toISOString() },
    ...before.filter((entry) => entry.name !== name),
  ]);
  return { name, pruned: prune.removed, pruneFailures: prune.failures };
}

export async function pullBackup(cfg: WebdavConfig, name: string, backupPassword: string): Promise<RestoreResult> {
  const base = normalizeBase(cfg.url);
  const res = await dav(base + name, cfg, "GET");
  if (!res.ok) throw new Error(`ダウンロード失敗 (${res.status})`);
  const payload = JSON.parse(await res.text()) as unknown;
  const result = await restoreAllFromPayload(payload, backupPassword);
  const entries = await listBackups(cfg).catch(() => null);
  if (entries?.[0]?.name === name) saveLastSyncedName(cfg, name);
  return result;
}

export async function pruneOld(
  cfg: WebdavConfig,
  base: string,
  entries?: SyncEntry[],
): Promise<PruneResult> {
  const current = entries ?? await listBackups(cfg);
  const old = selectEntriesToPrune(current, MAX_KEEP, PREFIX, SUFFIX);
  const removed: string[] = [];
  const failures: string[] = [];
  for (const entry of old) {
    try {
      const res = await dav(base + entry.name, cfg, "DELETE");
      if (res.ok || res.status === 404) removed.push(entry.name);
      else failures.push(`${entry.name} (${res.status})`);
    } catch (err) {
      failures.push(`${entry.name} (${err instanceof Error ? err.message : "通信エラー"})`);
    }
  }
  return { removed, failures };
}

export function forgetWebdavBaseline(cfg: WebdavConfig): void {
  clearLastSyncedName(cfg);
}
