import { useState } from "react";
import { Cpu, Trash2, X } from "lucide-react";
import { clearAiConfig, loadAiConfig, saveAiConfig } from "../lib/cloudAi";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
  onSaved?: () => void;
}

// AI高精度抽出の設定（デフォルトは端内OCR。有効化時のみ画像を送信）。
export default function AiSettingsModal({ onClose, onSaved }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const saved = loadAiConfig();
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [endpoint, setEndpoint] = useState(saved?.endpoint || "https://api.openai.com/v1");
  const [key, setKey] = useState(saved?.key || "");
  const [model, setModel] = useState(saved?.model || "gpt-4o-mini");

  const save = () => {
    if (enabled && (!endpoint.trim() || !key.trim() || !model.trim())) {
      toast("info", t("aiConfigRequired"));
      return;
    }
    saveAiConfig({ enabled, endpoint: endpoint.trim(), key: key.trim(), model: model.trim() });
    toast("success", t("aiConfigSaved"));
    onSaved?.();
    onClose();
  };

  const clear = () => {
    clearAiConfig();
    toast("success", t("aiConfigCleared"));
    onClose();
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("aiSettingsTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><Cpu size={16} /> {t("aiSettingsTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("aiSettingsDesc")}</p>
          <label className="cons-check-row">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>{t("aiEnabled")}</span>
          </label>
          {enabled && (
            <>
              <label>{t("aiEndpoint")}
                <input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://api.openai.com/v1" />
              </label>
              <label>{t("aiKey")}
                <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-..." />
              </label>
              <label>{t("aiModel")}
                <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-4o-mini" />
              </label>
              <p className="ai-privacy-note">{t("aiPrivacyNote")}</p>
            </>
          )}
        </div>
        <div className="cons-modal-actions">
          {saved && (
            <button className="cons-btn ghost danger" onClick={clear}><Trash2 size={14} /> {t("aiClear")}</button>
          )}
          <button className="cons-btn ghost" onClick={onClose}>{t("aiCancel")}</button>
          <button className="btn-primary" onClick={save}>{t("aiSave")}</button>
        </div>
      </div>
    </div>
  );
}
