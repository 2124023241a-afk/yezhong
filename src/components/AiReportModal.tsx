import { useEffect, useState } from "react";
import { Copy, Cpu, LoaderCircle, X } from "lucide-react";
import { cloudAiText, loadAiConfig } from "../lib/cloudAi";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  prompt: string;
  onClose: () => void;
}

// AI月次レポート生成（設定したAI API で月次データを文章化）。
export default function AiReportModal({ prompt, onClose }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const cfg = loadAiConfig();
    if (!cfg?.enabled) {
      setBusy(false);
      setError(t("aiReportNotConfigured"));
      return;
    }
    cloudAiText(prompt, cfg)
      .then((r) => {
        if (!cancelled) {
          setText(r);
          setBusy(false);
        }
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setError(t("aiReportError"));
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [prompt, t]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("success", t("aiReportCopied"));
    } catch {
      toast("error", t("aiReportCopyError"));
    }
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("aiReportTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><Cpu size={16} /> {t("aiReportTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="ai-report-body">
          {busy ? (
            <div className="cons-empty small"><LoaderCircle size={24} className="spin" /><p>{t("aiReportBusy")}</p></div>
          ) : error ? (
            <p className="ai-report-error">{error}</p>
          ) : (
            <pre className="ai-report-text">{text}</pre>
          )}
        </div>
        <div className="cons-modal-actions">
          {!busy && !error && (
            <button className="cons-btn ghost" onClick={() => void copy()}><Copy size={14} /> {t("aiReportCopy")}</button>
          )}
          <button className="cons-btn ghost" onClick={onClose}>{t("aiReportClose")}</button>
        </div>
      </div>
    </div>
  );
}
