import { memo, useRef  } from "react";
import { ArchiveRestore, Camera, ClipboardPaste, Crown, Pause, Play, Trash2, Upload } from "lucide-react";
import FileDropZone from "../FileDropZone";
import type { InvoiceBatch } from "../../lib/invoice/types";
import type { InvoiceT } from "./InvoiceHeader";
import { trackEvent } from "../../lib/analytics";

interface Props {
  t: InvoiceT;
  filesCount: number;
  batchName: string;
  batches: InvoiceBatch[];
  batchCounts: Record<string, number>;
  activeBatchId: string;
  onBatchNameChange: (name: string) => void;
  onSelectBatch: (id: string) => void;
  onCreateBatch: () => void;
  onFiles: (files: File[]) => void;
  onPaste: (files: File[]) => void;
  onProcess: () => void;
  onTogglePause: () => void;
  onClear: () => void;
  trashCount: number;
  onOpenTrash: () => void;
  onUpgrade: () => void;
  onDemo: () => void;
  processing: boolean;
  paused: boolean;
  quotaLabel: string;
  progress: { done: number; total: number };
}

function UploadPanel({
  t,
  filesCount,
  batchName,
  batches,
  batchCounts,
  activeBatchId,
  onBatchNameChange,
  onSelectBatch,
  onCreateBatch,
  onFiles,
  onPaste,
  onProcess,
  onTogglePause,
  onClear,
  trashCount,
  onOpenTrash,
  onUpgrade,
  onDemo,
  processing,
  paused,
  quotaLabel,
  progress,
}: Props) {
  const dropInputRef = useRef<HTMLInputElement>(null);
  return (
    <section className="invoice-upload">
      <FileDropZone
        accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp"
        multiple
        onFiles={onFiles}
        label={t("uploadTitle")}
        hint={t("uploadHint")}
        inputRef={dropInputRef}
      />
      {filesCount === 0 && (
        <div className="invoice-guide">
          <div className="invoice-guide-steps">
            <span className="invoice-guide-label">{t("firstTimeGuide")}</span>
            <span>{t("guideUpload")}</span>
            <i aria-hidden="true">→</i>
            <span>{t("guideProcess")}</span>
            <i aria-hidden="true">→</i>
            <span>{t("guideExport")}</span>
          </div>
          <button className="btn-secondary" type="button" onClick={() => dropInputRef.current?.click()}>
            <Upload size={14} /> {t("selectFiles")}
          </button>
        </div>
      )}
      <div className="invoice-upload-tools">
        <div className="invoice-paste" role="button" tabIndex={0} aria-label={t("pasteHint")} onPaste={(e) => {
          const files = Array.from(e.clipboardData?.files || []);
          if (files.length) {
            onPaste(files);
            trackEvent("invoice_files_selected", { source: "paste", count: files.length });
          }
        }}>
          <ClipboardPaste size={14} />
          <span>{t("pasteHint")}</span>
        </div>
        <label className="invoice-camera">
          <Camera size={14} />
          <span>{t("cameraCapture")}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) {
                onFiles(files);
                trackEvent("invoice_files_selected", { source: "camera", count: files.length });
              }
              e.target.value = "";
            }}
          />
        </label>
        {trashCount > 0 && (
          <button type="button" className="invoice-trash-open" onClick={onOpenTrash} title={t("trashTitle")}>
            <ArchiveRestore size={14} />
            <span>{t("trash")} ({trashCount})</span>
          </button>
        )}
      </div>

      {filesCount > 0 && (
        <div className="invoice-batch-controls">
          <label>
            <span>{t("batchName")}</span>
            <input value={batchName} onChange={(e) => onBatchNameChange(e.target.value)} placeholder={t("batchName")} />
          </label>
          <label>
            <span>{t("batch")}</span>
            <select
              value={activeBatchId}
              onChange={(e) => {
                if (e.target.value === "__new__") onCreateBatch();
                else onSelectBatch(e.target.value);
              }}
            >
              <option value="">{t("allBatches")}</option>
              {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.name}{batch.status === "done" ? `（${t("batchDone")}）` : ""}
              </option>
              ))}
              <option value="__new__">{t("newBatch")}</option>
            </select>
          </label>
          <div className="invoice-batch-actions">
            {!processing ? (
              <button onClick={onProcess}><Play size={14} /> {t("start")}</button>
            ) : (
              <button className="btn-secondary" onClick={onTogglePause}>
                {paused ? <><Play size={14} /> {t("resume")}</> : <><Pause size={14} /> {t("pause")}</>}
              </button>
            )}
            <button className="btn-secondary" onClick={onClear}><Trash2 size={14} /> {t("clearAll")}</button>
          </div>
          {processing && (
            <div className="invoice-progress">
              <div className="progress-bar"><div className="progress-fill" style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : "0%" }} /></div>
              <span>{t("progress", { done: progress.done, total: progress.total })}</span>
            </div>
          )}
          {batches.length > 0 && (
            <div className="invoice-batch-status-list">
              {batches.map((batch) => (
                <div key={batch.id} className={"invoice-batch-status status-" + batch.status}>
                  <span className="invoice-batch-status-dot" />
                  <span className="invoice-batch-status-name">{batch.name}</span>
                  <span className="invoice-batch-status-count">{batchCounts[batch.id] || 0}</span>
                  <span className="invoice-batch-status-label">
                    {batch.status === "done"
                      ? t("batchDone")
                      : batch.status === "review"
                        ? t("batchReview")
                        : t("batchProcessing")}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="invoice-quota">
            <span>{quotaLabel}</span>
            <button className="btn-secondary" onClick={onUpgrade}><Crown size={14} /> {t("upgrade")}</button>
            <button className="btn-demo" onClick={onDemo}>{t("useDemo")}</button>
          </div>
        </div>
      )}
    </section>
  );
}


export default memo(UploadPanel);
