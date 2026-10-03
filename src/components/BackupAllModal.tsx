import { useRef, useState } from "react";
import { DatabaseBackup, Download, Upload, X } from "lucide-react";
import { backupAllEncrypted, restoreAllFromEncrypted } from "../lib/backupAll";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
  onRestored?: () => void;
}

// 全ボードの暗号化バックアップ/復元（端末内・パスワードは端末のみ）。
export default function BackupAllModal({ onClose, onRestored }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);

  const doBackup = async () => {
    if (!password) {
      toast("info", t("backupPasswordRequired"));
      return;
    }
    setBusy(true);
    try {
      await backupAllEncrypted(password);
      toast("success", t("backupAllDone"));
    } catch (err) {
      console.error(err);
      toast("error", t("backupAllError"));
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async (file: File | undefined) => {
    if (!file) return;
    if (!password) {
      toast("info", t("backupPasswordRequired"));
      return;
    }
    if (!window.confirm(t("backupRestoreConfirm"))) {
      if (restoreRef.current) restoreRef.current.value = "";
      return;
    }
    setBusy(true);
    try {
      await restoreAllFromEncrypted(file, password);
      toast("success", t("backupRestored"));
      onRestored?.();
    } catch (err) {
      console.error(err);
      toast("error", err instanceof Error ? err.message : t("backupRestoreError"));
    } finally {
      setBusy(false);
      if (restoreRef.current) restoreRef.current.value = "";
    }
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("backupAllTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><DatabaseBackup size={16} /> {t("backupAllTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("backupAllDesc")}</p>
          <label>{t("backupPassword")}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </label>
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => void doBackup()}>
              <Download size={14} /> {t("backupAllExport")}
            </button>
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => restoreRef.current?.click()}>
              <Upload size={14} /> {t("backupAllRestore")}
            </button>
            <input ref={restoreRef} type="file" accept=".json,application/json" hidden onChange={(e) => void doRestore(e.target.files?.[0])} />
          </div>
          {busy && <small style={{ color: "var(--text-muted)" }}>{t("backupBusy")}</small>}
        </div>
      </div>
    </div>
  );
}
