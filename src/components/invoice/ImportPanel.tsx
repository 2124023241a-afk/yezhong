import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileUp, Import, RefreshCw, Undo2, Upload, XCircle } from "lucide-react";
import type { InvoiceT } from "./InvoiceHeader";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import {
  buildImportPreflight,
  importReportCsv,
  validateInvoiceCsv,
} from "../../lib/invoice/importers";
import type {
  ExistingImportItem,
  ImportApplySummary,
  ImportPreflight,
  ImportUndoFailure,
  ImportUndoHandle,
  ImportUndoResult,
  ImportValidationResult,
  ImportedItem,
} from "../../lib/invoice/importers";

interface Props {
  t: InvoiceT;
  existingItems: ExistingImportItem[];
  onImportItems: (items: ImportedItem[], summary: ImportApplySummary) => ImportUndoHandle | null;
  onUndoImport: (handle: ImportUndoHandle) => ImportUndoResult;
}

const FORMAT_LABELS: Record<ImportValidationResult["format"], InvoiceI18nKey> = {
  freee: "importFormatFreee",
  moneyforward: "importFormatMoneyForward",
  yayoi: "importFormatYayoi",
  generic: "importFormatGeneric",
  unknown: "importFormatUnknown",
};

const MAX_VISIBLE_ISSUES = 16;

const UNDO_FAILURE_KEYS: Record<ImportUndoFailure, InvoiceI18nKey> = {
  expired: "importUndoExpired",
  protected: "importUndoProtected",
  unavailable: "importUndoUnavailable",
};

export default function ImportPanel({ t, existingItems, onImportItems, onUndoImport }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ImportValidationResult | null>(null);
  const [rawText, setRawText] = useState("");
  const [imported, setImported] = useState(false);
  const [applied, setApplied] = useState<{ preflight: ImportPreflight; summary: ImportApplySummary } | null>(null);
  const [undoHandle, setUndoHandle] = useState<ImportUndoHandle | null>(null);
  const [undoResult, setUndoResult] = useState<ImportUndoResult | null>(null);
  const [error, setError] = useState("");

  const preflight = useMemo(
    () => (rawText ? buildImportPreflight(rawText, existingItems) : null),
    [existingItems, rawText]
  );

  const handleFile = (file: File | undefined | null) => {
    if (!file) return;
    setError("");
    setResult(null);
    setImported(false);
    setApplied(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        setRawText(text);
        setResult(validateInvoiceCsv(text));
      } catch (err) {
        setError(err instanceof Error ? err.message : "CSV parse error");
      }
    };
    reader.onerror = () => setError("File read error");
    reader.readAsText(file, "utf-8");
  };

  const reset = () => {
    setResult(null);
    setRawText("");
    setImported(false);
    setApplied(null);
    setUndoHandle(null);
    setUndoResult(null);
    setFileName("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const globalErrors = result?.issues.filter(
    (issue) => issue.severity === "error" && issue.row === 0
  ) ?? [];
  const warnings = result?.issues.filter((issue) => issue.severity === "warning") ?? [];
  // 取込後は帳簿が増えて再判定結果が変わるため、実行時の検査結果を保持して表示する。
  const activePreflight = imported ? (applied?.preflight ?? preflight) : preflight;
  const importable = activePreflight?.rows ?? [];
  const existingDuplicates = activePreflight?.duplicates.filter((row) => row.reason === "existing").length ?? 0;
  const fileDuplicates = activePreflight?.duplicates.filter((row) => row.reason === "file").length ?? 0;
  const failedRows = activePreflight?.failedRows.length ?? 0;
  const canImport = result !== null && globalErrors.length === 0 && importable.length > 0 && !imported;
  const visibleIssues = result
    ? [...result.issues].sort((a, b) => a.row - b.row).slice(0, MAX_VISIBLE_ISSUES)
    : [];
  const hiddenIssueCount = (result?.issues.length ?? 0) - visibleIssues.length;

  const doImport = () => {
    if (!preflight || !importable.length || globalErrors.length) return;
    const summary: ImportApplySummary = {
      imported: importable.length,
      skipped: preflight.duplicates.length,
      failed: preflight.failedRows.length,
    };
    setApplied({ preflight, summary });
    const handle = onImportItems(importable.map((row) => row.item), summary);
    setUndoHandle(handle);
    setUndoResult(null);
    setImported(true);
  };

  const undoImport = () => {
    if (!undoHandle) return;
    const undo = onUndoImport(undoHandle);
    setUndoHandle(null);
    setUndoResult(undo);
    if (undo.ok) {
      setImported(false);
      setApplied(null);
    }
  };

  const downloadReport = () => {
    if (!activePreflight) return;
    const csv = importReportCsv(activePreflight, true);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CSV取込結果-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="invoice-import">
      <h3>{t("importTitle")}</h3>
      <p className="invoice-export-note">{t("importHint")}</p>

      <div className="invoice-import-actions">
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          style={{ display: "none" }}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <button className="btn-primary" onClick={() => inputRef.current?.click()}>
          <Upload size={14} /> {fileName ? t("importFileSelected", { name: fileName }) : t("importSelectFile")}
        </button>
        {result && (
          <button className="btn-secondary" onClick={reset}>
            <RefreshCw size={14} /> {t("importReset")}
          </button>
        )}
      </div>

      {undoHandle && !undoResult && (
        <div className="invoice-import-undo">
          <button type="button" className="btn-secondary" onClick={undoImport}>
            <Undo2 size={14} /> {t("importUndo")}
          </button>
        </div>
      )}
      {undoResult && (
        <p className={"invoice-import-undo-state " + (undoResult.ok ? "ok" : "error")} role="status">
          {undoResult.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          {undoResult.ok ? t("importUndoDone") : t(UNDO_FAILURE_KEYS[undoResult.reason])}
        </p>
      )}

      {error && <p className="invoice-import-error"><AlertTriangle size={14} /> {error}</p>}

      {result && activePreflight && (
        <div className="invoice-import-result">
          <div className="invoice-import-summary">
            <span><CheckCircle2 size={14} /> {t("importFormat")}: {t(FORMAT_LABELS[result.format])}</span>
            <span>{t("importTotalRows")}: {result.totalRows}</span>
            <span>{t("importParsedRows")}: {result.parsedRows}</span>
            {(result.format === "moneyforward" || result.format === "yayoi") && (
              <>
                <span>{t("importDebit")}: {result.debitTotal.toLocaleString()}</span>
                <span>{t("importCredit")}: {result.creditTotal.toLocaleString()}</span>
                <span className={result.balanced ? "import-ok" : "import-bad"}>
                  {result.balanced ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  {result.balanced ? t("importBalanced") : t("importNotBalanced", { diff: Math.abs(result.debitTotal - result.creditTotal).toLocaleString() })}
                </span>
              </>
            )}
            <span className={globalErrors.length ? "import-bad" : "import-ok"}>
              {globalErrors.length ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
              {globalErrors.length ? `${t("importErrors")}: ${globalErrors.length}` : t("importNoIssues")}
            </span>
            {existingDuplicates > 0 && (
              <span className="import-warn">{t("importSkippedExisting", { count: existingDuplicates })}</span>
            )}
            {fileDuplicates > 0 && (
              <span className="import-warn">{t("importSkippedFile", { count: fileDuplicates })}</span>
            )}
            {failedRows > 0 && (
              <span className="import-bad"><XCircle size={14} /> {t("importFailedRows", { count: failedRows })}</span>
            )}
            {warnings.length > 0 && (
              <span className="import-warn"><AlertTriangle size={14} /> {t("importWarnings")}: {warnings.length}</span>
            )}
          </div>

          {globalErrors.length > 0 && (
            <p className="invoice-import-error"><XCircle size={14} /> {t("importGlobalBlocked")}</p>
          )}

          {visibleIssues.length > 0 && (
            <ul className="invoice-import-issues">
              {visibleIssues.map((issue, index) => (
                <li key={`${issue.row}-${issue.field || ""}-${index}`} className={`issue-${issue.severity}`}>
                  {issue.severity === "error" ? <XCircle size={14} /> : <AlertTriangle size={14} />}
                  <span>{issue.row > 0 ? t("importRowLabel", { row: issue.row }) : ""}</span>
                  {issue.field ? <strong>{issue.field}:</strong> : null}
                  {issue.message}
                </li>
              ))}
            </ul>
          )}
          {hiddenIssueCount > 0 && (
            <p className="invoice-import-more">{t("importMoreIssues", { count: hiddenIssueCount })}</p>
          )}

          {importable.length > 0 && !imported && (
            <p className="invoice-import-ready">
              <CheckCircle2 size={14} /> {t("importReady", { count: importable.length })}
            </p>
          )}
          {failedRows > 0 && !imported && (
            <p className="invoice-import-note"><AlertTriangle size={14} /> {t("importPartialHint")}</p>
          )}

          {canImport && (
            <button className="industry-pack-cta" onClick={doImport}>
              <Import size={14} /> {t("importConfirm")}
            </button>
          )}
          {imported && (
            <div className="invoice-import-complete">
              <p className="invoice-import-ok-msg">
                <CheckCircle2 size={14} />
                {t("importDoneWithSummary", {
                  imported: importable.length,
                  skipped: applied?.summary.skipped ?? activePreflight.duplicates.length,
                  failed: applied?.summary.failed ?? activePreflight.failedRows.length,
                })}
              </p>
              <button className="btn-secondary" onClick={downloadReport}>
                <Download size={14} /> {t("importReportDownload")}
              </button>
            </div>
          )}
        </div>
      )}

      <p className="invoice-export-note"><FileUp size={14} /> {t("importHint")}</p>
    </section>
  );
}
