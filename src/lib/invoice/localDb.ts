import type { InvoiceBatch, InvoiceClient, InvoiceItem, InvoiceTemplate } from "./types";
import type { IssuerProfile } from "./issuerMaster.ts";
import type { CustomCategoryMap } from "./categoryMaster.ts";

const ITEMS_KEY = "ft-invoice-items-v1";
const BATCHES_KEY = "ft-invoice-batches-v1";
const TEMPLATES_KEY = "ft-invoice-templates-v1";
const CLIENTS_KEY = "ft-invoice-clients-v1";
const USAGE_KEY = "ft-invoice-usage-v1";
const CORRECTIONS_KEY = "ft-invoice-corrections-v1";
const ISSUER_MASTER_KEY = "ft-invoice-issuer-master-v1";
const CUSTOM_CATEGORIES_KEY = "ft-invoice-custom-categories-v1";
const LOCKED_MONTHS_KEY = "ft-invoice-locked-months-v1";
const METADATA_CONSENT_KEY = "ft-invoice-metadata-consent";
const METADATA_QUEUE_KEY = "ft-invoice-metadata-queue-v1";
const METADATA_SENT_KEY = "ft-invoice-metadata-sent-v1";
const INSTALL_ID_KEY = "ft-invoice-install-id";
const METADATA_DELETE_TOKEN_KEY = "ft-invoice-metadata-delete-token-v1";

export const INVOICE_FREE_MONTHLY_LIMIT = 5;
export const DEFAULT_CLIENT_ID = "default";

export function uid(prefix = "id"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadInvoiceItems(): InvoiceItem[] {
  const items = readJson<InvoiceItem[]>(ITEMS_KEY, []);
  return items.map((item) => item.clientId ? item : { ...item, clientId: DEFAULT_CLIENT_ID });
}

// Monthly close (締め) state: clientId -> ["2026-08", ...]. Locked months are
// protected from edits; this is the "month-end closing" step of the workflow.
export function loadLockedMonths(): Record<string, string[]> {
  const raw = readJson<Record<string, unknown>>(LOCKED_MONTHS_KEY, {});
  const out: Record<string, string[]> = {};
  for (const [clientId, months] of Object.entries(raw)) {
    if (Array.isArray(months)) {
      out[clientId] = months.filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m));
    }
  }
  return out;
}

export function saveLockedMonths(map: Record<string, string[]>): void {
  writeJson(LOCKED_MONTHS_KEY, map);
}

export function isMonthLocked(locked: Record<string, string[]>, clientId: string | undefined, month: string): boolean {
  if (!clientId || !month) return false;
  return (locked[clientId] || []).includes(month);
}

export function saveInvoiceItems(items: InvoiceItem[]): void {
  const storable = items.map(({ previewDataUrl: _preview, ...item }) => item);
  writeJson(ITEMS_KEY, storable);
}

export function loadInvoiceBatches(): InvoiceBatch[] {
  const batches = readJson<InvoiceBatch[]>(BATCHES_KEY, []);
  return batches.map((batch) => batch.clientId
    ? batch
    : { ...batch, clientId: DEFAULT_CLIENT_ID, status: batch.status || "review" });
}

export function saveInvoiceBatches(batches: InvoiceBatch[]): void {
  writeJson(BATCHES_KEY, batches);
}

export function loadInvoiceTemplates(): InvoiceTemplate[] {
  const templates = readJson<InvoiceTemplate[]>(TEMPLATES_KEY, []);
  return templates.map((template) => template.clientId ? template : { ...template, clientId: DEFAULT_CLIENT_ID });
}

export function saveInvoiceTemplates(templates: InvoiceTemplate[]): void {
  writeJson(TEMPLATES_KEY, templates);
}

export function loadInvoiceClients(): InvoiceClient[] {
  const clients = readJson<InvoiceClient[]>(CLIENTS_KEY, []);
  if (clients.length) return clients;
  const now = new Date().toISOString();
  const fallback: InvoiceClient = {
    id: DEFAULT_CLIENT_ID,
    name: "既定の顧客",
    industry: "",
    accountingSoftware: "none",
    defaultExportFormat: "csv",
    createdAt: now,
    updatedAt: now,
  };
  writeJson(CLIENTS_KEY, [fallback]);
  return [fallback];
}

export function saveInvoiceClients(clients: InvoiceClient[]): void {
  writeJson(CLIENTS_KEY, clients);
}

export function findInvoiceClient(clients: InvoiceClient[], clientId: string | undefined): InvoiceClient | undefined {
  return clients.find((client) => client.id === clientId);
}

export interface InvoiceUsage {
  yearMonth: string;
  count: number;
}

export function loadInvoiceUsage(): InvoiceUsage {
  const now = new Date();
  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const usage = readJson<InvoiceUsage>(USAGE_KEY, { yearMonth, count: 0 });
  return usage.yearMonth === yearMonth ? usage : { yearMonth, count: 0 };
}

export function consumeInvoiceUsage(): InvoiceUsage {
  const usage = loadInvoiceUsage();
  usage.count += 1;
  writeJson(USAGE_KEY, usage);
  return usage;
}

export function resetInvoiceUsage(): void {
  const usage = loadInvoiceUsage();
  usage.count = 0;
  writeJson(USAGE_KEY, usage);
}

export interface CorrectionLogEntry {
  id: string;
  itemId: string;
  clientId?: string;
  field: string;
  from: string;
  to: string;
  at: string;
}

export function loadCorrectionLog(): CorrectionLogEntry[] {
  const entries = readJson<CorrectionLogEntry[]>(CORRECTIONS_KEY, []);
  return entries.map((entry) => entry.clientId ? entry : { ...entry, clientId: DEFAULT_CLIENT_ID });
}

export function logCorrection(itemId: string, field: string, from: string, to: string, clientId?: string): void {
  const log = loadCorrectionLog();
  log.unshift({
    id: uid("fix"),
    itemId,
    clientId,
    field,
    from,
    to,
    at: new Date().toISOString(),
  });
  writeJson(CORRECTIONS_KEY, log.slice(0, 200));
}

export function clearCorrectionsForClient(clientId: string | undefined): void {
  const log = loadCorrectionLog().filter((entry) => entry.clientId !== clientId);
  writeJson(CORRECTIONS_KEY, log);
}

export function loadIssuerMaster(): IssuerProfile[] {
  return readJson<IssuerProfile[]>(ISSUER_MASTER_KEY, []);
}

export function saveIssuerMaster(profiles: IssuerProfile[]): void {
  writeJson(ISSUER_MASTER_KEY, profiles.slice(0, 200));
}

export function loadCustomCategoryMap(): CustomCategoryMap {
  const map = readJson<CustomCategoryMap>(CUSTOM_CATEGORIES_KEY, {});
  return map && typeof map === "object" ? map : {};
}

export function saveCustomCategoryMap(map: CustomCategoryMap): void {
  writeJson(CUSTOM_CATEGORIES_KEY, map);
}

export function getMetadataConsent(): boolean {
  return localStorage.getItem(METADATA_CONSENT_KEY) === "on";
}

export function setMetadataConsent(enabled: boolean): void {
  localStorage.setItem(METADATA_CONSENT_KEY, enabled ? "on" : "off");
}

export function getMetadataQueue(): unknown[] {
  return readJson<unknown[]>(METADATA_QUEUE_KEY, []);
}

export function appendMetadataQueue(record: unknown): void {
  const queue = getMetadataQueue();
  queue.push(record);
  writeJson(METADATA_QUEUE_KEY, queue.slice(-200));
}

export function replaceMetadataQueue(records: unknown[]): void {
  writeJson(METADATA_QUEUE_KEY, records.slice(-200));
}

export function clearMetadataQueue(): void {
  localStorage.removeItem(METADATA_QUEUE_KEY);
}

export function getMetadataSentCount(): number {
  const raw = Number(localStorage.getItem(METADATA_SENT_KEY));
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

export function setMetadataSentCount(count: number): void {
  localStorage.setItem(METADATA_SENT_KEY, String(Math.max(0, Math.floor(count))));
}

export function getInstallId(): string {
  const existing = localStorage.getItem(INSTALL_ID_KEY);
  if (existing) return existing;
  const id = `install-${crypto.randomUUID()}`;
  localStorage.setItem(INSTALL_ID_KEY, id);
  return id;
}

export function getMetadataDeleteToken(): string {
  const existing = localStorage.getItem(METADATA_DELETE_TOKEN_KEY);
  if (existing && /^[A-Za-z0-9_-]{32,128}$/.test(existing)) return existing;
  const token = `${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "")}`;
  localStorage.setItem(METADATA_DELETE_TOKEN_KEY, token);
  return token;
}
