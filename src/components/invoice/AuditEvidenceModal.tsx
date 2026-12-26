import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  FileCheck2,
  FileText,
  LoaderCircle,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import type { InvoiceT } from "./InvoiceHeader";
import type { InvoiceItem } from "../../lib/invoice/types";
import type { CorrectionLogEntry } from "../../lib/invoice/localDb";
import { verifyAuditIntegrity, type AuditIntegrityResult } from "../../lib/invoice/auditTrail";
import {
  auditEvidenceMonths,
  buildAuditEvidencePreview,
} from "../../lib/invoice/auditEvidencePackage";
import { useModalA11y } from "../useModalA11y";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  corrections: CorrectionLogEntry[];
  sourceFileIds: ReadonlySet<string>;
  operator: string;
  onGenerate: (month: string) => Promise<string>;
  onClose: () => void;
}

export default function AuditEvidenceModal({
  t,
  items,
  corrections,
  sourceFileIds,
  operator,
  onGenerate,
  onClose,
}: Props) {
  const dialog = useModalA11y();
  const currentMonth = new Date().toISOString().slice(0, 7);
  const months = useMemo(() => auditEvidenceMonths(items), [items]);
  const [month, setMonth] = useState(() => months[0] || currentMonth);
  const preview = useMemo(
    () => buildAuditEvidencePreview(items, corrections, month),
    [corrections, items, month]
  );
  const originalsIncluded = useMemo(
    () => preview.items.filter((item) => sourceFileIds.has(item.id)).length,
    [preview.items, sourceFileIds]
  );
  const originalsMissing = preview.items.length - originalsIncluded;
  const [audit, setAudit] = useState<AuditIntegrityResult | null>(null);
  const [checking, setChecking] = useState(true);
  const [auditError, setAuditError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatedName, setGeneratedName] = useState("");
  const [generateError, setGenerateError] = useState("");

  useEffect(() => {
    setGeneratedName("");
    setGenerateError("");
  }, [month]);

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    setAuditError("");
    void verifyAuditIntegrity(preview.items)
      .then((result) => {
        if (!cancelled) setAudit(result);
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) {
          setAudit(null);
          setAuditError(t("auditPackageIntegrityError"));
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [preview.items, t]);

  const hasDocuments = preview.items.length > 0;
  const integrityInvalid = !!audit && audit.invalid > 0;
  const hasOperator = operator.trim().length > 0;
  const statusClass = checking ? "pending" : auditError || integrityInvalid ? "warning" : "ok";

  const handleGenerate = async () => {
    if (!hasDocuments || generating) return;
    setGenerating(true);
    setGeneratedName("");
    setGenerateError("");
    try {
      const filename = await onGenerate(month);
      setGeneratedName(filename);
    } catch (error) {
      console.error(error);
      setGenerateError(error instanceof Error && error.message ? error.message : t("auditPackageFailed"));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div
        className="cons-modal invoice-audit-modal invoice-evidence-modal"
        {...dialog}
        aria-label={t("auditPackageTitle")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cons-modal-head">
          <div>
            <h3><PackageCheck size={16} /> {t("auditPackageTitle")}</h3>
            <p className="invoice-audit-subtitle">{t("auditPackageDesc")}</p>
          </div>
          <button type="button" className="cons-modal-close" onClick={onClose} aria-label={t("close")}><X size={16} /></button>
        </div>

        <label className="invoice-evidence-month" htmlFor="audit-evidence-month">
          <span>{t("auditPackageMonth")}</span>
          <select
            id="audit-evidence-month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            disabled={generating}
          >
            {months.length > 0 ? months.map((value) => (
              <option key={value} value={value}>{value.replace("-", " / ")}</option>
            )) : <option value={currentMonth}>{currentMonth.replace("-", " / ")}</option>}
          </select>
        </label>

        <div className="invoice-evidence-metrics" aria-label={t("auditPackageContents") }>
          <div><FileText size={14} /><strong>{preview.items.length}</strong><span>{t("auditPackageDocuments")}</span></div>
          <div><ShieldCheck size={14} /><strong>{preview.auditEvents}</strong><span>{t("auditPackageEvents")}</span></div>
          <div><FileCheck2 size={14} /><strong>{preview.corrections.length}</strong><span>{t("auditPackageCorrections")}</span></div>
          <div><FileArchive size={14} /><strong>{t("auditPackageOriginalValue", { included: originalsIncluded, total: preview.items.length })}</strong><span>{t("auditPackageOriginals")}</span></div>
        </div>

        <div className={`invoice-evidence-status ${statusClass}`} aria-live="polite">
          {checking ? <LoaderCircle className="invoice-evidence-spinner" size={17} /> : statusClass === "ok" ? <CheckCircle2 size={17} /> : <ShieldAlert size={17} />}
          <div>
            <strong>
              {checking
                ? t("auditPackageChecking")
                : auditError
                  ? auditError
                  : integrityInvalid
                    ? t("auditPackageIntegrityNg")
                    : t("auditPackageIntegrityOk")}
            </strong>
            {!checking && audit && (
              <span>
                {t("auditPackageValid", { count: audit.valid })}
                {audit.invalid > 0 ? ` / ${t("auditPackageInvalid", { count: audit.invalid })}` : ""}
              </span>
            )}
            {audit && audit.issues.length > 0 && (
              <ul>
                {audit.issues.slice(0, 3).map((issue) => <li key={issue}>{issue}</li>)}
                {audit.issues.length > 3 && <li>{t("auditPackageIssuesMore", { count: audit.issues.length - 3 })}</li>}
              </ul>
            )}
          </div>
        </div>

        {(originalsMissing > 0 || !hasOperator || !hasDocuments) && (
          <div className="invoice-evidence-notices">
            {!hasDocuments && <p><AlertTriangle size={15} /> {t("auditPackageEmpty")}</p>}
            {originalsMissing > 0 && <p><AlertTriangle size={15} /> {t("auditPackageMissingWarning", { count: originalsMissing })}</p>}
            {!hasOperator && <p><UserRound size={15} /> {t("auditPackageOperatorMissing")}</p>}
          </div>
        )}

        <section className="invoice-evidence-content" aria-labelledby="audit-evidence-content-title">
          <h4 id="audit-evidence-content-title">{t("auditPackageContents")}</h4>
          <ul>
            <li><FileText size={13} /> report.pdf<span>{t("auditPackageContentReport")}</span></li>
            <li><ShieldCheck size={13} /> audit-events.csv<span>{t("auditPackageContentAudit")}</span></li>
            <li><FileCheck2 size={13} /> documents.csv / corrections.csv<span>{t("auditPackageContentDocuments")}</span></li>
            <li><FileArchive size={13} /> documents/<span>{t("auditPackageContentOriginals")}</span></li>
            <li><PackageCheck size={13} /> manifest.json / SHA256SUMS.txt<span>{t("auditPackageContentManifest")}</span></li>
          </ul>
        </section>

        <p className="invoice-evidence-limitation"><ShieldCheck size={13} /> {t("auditPackageLimitation")}</p>

        {(generatedName || generateError) && (
          <p className={`invoice-evidence-result ${generatedName ? "success" : "error"}`} aria-live="polite">
            {generatedName ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            {generatedName ? t("auditPackageExported", { filename: generatedName }) : generateError}
          </p>
        )}

        <div className="cons-modal-actions invoice-evidence-export-actions">
          <button type="button" className="cons-btn" onClick={onClose} disabled={generating}>{t("close")}</button>
          <button type="button" className="cons-btn primary" onClick={() => void handleGenerate()} disabled={checking || !hasDocuments || generating}>
            {generating ? <LoaderCircle className="invoice-evidence-spinner" size={15} /> : <PackageCheck size={15} />}
            {generating ? t("auditPackageExporting") : t("auditPackageExport")}
          </button>
        </div>
      </div>
    </div>
  );
}
