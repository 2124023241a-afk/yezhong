import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, Import, RefreshCw, Upload, XCircle } from "lucide-react";
import type { InvoiceT } from "./InvoiceHeader";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import { parseInvoiceCsvToItems, validateInvoiceCsv } from "../../lib/invoice/importers";
import type { ImportValidationResult, ImportedItem } from "../../lib/invoice/importers";

interface Props {
  t: InvoiceT;
  onImportItems: (items: ImportedItem[]) => void;
}

const FORMAT_LABELS: Record<ImportValidationResult["format"], InvoiceI18nKey> = {
  freee: "importFormatFreee",
  moneyforward: "importFormatMoneyForward",
  yayoi: "importFormatYayoi",
  generic: "importFormatGeneric",
  unknown: "importFormatUnknown",
};

export default function ImportPanel({ t, onImportItems }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ImportValidationResult | null>(null);
  const [rawText, setRawText] = useState("");
  const [imported, setImported] = useState(false);
  const [error, setError] = useState("");

  const handleFile = (file: File | undefined | null) => {
    if (!file) return;
    setError("");
    setResult(null);
    setImported(false);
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
    setFileName("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const errors = result?.issues.filter((issue) => issue.severity === "error") ?? [];
  const warnings = result?.issues.filter((issue) => issue.severity === "warning") ?? [];
  const importable = result && rawText ? parseInvoiceCsvToItems(rawText) : [];
  const canImport = result !== null && errors.length === 0 && importable.length > 0 && !imported;

  const doImport = () => {
    if (!importable.length) return;
    onImportItems(importable);
    setImported(true);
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

      {error && <p className="invoice-import-error"><AlertTriangle size={14} /> {error}</p>}

      {result && (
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
            <span className={errors.length ? "import-bad" : "import-ok"}>
              {errors.length ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
              {errors.length ? `${t("importErrors")}: ${errors.length}` : t("importNoIssues")}
            </span>
            {warnings.length > 0 && (
              <span className="import-warn"><AlertTriangle size={14} /> {t("importWarnings")}: {warnings.length}</span>
            )}
          </div>

          {result.issues.length > 0 && (
            <ul className="invoice-import-issues">
              {result.issues.map((issue, index) => (
                <li key={index} className={`issue-${issue.severity}`}>
                  {issue.severity === "error" ? <XCircle size={14} /> : <AlertTriangle size={14} />}
                  <span>{issue.row > 0 ? t("importRowLabel", { row: issue.row }) : ""}</span>
                  {issue.field ? <strong>{issue.field}:</strong> : null}
                  {issue.message}
                </li>
              ))}
            </ul>
          )}

          {importable.length > 0 && (
            <p className="invoice-import-ready">
              <CheckCircle2 size={14} /> {t("importReady", { count: importable.length })}
            </p>
          )}

          {canImport && (
            <button className="industry-pack-cta" onClick={doImport}>
              <Import size={14} /> {t("importConfirm")}
            </button>
          )}
          {imported && (
            <p className="invoice-import-ok-msg"><CheckCircle2 size={14} /> {t("importDone")}</p>
          )}
        </div>
      )}

      <p className="invoice-export-note"><FileUp size={14} /> {t("importHint")}</p>
    </section>
  );
}
