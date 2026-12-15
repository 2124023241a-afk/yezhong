// 端末内保存の容量を確認し、バックアップ前に危険域を可視化する。

export type StorageHealthStatus = "normal" | "warning" | "critical" | "unknown";
export type DataSafetyStatus = "normal" | "attention" | "unknown";

export const STORAGE_WARNING_RATIO = 0.8;
export const STORAGE_CRITICAL_RATIO = 0.92;

export interface StorageHealth {
  status: StorageHealthStatus;
  usage: number | null;
  quota: number | null;
  ratio: number | null;
  persisted: boolean | null;
  supported: boolean;
}

function unknownHealth(persisted: boolean | null = null, supported = false): StorageHealth {
  return { status: "unknown", usage: null, quota: null, ratio: null, persisted, supported };
}

export function computeStorageHealth(
  usage: number | null,
  quota: number | null,
  persisted: boolean | null,
  supported = true,
): StorageHealth {
  if (
    !supported ||
    usage === null ||
    quota === null ||
    !Number.isFinite(usage) ||
    !Number.isFinite(quota) ||
    usage < 0 ||
    quota <= 0
  ) {
    return unknownHealth(persisted, supported);
  }
  const ratio = usage / quota;
  return {
    status: ratio >= STORAGE_CRITICAL_RATIO ? "critical" : ratio >= STORAGE_WARNING_RATIO ? "warning" : "normal",
    usage,
    quota,
    ratio,
    persisted,
    supported: true,
  };
}

export function summarizeDataSafety(health: StorageHealth | null): DataSafetyStatus {
  if (!health || !health.supported || health.status === "unknown") return "unknown";
  if (health.status === "warning" || health.status === "critical") return "attention";
  if (health.persisted === false) return "attention";
  return "normal";
}

export async function checkStorageHealth(): Promise<StorageHealth> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return unknownHealth();
  try {
    const estimate = await navigator.storage.estimate();
    const persisted = typeof navigator.storage.persisted === "function"
      ? await navigator.storage.persisted().catch(() => null)
      : null;
    return computeStorageHealth(
      typeof estimate.usage === "number" ? estimate.usage : null,
      typeof estimate.quota === "number" ? estimate.quota : null,
      persisted,
    );
  } catch {
    return unknownHealth();
  }
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return null;
  try {
    if (typeof navigator.storage.persisted === "function" && await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  const exponent = Math.min(units.length, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exponent - 1]}`;
}
