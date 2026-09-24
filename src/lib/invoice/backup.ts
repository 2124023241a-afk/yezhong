export interface InvoiceBackup {
  schemaVersion: 1;
  exportedAt: string;
  clients: unknown[];
  batches: unknown[];
  items: unknown[];
  templates: unknown[];
  corrections: unknown[];
  issuerMaster: unknown[];
  customCategories: unknown;
  lockedMonths?: Record<string, string[]>;
  sourceDocuments?: SourceDocumentBackup[];
  checksum?: string;
}

export interface SourceDocumentBackup {
  itemId: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
  dataBase64: string;
}

// Lightweight FNV-1a hash for backup integrity verification (not security).
export function computeChecksum(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function serializeBackup(data: InvoiceBackup): string {
  const { checksum: _checksum, ...rest } = data;
  const json = JSON.stringify(rest, null, 2);
  const envelope = { checksum: computeChecksum(json), ...rest };
  return JSON.stringify(envelope, null, 2);
}

export function parseBackup(text: string): InvoiceBackup | null {
  try {
    const parsed = JSON.parse(text) as Partial<InvoiceBackup>;
    if (parsed?.schemaVersion !== 1) return null;
    // Verify integrity when a checksum is present (backups made by this app).
    if (typeof parsed.checksum === "string" && parsed.checksum.length > 0) {
      const { checksum, ...rest } = parsed;
      const recomputed = computeChecksum(JSON.stringify(rest, null, 2));
      if (recomputed !== checksum) return null;
    }
    if (!Array.isArray(parsed.clients) || !Array.isArray(parsed.batches)) return null;
    if (!Array.isArray(parsed.items) || !Array.isArray(parsed.templates)) return null;
    if (!Array.isArray(parsed.corrections)) return null;
    const lockedMonths: Record<string, string[]> = {};
    if (parsed.lockedMonths && typeof parsed.lockedMonths === "object") {
      for (const [clientId, months] of Object.entries(parsed.lockedMonths)) {
        if (Array.isArray(months)) {
          lockedMonths[clientId] = months.filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m));
        }
      }
    }
    return {
      schemaVersion: 1,
      exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : new Date().toISOString(),
      clients: parsed.clients,
      batches: parsed.batches,
      items: parsed.items,
      templates: parsed.templates,
      corrections: parsed.corrections,
      issuerMaster: parsed.issuerMaster ?? [],
      customCategories: parsed.customCategories ?? {},
      lockedMonths: Object.keys(lockedMonths).length ? lockedMonths : undefined,
      sourceDocuments: Array.isArray(parsed.sourceDocuments) ? parsed.sourceDocuments as SourceDocumentBackup[] : undefined,
    };
  } catch {
    return null;
  }
}

const ITEM_STATUSES = new Set(["queued", "ocr", "review", "confirmed", "error"]);
const FILE_TYPES = new Set(["pdf", "image"]);
const BATCH_STATUSES = new Set(["processing", "review", "done"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function sanitizeClients(value: unknown[]): unknown[] {
  return value.filter((entry) => {
    const record = asRecord(entry);
    return !!record && asString(record.id) !== "" && asString(record.name) !== "";
  });
}

function sanitizeBatches(value: unknown[]): unknown[] {
  return value.filter((entry) => {
    const record = asRecord(entry);
    return !!record
      && asString(record.id) !== ""
      && asString(record.clientId) !== ""
      && asString(record.name) !== ""
      && BATCH_STATUSES.has(asString(record.status));
  });
}

function sanitizeItems(value: unknown[]): unknown[] {
  return value.filter((entry) => {
    const record = asRecord(entry);
    if (!record) return false;
    if (asString(record.id) === "" || asString(record.clientId) === "") return false;
    if (asString(record.fileName) === "") return false;
    if (!FILE_TYPES.has(asString(record.fileType))) return false;
    if (!ITEM_STATUSES.has(asString(record.status))) return false;
    return !!asRecord(record.fields) && !!asRecord(record.confidence);
  });
}

function sanitizeTemplates(value: unknown[]): unknown[] {
  return value.filter((entry) => {
    const record = asRecord(entry);
    return !!record
      && asString(record.id) !== ""
      && asString(record.clientId) !== ""
      && asString(record.name) !== ""
      && !!asRecord(record.fingerprint)
      && !!asRecord(record.fieldMapping);
  });
}

function sanitizeCorrections(value: unknown[]): unknown[] {
  return value.filter((entry) => {
    const record = asRecord(entry);
    return !!record
      && asString(record.id) !== ""
      && asString(record.itemId) !== ""
      && typeof record.field === "string"
      && typeof record.from === "string"
      && typeof record.to === "string"
      && typeof record.at === "string";
  });
}

function sanitizeIssuerMaster(value: unknown[]): unknown[] {
  return value.filter((entry) => {
    const record = asRecord(entry);
    return !!record
      && asString(record.issuer) !== ""
      && asString(record.clientId) !== ""
      && typeof record.count === "number"
      && typeof record.lastSeen === "string";
  });
}

function sanitizeCustomCategories(value: unknown): Record<string, string[]> {
  const record = asRecord(value);
  if (!record) return {};
  const out: Record<string, string[]> = {};
  for (const [clientId, list] of Object.entries(record)) {
    if (!Array.isArray(list)) continue;
    const names = list
      .filter((item): item is string => typeof item === "string" && item.trim() !== "")
      .slice(0, 50);
    if (names.length) out[clientId] = names;
  }
  return out;
}

function sanitizeSourceDocuments(value: unknown, itemIds: Set<string>): SourceDocumentBackup[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const documents: SourceDocumentBackup[] = [];
  const seenItemIds = new Set<string>();
  for (const entry of value) {
    const record = asRecord(entry);
    if (!record) continue;
    const itemId = asString(record.itemId);
    const name = asString(record.name);
    const type = asString(record.type);
    const dataBase64 = asString(record.dataBase64);
    const size = typeof record.size === "number" && Number.isFinite(record.size) && record.size >= 0
      ? Math.floor(record.size)
      : -1;
    const lastModified = typeof record.lastModified === "number" && Number.isFinite(record.lastModified)
      ? Math.floor(record.lastModified)
      : 0;
    if (!itemId || !itemIds.has(itemId) || seenItemIds.has(itemId) || !name || size < 0 || !dataBase64) continue;
    // Base64 is decoded later. Keep only a canonical payload so restore cannot
    // accidentally treat a data URL or malformed string as binary content.
    if (dataBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(dataBase64)) continue;
    seenItemIds.add(itemId);
    documents.push({ itemId, name, type, size, lastModified, dataBase64 });
  }
  return documents.length ? documents : undefined;
}

export function sanitizeBackup(backup: InvoiceBackup): InvoiceBackup {
  const lockedMonths: Record<string, string[]> = {};
  if (backup.lockedMonths && typeof backup.lockedMonths === "object") {
    for (const [clientId, months] of Object.entries(backup.lockedMonths)) {
      if (!Array.isArray(months)) continue;
      const valid = months.filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m));
      if (valid.length) lockedMonths[clientId] = valid;
    }
  }
  const items = sanitizeItems(backup.items);
  const itemIds = new Set(
    items
      .map((entry) => asRecord(entry)?.id)
      .filter((id): id is string => typeof id === "string" && id !== "")
  );
  return {
    schemaVersion: 1,
    exportedAt: typeof backup.exportedAt === "string" ? backup.exportedAt : new Date().toISOString(),
    clients: sanitizeClients(backup.clients),
    batches: sanitizeBatches(backup.batches),
    items,
    templates: sanitizeTemplates(backup.templates),
    corrections: sanitizeCorrections(backup.corrections),
    issuerMaster: sanitizeIssuerMaster(backup.issuerMaster),
    customCategories: sanitizeCustomCategories(backup.customCategories),
    lockedMonths: Object.keys(lockedMonths).length ? lockedMonths : undefined,
    sourceDocuments: sanitizeSourceDocuments(backup.sourceDocuments, itemIds),
  };
}

export function downloadBackupFile(data: InvoiceBackup, filename: string): void {
  const blob = new Blob([serializeBackup(data)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
