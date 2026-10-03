import { useState } from "react";
import { CloudUpload, CloudDownload, Plug, Trash2, X } from "lucide-react";
import {
  clearWebdavConfig, listBackups, loadWebdavConfig, pullBackup, pushBackup, saveWebdavConfig, testWebdav,
  type SyncEntry, type WebdavConfig,
} from "../lib/syncWebdav";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
  onRestored?: () => void;
}

// WebDAV（Nextcloud等）へ暗号化バックアップを同期し、複数端末で共有する。
export default function SyncModal({ onClose, onRestored }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const saved = loadWebdavConfig();
  const [url, setUrl] = useState(saved?.url || "");
  const [user, setUser] = useState(saved?.user || "");
  const [pass, setPass] = useState(saved?.pass || "");
  const [backupPassword, setBackupPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [entries, setEntries] = useState<SyncEntry[]>([]);

  const cfg = (): WebdavConfig => ({ url: url.trim(), user: user.trim(), pass });

  const connect = async () => {
    if (!url.trim() || !user.trim() || !pass) {
      toast("info", t("syncConfigRequired"));
      return;
    }
    setBusy(true);
    try {
      const ok = await testWebdav(cfg());
      if (!ok) throw new Error("接続失敗");
      saveWebdavConfig(cfg());
      toast("success", t("syncConnected"));
      await refreshList();
    } catch (err) {
      console.error(err);
      toast("error", t("syncConnectError"));
    } finally {
      setBusy(false);
    }
  };

  const refreshList = async () => {
    const c = cfg();
    try {
      const list = await listBackups(c);
      setEntries(list);
    } catch {}
  };

  const doPush = async () => {
    if (!backupPassword) {
      toast("info", t("syncBackupPasswordRequired"));
      return;
    }
    setBusy(true);
    try {
      const name = await pushBackup(cfg(), backupPassword);
      toast("success", `${t("syncPushed")} (${name})`);
      await refreshList();
    } catch (err) {
      console.error(err);
      toast("error", t("syncPushError"));
    } finally {
      setBusy(false);
    }
  };

  const doPull = async (name: string) => {
    if (!backupPassword) {
      toast("info", t("syncBackupPasswordRequired"));
      return;
    }
    if (!window.confirm(t("syncPullConfirm"))) return;
    setBusy(true);
    try {
      await pullBackup(cfg(), name, backupPassword);
      toast("success", t("syncRestored"));
      onRestored?.();
    } catch (err) {
      console.error(err);
      toast("error", err instanceof Error ? err.message : t("syncPullError"));
    } finally {
      setBusy(false);
    }
  };

  const clearCfg = () => {
    clearWebdavConfig();
    setUrl(""); setUser(""); setPass(""); setEntries([]);
    toast("success", t("syncCleared"));
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("syncTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><CloudUpload size={16} /> {t("syncTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("syncDesc")}</p>
          <label>{t("syncUrl")}
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://nextcloud.example.com/remote.php/dav/files/user/" />
          </label>
          <div className="cons-form-row">
            <label>{t("syncUser")}
              <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" />
            </label>
            <label>{t("syncPass")}
              <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
            </label>
          </div>
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => void connect()}>
              <Plug size={14} /> {t("syncConnect")}
            </button>
            {saved && (
              <button type="button" className="cons-capture-btn" disabled={busy} onClick={clearCfg}>
                <Trash2 size={14} /> {t("syncClear")}
              </button>
            )}
          </div>

          <label>{t("syncBackupPassword")}
            <input type="password" value={backupPassword} onChange={(e) => setBackupPassword(e.target.value)} placeholder="••••••••" />
          </label>
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy || !saved} onClick={() => void doPush()}>
              <CloudUpload size={14} /> {t("syncPush")}
            </button>
            <button type="button" className="cons-capture-btn" disabled={busy || !saved} onClick={() => void refreshList()}>
              <CloudDownload size={14} /> {t("syncList")}
            </button>
          </div>

          {entries.length > 0 && (
            <div className="cons-log-list">
              {entries.map((e) => (
                <div key={e.name} className="cons-log-card">
                  <div className="cons-log-body">
                    <p className="cons-log-work">{e.name.replace(/^gyoshu-ai-backup-/, "").replace(/\.enc\.json$/, "")}</p>
                  </div>
                  <button type="button" className="cons-btn ghost" onClick={() => void doPull(e.name)}>{t("syncPull")}</button>
                </div>
              ))}
            </div>
          )}
          {busy && <small style={{ color: "var(--text-muted)" }}>{t("backupBusy")}</small>}
        </div>
      </div>
    </div>
  );
}
