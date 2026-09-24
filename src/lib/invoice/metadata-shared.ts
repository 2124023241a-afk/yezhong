export const METADATA_SCHEMA_VERSION = 1;

export interface MetadataFingerprint {
  pageWidth: number;
  pageHeight: number;
  blockCount: number;
  cells: number[];
  hasStamp: boolean;
}

export interface MetadataRecord {
  id: string;
  schemaVersion: number;
  appVersion: string;
  installId: string;
  deleteToken: string;
  createdAt: string;
  fingerprint: MetadataFingerprint;
  correctionFields: string[];
  formatChanges: string[];
  industry?: string;
}

const ALLOWED_KEYS = new Set([
  "id",
  "schemaVersion",
  "appVersion",
  "installId",
  "deleteToken",
  "createdAt",
  "fingerprint",
  "correctionFields",
  "formatChanges",
  "industry",
]);

const FORMAT_CHANGE_MAP: Record<string, string> = {
  issueDate: "date",
  dueDate: "date",
  subtotal: "amount",
  tax: "amount",
  total: "amount",
  amount: "amount",
  registrationNumber: "registration",
};

export function formatChangeType(field: string): string {
  return FORMAT_CHANGE_MAP[field] || "text";
}

export function sanitizeMetadataPayload(input: unknown): MetadataRecord | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key)) return null;
  }
  const fingerprint = record.fingerprint as Record<string, unknown> | undefined;
  if (!fingerprint || typeof fingerprint !== "object") return null;
  if (typeof fingerprint.pageWidth !== "number" || typeof fingerprint.pageHeight !== "number") return null;
  if (!Array.isArray(fingerprint.cells) || fingerprint.cells.some((cell) => typeof cell !== "number")) return null;
  const deleteToken = typeof record.deleteToken === "string" ? record.deleteToken.trim() : "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(deleteToken)) return null;
  const correctionFields = Array.isArray(record.correctionFields)
    ? record.correctionFields.filter((field): field is string => typeof field === "string").slice(0, 100)
    : [];
  const formatChanges = Array.isArray(record.formatChanges)
    ? record.formatChanges.filter((change): change is string => typeof change === "string").slice(0, 20)
    : [];
  return {
    id: typeof record.id === "string" ? record.id.slice(0, 80) : "",
    schemaVersion: Number(record.schemaVersion) || METADATA_SCHEMA_VERSION,
    appVersion: typeof record.appVersion === "string" ? record.appVersion.slice(0, 80) : "invoice",
    installId: typeof record.installId === "string" ? record.installId.slice(0, 120) : "unknown",
    deleteToken,
    createdAt: typeof record.createdAt === "string" ? record.createdAt.slice(0, 80) : new Date().toISOString(),
    fingerprint: {
      pageWidth: fingerprint.pageWidth,
      pageHeight: fingerprint.pageHeight,
      blockCount: Number(fingerprint.blockCount) || 0,
      cells: fingerprint.cells.slice(0, 512),
      hasStamp: fingerprint.hasStamp === true,
    },
    correctionFields,
    formatChanges,
    industry: typeof record.industry === "string" && record.industry.trim()
      ? record.industry.trim().slice(0, 80)
      : undefined,
  };
}
