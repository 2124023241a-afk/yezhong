import { useCallback, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { useBilling } from "./BillingContext";
import { useAppLocale } from "./useAppLocale";
import { trackEvent } from "../lib/analytics";

interface Props {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  label: string;
  hint?: string;
  maxSizeMB?: number;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}
interface ProgressProps { percent: number; message: string; onCancel?: () =>void; }

let idCounter = 0;

export default function FileDropZone({ accept, multiple, onFiles, label, hint, maxSizeMB, inputRef }: Props) {
  const { fileSizeMB } = useBilling();
  const { t } = useAppLocale();
  const [dragOver, setDragOver] = useState(false);
  const [warning, setWarning] = useState("");
  const inputId = useRef(`dz-${++idCounter}`).current;
  const effectiveLimitMB = maxSizeMB ?? fileSizeMB;
  const limit = effectiveLimitMB * 1024 * 1024;
  const formats = accept.split(",").map((s) =>s.trim().replace(".", "").toUpperCase());

  const processFiles = useCallback((files: File[]) =>{
    const over = files.filter((f) =>f.size >limit);
    if (over.length) { setWarning(t("filesOverLimit", { count: over.length, mb: effectiveLimitMB })); return; }
    const totalLimit = effectiveLimitMB * 10 * 1024 * 1024;
    const total = files.reduce((sum, f) =>sum + f.size, 0);
    if (total > totalLimit) {
      setWarning(t("totalOverLimit", { limit: effectiveLimitMB * 10 }));
      return;
    }
    setWarning(""); if (files.length) {
      onFiles(files);
      trackEvent("file_selected", { count: files.length, sizeMB: Math.round(total / 1024 / 1024) });
    }
  }, [effectiveLimitMB, limit, onFiles, t]);

  const handleDrop = useCallback((e: React.DragEvent) =>{ e.preventDefault(); setDragOver(false); processFiles(Array.from(e.dataTransfer.files)); }, [processFiles]);
  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) =>{ const files = Array.from(e.target.files || []); processFiles(files); e.target.value = ""; }, [processFiles]);

  return (
    <div>
      <div className={`drop-zone ${dragOver ? "drag-over" : ""}`}
        onDragOver={(e) =>{ e.preventDefault(); setDragOver(true); }}
        onDragLeave={() =>setDragOver(false)}
        onDrop={handleDrop}>
        <input ref={inputRef} type="file" accept={accept} multiple={multiple} onChange={handleChange} id={inputId} />
        <label htmlFor={inputId} className="drop-label">
          <div className="drop-icon-wrap">
            <Upload size={40} strokeWidth={1.6} />
          </div>
          <span className="drop-title">{label}</span>
          <span className="drop-hint">{hint || t("dropOrClick")}</span>
          <div className="format-tags">
            {formats.slice(0, 4).map((f) =><span key={f} className="format-tag">{f}</span>)}
            {formats.length >4 && <span className="format-tag">+{formats.length - 4}</span>}
          </div>
        </label>
      </div>
      {warning && <div className="size-warning">{warning}</div>}
    </div>
  );
}

export function ProgressBar({ percent, message, onCancel }: ProgressProps) {
  return (
    <div className="progress-wrap">
      <div className="progress-bar"><div className="progress-fill" style={{ width: Math.min(100, Math.max(0, percent)) + "%" }} /></div>
      <span className="progress-msg">{message}</span>
      {onCancel && (
        <button className="progress-cancel" type="button" onClick={onCancel} aria-label="キャンセル" title="キャンセル">
          キャンセル
        </button>
      )}
    </div>
  );
}
