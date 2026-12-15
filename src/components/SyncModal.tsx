import { useMemo, useState } from "react";
import { AlertTriangle, CloudDownload, CloudUpload, Plug, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import {
  clearWebdavConfig, forgetWebdavBaseline, listBackups, loadLastSyncedName, loadWebdavConfig, pullBackup,
  pushBackup, saveWebdavConfig, testWebdav, WebdavPushConflictError,
  type PushConflict, type SyncEntry, type WebdavConfig,
} from "../lib/syncWebdav";
import { parseBackupNameTimestamp, summarizeSyncEntries } from "../lib/syncWebdavCore";
import { formatBytes } from "../lib/storageHealth";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
  onRestored?: () => void;
}

const PREFIX = "gyoshu-ai-backup-";
const SUFFIX = ".enc.json";

function entryTime(entry: SyncEntry): number | null {
  if (entry.lastModified) {
    const parsed = Date.parse(entry.lastModified);
    if (Number.isFinite(parsed)) return parsed;
  }
  return parseBackupNameTimestamp(entry.name, PREFIX, SUFFIX);
}

function formatRemoteTime(entry: SyncEntry): string {
  const timestamp = entryTime(entry);
  if (timestamp === null) return entry.name.replace(PREFIX, "").replace(SUFFIX, "");
  return new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" }).format(timestamp);
}

// WebDAV（Nextcloud等）へ暗号化バックアップを同期し、複数端末で共有する。
export default function SyncModal({ onClose, onRestored }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [initialConfig] = useState(() => loadWebdavConfig());
  const [url, setUrl] = useState(initialConfig?.url || "");
  const [user, setUser] = useState(initialConfig?.user || "");
  const [pass, setPass] = useState(initialConfig?.pass || "");
  const [backupPassword, setBackupPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState(Boolean(initialConfig));
  const [listLoaded, setListLoaded] = useState(false);
  const [entries, setEntries] = useState<SyncEntry[]>([]);
  const [lastSynced, setLastSynced] = useState(() => initialConfig ? loadLastSyncedName(initialConfig) : null);
  const [conflict, setConflict] = useState<PushConflict | null>(null);
  const [notice, setNotice] = useState("");

  const summary = useMemo(() => summarizeSyncEntries(entries), [entries]);
  const cfg = (): WebdavConfig => ({ url: url.trim(), user: user.trim(), pass });

  const refreshList = async (showError = true): Promise<boolean> => {
    if (!configured) return false;
    try {
      const list = await listBackups(cfg());
      setEntries(list);
      setListLoaded(true);
      return true;
    } catch (err) {
      console.error(err);
      if (showError) {
        toast("error", `${t("syncListError")}: ${err instanceof Error ? err.message : ""}`.trim());
      }
      return false;
    }
  };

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
      setConfigured(true);
      setLastSynced(loadLastSyncedName(cfg()));
      toast("success", t("syncConnected"));
      await refreshList();
    } catch (err) {
      console.error(err);
      toast("error", t("syncConnectError"));
    } finally {
      setBusy(false);
    }
  };

  const doPush = async (force = false) => {
    if (!configured) {
      toast("info", t("syncConfigRequired"));
      return;
    }
    if (!backupPassword) {
      toast("info", t("syncBackupPasswordRequired"));
      return;
    }
    setBusy(true);
    setConflict(null);
    setNotice("");
    try {
      const result = await pushBackup(cfg(), backupPassword, { force });
      setLastSynced(result.name);
      if (result.pruneFailures.length) {
        const message = t("syncPruneFailed", { names: result.pruneFailures.join(", ") });
        setNotice(message);
        toast("info", t("syncPrunePartial"));
      }
      toast("success", `${t("syncPushed")} (${result.name})`);
      await refreshList(false);
    } catch (err) {
      console.error(err);
      if (err instanceof WebdavPushConflictError) {
        setConflict(err.conflict);
      } else {
        toast("error", `${t("syncPushError")}: ${err instanceof Error ? err.message : ""}`.trim());
      }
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
    setNotice("");
    try {
      const result = await pullBackup(cfg(), name, backupPassword);
      setConflict(null);
      setLastSynced(loadLastSyncedName(cfg()));
      toast("success", t("syncRestoredWithCount", { count: result.summary.totalRecords }));
      await refreshList(false);
      onRestored?.();
    } catch (err) {
      console.error(err);
      toast("error", err instanceof Error ? err.message : t("syncPullError"));
    } finally {
      setBusy(false);
    }
  };

  const forcePush = () => {
    if (!window.confirm(t("syncConflictForceConfirm"))) return;
    void doPush(true);
  };

  const clearCfg = () => {
    forgetWebdavBaseline(cfg());
    clearWebdavConfig();
    setUrl(""); setUser(""); setPass(""); setEntries([]); setConflict(null);
    setConfigured(false); setListLoaded(false); setLastSynced(null); setNotice("");
    toast("success", t("syncCleared"));
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal sync-modal" {...dialog} aria-label={t("syncTitle")} onClick={(e) => e.stopPropagation()}>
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
            {configured && (
              <button type="button" className="cons-capture-btn" disabled={busy} onClick={clearCfg}>
                <Trash2 size={14} /> {t("syncClear")}
              </button>
            )}
          </div>

          <label>{t("syncBackupPassword")}
            <input type="password" value={backupPassword} onChange={(e) => setBackupPassword(e.target.value)} placeholder="••••••••" />
          </label>
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy || !configured} onClick={() => void doPush()}>
              <CloudUpload size={14} /> {t("syncPush")}
            </button>
            <button type="button" className="cons-capture-btn" disabled={busy || !configured} onClick={() => void refreshList()}>
              <RefreshCw size={14} /> {t("syncList")}
            </button>
          </div>

          {lastSynced && (
            <small className="sync-baseline">{t("syncLastSync")}: {formatRemoteTime({ name: lastSynced, size: 0, lastModified: null })}</small>
          )}

          {listLoaded && (
            <div className="sync-summary" aria-label={t("syncSummary")}>
              <div>
                <span>{t("syncCount")}</span>
                <strong>{summary.count}</strong>
              </div>
              <div>
                <span>{t("syncTotalSize")}</span>
                <strong>{formatBytes(summary.totalSize)}</strong>
              </div>
              <div>
                <span>{t("syncLatest")}</span>
                <strong>{summary.latest ? formatRemoteTime(summary.latest) : "—"}</strong>
              </div>
            </div>
          )}

          {conflict && (
            <div className="sync-conflict" role="alert">
              <div className="sync-conflict-head">
                <ShieldAlert size={18} />
                <strong>{t("syncConflictTitle")}</strong>
              </div>
              <p>{conflict.reason === "unseen-remote" ? t("syncUnseenRemote") : t("syncRemoteChanged")}</p>
              <div className="sync-conflict-meta">
                {formatRemoteTime(conflict.latest)} / {formatBytes(conflict.latest.size)}
              </div>
              <div className="cons-capture-actions">
                <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => void doPull(conflict.latest.name)}>
                  <CloudDownload size={14} /> {t("syncConflictPull")}
                </button>
                <button type="button" className="cons-capture-btn danger" disabled={busy} onClick={forcePush}>
                  <AlertTriangle size={14} /> {t("syncConflictForce")}
                </button>
                <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => setConflict(null)}>
                  {t("syncConflictCancel")}
                </button>
              </div>
            </div>
          )}

          {notice && <small className="sync-notice">{notice}</small>}

          {listLoaded && entries.length === 0 && <small className="sync-empty">{t("syncNoBackups")}</small>}
          {entries.length > 0 && (
            <div className="cons-log-list sync-list">
              {entries.map((entry) => (
                <div key={entry.name} className="cons-log-card">
                  <div className="cons-log-body">
                    <p className="cons-log-work">{formatRemoteTime(entry)}</p>
                    <div className="cons-log-meta">
                      <span>{entry.size > 0 ? formatBytes(entry.size) : t("syncSizeUnknown")}</span>
                    </div>
                  </div>
                  <button type="button" className="cons-btn ghost" disabled={busy} onClick={() => void doPull(entry.name)}>
                    {t("syncPull")}
                  </button>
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
