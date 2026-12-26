// セルフホストAPI連携: 全ボードデータを利用者のサーバー（server-api.cjs）へ送信し、
// 取引先・会計システム・BI 向けに CSV を公開する。

import { collectAllBackup } from "./backupAll";

export interface ApiSyncConfig {
  url: string;
  token: string;
}

const CFG_KEY = "ft-api-sync-config";

export function loadApiSyncConfig(): ApiSyncConfig | null {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as ApiSyncConfig;
    return c && typeof c.url === "string" && typeof c.token === "string" ? c : null;
  } catch {
    return null;
  }
}

export function saveApiSyncConfig(c: ApiSyncConfig): void {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
  } catch {}
}

export function clearApiSyncConfig(): void {
  try {
    localStorage.removeItem(CFG_KEY);
  } catch {}
}

function base(url: string): string {
  return url.replace(/\/+$/, "");
}

export async function pushApiSync(cfg: ApiSyncConfig): Promise<void> {
  // API 同期はデータ分析・CSV 公開用の軽量データ。原票 base64 は含めない。
  const data = await collectAllBackup({ includeSourceDocuments: false, includeExtendedBoardData: false });
  const res = await fetch(base(cfg.url) + "/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Token": cfg.token },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`同期に失敗 (${res.status})`);
}

export async function healthApiSync(cfg: ApiSyncConfig): Promise<{ ok: boolean; boards: string[] }> {
  const res = await fetch(base(cfg.url) + "/api/health", { headers: { "X-API-Token": cfg.token } });
  if (!res.ok) throw new Error(`接続に失敗 (${res.status})`);
  return (await res.json()) as { ok: boolean; boards: string[] };
}

export interface BankRowDto {
  date: string;
  amount: number;
  name?: string;
}

// セルフホストサーバーに登録された銀行明細（Moneytree LINK 等の代理取込）を取得する。
export async function fetchBankRowsFromApi(cfg: ApiSyncConfig): Promise<BankRowDto[]> {
  const res = await fetch(base(cfg.url) + "/api/bank/latest", { headers: { "X-API-Token": cfg.token } });
  if (!res.ok) throw new Error(`銀行データ取得に失敗 (${res.status})`);
  const json = (await res.json()) as { rows?: BankRowDto[] };
  return Array.isArray(json.rows) ? json.rows : [];
}

export const API_EXPORT_BOARDS = [
  { id: "invoice", label: "会計", hint: "items" },
  { id: "construction", label: "建設", hint: "projects" },
  { id: "care", label: "介護", hint: "clients" },
  { id: "logistics", label: "物流", hint: "trips" },
  { id: "retail", label: "小売", hint: "expenses" },
];
