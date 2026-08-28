// WebDAV（Nextcloud / 自前サーバー等）を使った全ボードの暗号化同期。
// サーバーには暗号化済みバックアップ blob だけを置く。キーは端末内のみ。

import { collectAllBackup, restoreAllFromPayload } from "./backupAll";
import { encryptBackupJson } from "./invoice/backupCrypto";

const PREFIX = "gyoshu-ai-backup-";
const SUFFIX = ".enc.json";
const MAX_KEEP = 7;

export interface WebdavConfig {
  url: string;
  user: string;
  pass: string;
}

const CFG_KEY = "ft-webdav-config";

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

function utf8Base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function dav(url: string, cfg: WebdavConfig, method: string, headers: Record<string, string> = {}, body?: BodyInit): Promise<Response> {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: "Basic " + utf8Base64(`${cfg.user}:${cfg.pass}`),
      ...headers,
    },
    body,
  });
  return res;
}

export async function testWebdav(cfg: WebdavConfig): Promise<boolean> {
  const base = normalizeBase(cfg.url);
  const res = await dav(base, cfg, "PROPFIND", { Depth: "0" });
  return res.ok || res.status === 207;
}

export async function pushBackup(cfg: WebdavConfig, backupPassword: string): Promise<string> {
  const base = normalizeBase(cfg.url);
  const data = await collectAllBackup();
  const encrypted = await encryptBackupJson(JSON.stringify(data), backupPassword);
  const name = PREFIX + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + SUFFIX;
  const res = await dav(base + name, cfg, "PUT", { "Content-Type": "application/json" }, JSON.stringify(encrypted));
  if (!res.ok && res.status !== 201 && res.status !== 204) throw new Error(`アップロード失敗 (${res.status})`);
  await pruneOld(cfg, base);
  return name;
}

export interface SyncEntry {
  name: string;
  size: number;
}

export async function listBackups(cfg: WebdavConfig): Promise<SyncEntry[]> {
  const base = normalizeBase(cfg.url);
  const res = await dav(base, cfg, "PROPFIND", { Depth: "1" });
  if (!res.ok && res.status !== 207) throw new Error(`一覧取得失敗 (${res.status})`);
  const xml = await res.text();
  const hrefs = [...xml.matchAll(/<D:href>([^<]+)<\/D:href>/g)].map((m) => m[1]);
  const names = hrefs
    .map((h) => decodeURIComponent(h.split("/").pop() || ""))
    .filter((n) => n.startsWith(PREFIX) && n.endsWith(SUFFIX));
  return names.map((name) => ({ name, size: 0 }));
}

export async function pullBackup(cfg: WebdavConfig, name: string, backupPassword: string): Promise<boolean> {
  const base = normalizeBase(cfg.url);
  const res = await dav(base + name, cfg, "GET");
  if (!res.ok) throw new Error(`ダウンロード失敗 (${res.status})`);
  const payload = JSON.parse(await res.text()) as Parameters<typeof restoreAllFromPayload>[0];
  return restoreAllFromPayload(payload, backupPassword);
}

async function pruneOld(cfg: WebdavConfig, base: string): Promise<void> {
  try {
    const entries = await listBackups(cfg);
    if (entries.length <= MAX_KEEP) return;
    const sorted = entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const old of sorted.slice(0, entries.length - MAX_KEEP)) {
      try {
        await dav(base + old.name, cfg, "DELETE");
      } catch {}
    }
  } catch {}
}