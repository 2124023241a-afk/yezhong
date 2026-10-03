import { useState } from "react";
import { Check, Cpu, Download, Gauge, ScanLine, X } from "lucide-react";
import { getOcrEngine, isPaddleModelReady, markPaddleModelReady, setOcrEngine, type OcrEngine } from "../lib/ocrSettings";
import { loadAiConfig } from "../lib/cloudAi";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
  onOpenAiSettings?: () => void;
}

// OCRエンジン設定。端内で完結。高精度= PaddleOCR PP-OCRv6（モデルDL要）、高速= Tesseract。
export default function OcrSettingsModal({ onClose, onOpenAiSettings }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [engine, setEngineState] = useState<OcrEngine>(getOcrEngine());
  const [ready, setReady] = useState(isPaddleModelReady());
  const [aiEnabled] = useState(() => !!loadAiConfig()?.enabled);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");

  const choose = (next: OcrEngine) => {
    if (next === "accurate" && !ready) return;
    setEngineState(next);
    setOcrEngine(next);
    toast("success", t("ocrEngineSaved"));
  };

  const download = async () => {
    setBusy(true);
    setProgress(0);
    setStatus("downloading");
    try {
      const { initPaddleOcr } = await import("../lib/ocrPaddle");
      await initPaddleOcr((m) => {
        setStatus(m.status);
        setProgress(m.progress);
      });
      markPaddleModelReady();
      setReady(true);
      setOcrEngine("accurate");
      setEngineState("accurate");
      toast("success", t("ocrModelReady"));
    } catch (err) {
      console.error(err);
      toast("error", t("ocrModelError"));
    } finally {
      setBusy(false);
    }
  };

  const pct = Math.round(progress * 100);

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("ocrSettingsTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><ScanLine size={16} /> {t("ocrSettingsTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("ocrSettingsDesc")}</p>

          <button
            type="button"
            className={"ocr-engine-card" + (engine === "fast" ? " active" : "")}
            onClick={() => choose("fast")}
          >
            <Gauge size={16} />
            <span className="ocr-engine-body">
              <strong>{t("ocrEngineFast")}</strong>
              <small>{t("ocrEngineFastDesc")}</small>
            </span>
            {engine === "fast" && <Check size={16} />}
          </button>

          <button
            type="button"
            className={"ocr-engine-card" + (engine === "accurate" ? " active" : "")}
            onClick={() => choose("accurate")}
            disabled={!ready && !busy}
          >
            <ScanLine size={16} />
            <span className="ocr-engine-body">
              <strong>{t("ocrEngineAccurate")}</strong>
              <small>{t("ocrEngineAccurateDesc")}</small>
            </span>
            {engine === "accurate" && <Check size={16} />}
          </button>

          {ready ? (
            <p className="ocr-model-ok"><Check size={14} /> {t("ocrModelReadyShort")}</p>
          ) : (
            <div className="ocr-download">
              <p className="ai-privacy-note">{t("ocrModelNote")}</p>
              {busy ? (
                <div className="ocr-progress-wrap">
                  <div className="ocr-progress"><div style={{ width: pct + "%" }} /></div>
                  <span>{status === "downloading" ? t("ocrDownloading") : t("ocrInitializing")} {pct}%</span>
                </div>
              ) : (
                <button type="button" className="btn-primary" onClick={() => void download()}>
                  <Download size={14} /> {t("ocrDownloadModel")}
                </button>
              )}
            </div>
          )}

          <div className="ocr-cloud-ai">
            <strong><Cpu size={14} /> {t("ocrCloudAiTitle")}</strong>
            <p>{aiEnabled ? t("ocrCloudAiOn") : t("ocrCloudAiOff")}</p>
            {!aiEnabled && onOpenAiSettings && (
              <button type="button" className="btn-secondary" onClick={onOpenAiSettings}>
                <Cpu size={14} /> {t("ocrCloudAiOpen")}
              </button>
            )}
          </div>
        </div>
        <div className="cons-modal-actions">
          <button type="button" className="cons-btn ghost" onClick={onClose}>{t("ocrClose")}</button>
        </div>
      </div>
    </div>
  );
}
