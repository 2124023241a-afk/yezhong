import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, DatabaseBackup, Download, HardDrive, ShieldCheck, Upload, X } from "lucide-react";
import {
  BackupRestoreError,
  backupAllEncrypted,
  inspectEncryptedBackup,
  restoreAllFromEncrypted,
  type RestorePhase,
} from "../lib/backupAll";
import type { BackupInspection } from "../lib/backupAllCore";
import {
  checkStorageHealth,
  formatBytes,
  requestPersistentStorage,
  type StorageHealth,
} from "../lib/storageHealth";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
  onRestored?: () => void;
  onHealthChange?: (health: StorageHealth) => void;
}

interface RestoreReport {
  kind: "success" | "error";
  message: string;
  details: string[];
}

const BOARD_ROWS = [
  { key: "invoice", labelKey: "invoice" },
  { key: "construction", labelKey: "constructionBoard" },
  { key: "care", labelKey: "careBoard" },
  { key: "logistics", labelKey: "logisticsBoard" },
  { key: "retail", labelKey: "retailBoard" },
] as const;

function formatDateTime(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  return new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" }).format(timestamp);
}

// 全ボードの暗号化バックアップ/復元（端末内・パスワードは端末のみ）。
export default function BackupAllModal({ onClose, onRestored, onHealthChange }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<StorageHealth | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<BackupInspection | null>(null);
  const [report, setReport] = useState<RestoreReport | null>(null);
  const restoreRef = useRef<HTMLInputElement>(null);

  const refreshHealth = useCallback(async () => {
    const next = await checkStorageHealth();
    setHealth(next);
    onHealthChange?.(next);
  }, [onHealthChange]);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const phaseLabel = (phase: RestorePhase): string => {
    switch (phase) {
      case "input": return t("backupRestorePhaseInput");
      case "decrypt": return t("backupRestorePhaseDecrypt");
      case "validate": return t("backupRestorePhaseValidate");
      case "snapshot": return t("backupRestorePhaseSnapshot");
      case "write": return t("backupRestorePhaseWrite");
    }
  };

  const doBackup = async () => {
    if (!password) {
      toast("info", t("backupPasswordRequired"));
      return;
    }
    setBusy(true);
    setReport(null);
    try {
      await backupAllEncrypted(password);
      toast("success", t("backupAllDone"));
      await refreshHealth();
    } catch (err) {
      console.error(err);
      toast("error", `${t("backupAllError")}: ${err instanceof Error ? err.message : ""}`.trim());
    } finally {
      setBusy(false);
    }
  };

  const inspectFile = async (file: File | undefined) => {
    if (!file) return;
    if (!password) {
      toast("info", t("backupPasswordRequired"));
      if (restoreRef.current) restoreRef.current.value = "";
      return;
    }
    setBusy(true);
    setSelectedFile(file);
    setInspection(null);
    setReport(null);
    try {
      const result = await inspectEncryptedBackup(file, password);
      setInspection(result);
      if (!result.ok) toast("error", t("backupInspectFailed"));
    } catch (err) {
      console.error(err);
      toast("error", t("backupInspectFailed"));
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    if (!selectedFile) return;
    if (!inspection?.ok) {
      toast("info", t("backupRestoreInspectionRequired"));
      return;
    }
    if (!window.confirm(t("backupRestoreConfirm"))) return;
    setBusy(true);
    setReport(null);
    try {
      const result = await restoreAllFromEncrypted(selectedFile, password);
      setReport({
        kind: "success",
        message: t("backupRestoreCompleted"),
        details: [t("backupSafeSnapshot", { count: result.safeSnapshotRecords })],
      });
      toast("success", t("backupRestored"));
      await refreshHealth();
      onRestored?.();
    } catch (err) {
      console.error(err);
      if (err instanceof BackupRestoreError) {
        const rollback = err.rollbackOk === true
          ? t("backupRestoreRolledBack")
          : err.rollbackOk === false
            ? t("backupRestoreRollbackFailed")
            : "";
        setReport({
          kind: "error",
          message: `${phaseLabel(err.phase)}: ${err.issues[0] || t("backupRestoreError")}`,
          details: [...err.issues.slice(1), rollback].filter(Boolean),
        });
      } else {
        setReport({
          kind: "error",
          message: err instanceof Error ? err.message : t("backupRestoreError"),
          details: [],
        });
      }
      toast("error", t("backupRestoreError"));
    } finally {
      setBusy(false);
      if (restoreRef.current) restoreRef.current.value = "";
    }
  };

  const persistStorage = async () => {
    const granted = await requestPersistentStorage();
    if (granted === true) toast("success", t("storagePersistGranted"));
    else if (granted === false) toast("error", t("storagePersistDenied"));
    else toast("info", t("storagePersistUnsupported"));
    await refreshHealth();
  };

  const healthLabel = health?.status === "normal"
    ? t("storageNormal")
    : health?.status === "warning"
      ? t("storageWarning")
      : health?.status === "critical"
        ? t("storageCritical")
        : t("storageUnknownStatus");

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal backup-modal" {...dialog} aria-label={t("backupAllTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><DatabaseBackup size={16} /> {t("backupAllTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("backupAllDesc")}</p>
          <label>{t("backupPassword")}
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setInspection(null);
                setReport(null);
              }}
              placeholder="••••••••"
            />
          </label>
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => void doBackup()}>
              <Download size={14} /> {t("backupAllExport")}
            </button>
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => restoreRef.current?.click()}>
              <Upload size={14} /> {t("backupInspectSelect")}
            </button>
            <input ref={restoreRef} type="file" accept=".json,application/json" hidden onChange={(e) => void inspectFile(e.target.files?.[0])} />
          </div>

          {health && (
            <div className={`storage-health storage-${health.status}`}>
              <div className="storage-health-head">
                <span className="storage-health-title"><HardDrive size={15} /> {t("storageTitle")}</span>
                <span className="storage-health-status">{healthLabel}</span>
              </div>
              {health.supported && health.usage !== null && health.quota !== null && health.ratio !== null ? (
                <>
                  <div className="storage-meter" aria-hidden="true">
                    <span style={{ width: `${Math.min(100, Math.max(0, health.ratio * 100))}%` }} />
                  </div>
                  <div className="storage-health-meta">
                    {t("storageUsage", {
                      used: formatBytes(health.usage),
                      total: formatBytes(health.quota),
                      percent: Math.round(health.ratio * 100),
                    })}
                  </div>
                </>
              ) : (
                <div className="storage-health-meta">{t("storageUsageUnknown")}</div>
              )}
              {(health.status === "warning" || health.status === "critical") && (
                <div className="storage-health-hint">
                  <AlertTriangle size={13} />
                  {health.status === "critical" ? t("storageCriticalHint") : t("storageWarningHint")}
                </div>
              )}
              <div className="storage-health-foot">
                <span>
                  <ShieldCheck size={13} />
                  {health.persisted === true
                    ? t("storagePersisted")
                    : health.persisted === false
                      ? t("storageNotPersisted")
                      : t("storagePersistUnknown")}
                </span>
                {health.persisted === false && health.supported && (
                  <button type="button" className="cons-btn ghost" disabled={busy} onClick={() => void persistStorage()}>
                    {t("storagePersist")}
                  </button>
                )}
              </div>
            </div>
          )}

          {inspection && (
            <div className={`backup-preview ${inspection.ok ? "is-ok" : "is-error"}`}>
              <div className="backup-preview-head">
                <strong>{inspection.ok ? t("backupInspectOk") : t("backupInspectIssues")}</strong>
                {inspection.ok && <span>{t("backupInspectVersion", { version: inspection.summary.version })}</span>}
              </div>
              <p className="backup-dry-run-note">
                <ShieldCheck size={13} />
                <span>{t("backupInspectDryRunNote")}</span>
              </p>
              {inspection.ok ? (
                <>
                  <div className="backup-meta-grid">
                    <div>
                      <span>{t("backupInspectExportedAt")}</span>
                      <strong>{formatDateTime(inspection.summary.exportedAt)}</strong>
                    </div>
                    <div>
                      <span>{t("backupInspectTotal")}</span>
                      <strong>{inspection.summary.totalRecords}</strong>
                    </div>
                    <div>
                      <span>{t("backupInspectSourceDocs")}</span>
                      <strong>{t("backupInspectSourceDocsValue", {
                        count: inspection.summary.sourceDocumentCount,
                        size: formatBytes(inspection.summary.sourceDocumentBytes),
                      })}</strong>
                    </div>
                  </div>
                  <div className="backup-board-grid">
                    {BOARD_ROWS.map((board) => (
                      <div key={board.key}>
                        <span>{t(board.labelKey)}</span>
                        <strong>{inspection.summary.boards[board.key]}</strong>
                      </div>
                    ))}
                  </div>
                  {inspection.summary.warnings.length > 0 && (
                    <div className="backup-warning-list">
                      <strong>{t("backupInspectWarnings")}</strong>
                      {inspection.summary.warnings.map((warning) => <span key={warning}>{warning}</span>)}
                    </div>
                  )}
                </>
              ) : (
                <ul className="backup-issue-list">
                  {inspection.issues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              )}
            </div>
          )}

          <button
            type="button"
            className="cons-capture-btn backup-restore-button"
            disabled={busy || !inspection?.ok}
            onClick={() => void doRestore()}
          >
            <Upload size={14} /> {t("backupAllRestore")}
          </button>

          {report && (
            <div className={`backup-report is-${report.kind}`} role={report.kind === "error" ? "alert" : "status"}>
              <strong>{report.message}</strong>
              {report.details.map((detail) => <span key={detail}>{detail}</span>)}
            </div>
          )}
          {busy && <small style={{ color: "var(--text-muted)" }}>{t("backupBusy")}</small>}
        </div>
      </div>
    </div>
  );
}
