import {
  appendMetadataQueue,
  clearMetadataQueue,
  getInstallId,
  getMetadataDeleteToken,
  getMetadataConsent,
  getMetadataQueue,
  getMetadataSentCount,
  replaceMetadataQueue,
  setMetadataSentCount,
  uid,
} from "./localDb";
import type { LayoutFingerprint } from "./types";
import type { InvoiceFieldKey } from "./types";
import {
  formatChangeType,
  METADATA_SCHEMA_VERSION,
  sanitizeMetadataPayload,
  type MetadataRecord,
} from "./metadata-shared";

export { clearMetadataQueue, METADATA_SCHEMA_VERSION, sanitizeMetadataPayload, type MetadataRecord };

let flushInFlight = false;

export function buildMetadataRecord(options: {
  fingerprint?: LayoutFingerprint;
  correctionFields?: InvoiceFieldKey[];
  industry?: string;
}): MetadataRecord {
  const fields = Array.from(new Set((options.correctionFields || []).map(String)));
  return {
    id: uid("meta"),
    schemaVersion: METADATA_SCHEMA_VERSION,
    appVersion: "invoice-phase2",
    installId: getInstallId(),
    deleteToken: getMetadataDeleteToken(),
    createdAt: new Date().toISOString(),
    fingerprint: options.fingerprint
      ? {
          pageWidth: options.fingerprint.pageWidth,
          pageHeight: options.fingerprint.pageHeight,
          blockCount: options.fingerprint.blockCount,
          cells: options.fingerprint.cells.slice(0, 512),
          hasStamp: options.fingerprint.hasStamp,
        }
      : {
          pageWidth: 0,
          pageHeight: 0,
          blockCount: 0,
          cells: [],
          hasStamp: false,
        },
    correctionFields: fields.slice(0, 100),
    formatChanges: Array.from(new Set(fields.map((field) => formatChangeType(field)))).slice(0, 20),
    industry: options.industry ? String(options.industry).slice(0, 80) : undefined,
  };
}

export interface MetadataPostResult {
  ok: boolean;
  disabled: boolean;
}

export async function postMetadata(record: MetadataRecord): Promise<MetadataPostResult> {
  const payload = sanitizeMetadataPayload(record);
  if (!payload) return { ok: false, disabled: false };
  try {
    const res = await fetch("/api/metadata", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; disabled?: boolean };
    return { ok: !!data.ok, disabled: data.disabled === true };
  } catch {
    return { ok: false, disabled: false };
  }
}

export async function deleteSharedMetadata(): Promise<MetadataPostResult> {
  try {
    const res = await fetch(`/api/metadata?installId=${encodeURIComponent(getInstallId())}`, {
      method: "DELETE",
      headers: { "X-Metadata-Delete-Token": getMetadataDeleteToken() },
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; disabled?: boolean };
    return { ok: !!data.ok, disabled: data.disabled === true };
  } catch {
    return { ok: false, disabled: false };
  }
}

export async function flushMetadataQueue(): Promise<void> {
  if (!getMetadataConsent()) return;
  const queue = getMetadataQueue();
  if (!queue.length) return;
  if (flushInFlight) return;
  flushInFlight = true;
  const remaining: unknown[] = [];
  let sent = 0;
  try {
    for (const raw of queue) {
      const candidate = raw && typeof raw === "object"
        ? { ...(raw as Record<string, unknown>), deleteToken: getMetadataDeleteToken() }
        : raw;
      const record = sanitizeMetadataPayload(candidate);
      if (!record) continue;
      const result = await postMetadata(record);
      if (result.ok && !result.disabled) sent++;
      else if (!result.disabled) remaining.push(raw);
    }
    if (remaining.length) replaceMetadataQueue(remaining);
    else clearMetadataQueue();
    if (sent) setMetadataSentCount(getMetadataSentCount() + sent);
  } finally {
    flushInFlight = false;
  }
}

export function queueMetadata(options: {
  fingerprint?: LayoutFingerprint;
  correctionFields?: InvoiceFieldKey[];
  industry?: string;
}): void {
  if (!getMetadataConsent()) return;
  appendMetadataQueue(buildMetadataRecord(options));
  void flushMetadataQueue();
}
