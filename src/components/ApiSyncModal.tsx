import { useState } from "react";
import { Server, Trash2, Upload, X } from "lucide-react";
import {
  API_EXPORT_BOARDS, clearApiSyncConfig, healthApiSync, loadApiSyncConfig, pushApiSync, saveApiSyncConfig,
  type ApiSyncConfig,
} from "../lib/apiSync";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
}

// セルフホストAPI連携: データを利用者のサーバーへ送り、取引先・会計システム向けに CSV を公開。
export default function ApiSyncModal({ onClose }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const saved = loadApiSyncConfig();
  const [url, setUrl] = useState(saved?.url || "");
  const [token, setToken] = useState(saved?.token || "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  const cfg = (): ApiSyncConfig => ({ url: url.trim(), token: token.trim() });

  const connect = async () => {
    if (!url.trim() || !token.trim()) {
      toast("info", t("apiSyncConfigRequired"));
      return;
    }
    setBusy(true);
    try {
      const h = await healthApiSync(cfg());
      saveApiSyncConfig(cfg());
      setStatus(`${t("apiSyncConnected")}: ${h.boards.join(", ") || "—"}`);
      toast("success", t("apiSyncConnected"));
    } catch (err) {
      console.error(err);
      setStatus("");
      toast("error", t("apiSyncConnectError"));
    } finally {
      setBusy(false);
    }
  };

  const push = async () => {
    setBusy(true);
    try {
      await pushApiSync(cfg());
      setStatus(t("apiSyncPushed"));
      toast("success", t("apiSyncPushed"));
    } catch (err) {
      console.error(err);
      toast("error", t("apiSyncPushError"));
    } finally {
      setBusy(false);
    }
  };

  const clearCfg = () => {
    clearApiSyncConfig();
    setUrl(""); setToken(""); setStatus("");
    toast("success", t("apiSyncCleared"));
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("apiSyncTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><Server size={16} /> {t("apiSyncTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("apiSyncDesc")}</p>
          <label>{t("apiSyncUrl")}
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com:4174" />
          </label>
          <label>{t("apiSyncToken")}
            <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="APIトークン" />
          </label>
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => void connect()}>
              <Server size={14} /> {t("apiSyncConnect")}
            </button>
            <button type="button" className="cons-capture-btn" disabled={busy || !saved} onClick={() => void push()}>
              <Upload size={14} /> {t("apiSyncPush")}
            </button>
            {saved && (
              <button type="button" className="cons-capture-btn" disabled={busy} onClick={clearCfg}>
                <Trash2 size={14} /> {t("apiSyncClear")}
              </button>
            )}
          </div>
          {status && <small style={{ color: "var(--accent-strong)" }}>{status}</small>}
          <div className="api-export-hint">
            <strong>{t("apiSyncExportTitle")}</strong>
            {API_EXPORT_BOARDS.map((b) => (
              <span key={b.id}>{b.label}: <code>/api/export/{b.id}.csv</code></span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
