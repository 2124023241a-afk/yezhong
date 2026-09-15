import { memo } from "react";
import { Archive, Crown, Download, FileSpreadsheet, FileText, Table2 } from "lucide-react";
import type {
  InvoiceAccountingSoftware,
  InvoiceExportFormat,
  InvoiceItem,
} from "../../lib/invoice/types";
import { INVOICE_COLUMNS } from "../../lib/invoice/csv";
import { journalPreviewRows } from "../../lib/invoice/summary";
import type { InvoiceT } from "./InvoiceHeader";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  onExportCsv: () => void;
  onExportExcel: () => void;
  onExportFreee: () => void;
  onExportMoneyForward: () => void;
  onExportKintone: () => void;
  onExportYayoi: () => void;
  onExportEbunsho: () => void;
  onExportSummary: () => void;
  summaryAllowed: boolean;
  exporting: boolean;
  defaultExportFormat: InvoiceExportFormat;
  accountingSoftware: InvoiceAccountingSoftware;
}

function ExportPanel({
  t,
  items,
  onExportCsv,
  onExportExcel,
  onExportFreee,
  onExportMoneyForward,
  onExportKintone,
  onExportYayoi,
  onExportEbunsho,
  onExportSummary,
  summaryAllowed,
  exporting,
  defaultExportFormat,
  accountingSoftware,
}: Props) {
  const exportable = items.filter((item) => item.status === "review" || item.status === "confirmed");
  const defaultHandlers: Record<InvoiceExportFormat, () => void> = {
    csv: onExportCsv,
    excel: onExportExcel,
    freee: onExportFreee,
    moneyforward: onExportMoneyForward,
    kintone: onExportKintone,
    yayoi: onExportYayoi,
  };
  const defaultLabels: Record<InvoiceExportFormat, string> = {
    csv: t("exportCsv"),
    excel: t("exportExcel"),
    freee: t("exportFreeeCsv"),
    moneyforward: t("exportMoneyForwardCsv"),
    kintone: t("exportFormatKintone"),
    yayoi: t("exportFormatYayoi"),
  };
  const accountingLabels: Record<InvoiceAccountingSoftware, string> = {
    none: t("accountingNone"),
    freee: t("accountingFreee"),
    moneyforward: t("accountingMoneyForward"),
    yayoi: t("accountingYayoi"),
    other: t("accountingOther"),
  };
  return (
    <section className="invoice-export">
      <h3>{t("exportFormatsTitle")}</h3>
      <p>{t("fileCount", { count: exportable.length })}</p>
      <details className="invoice-export-preview">
        <summary>{t("exportPreviewTitle")}</summary>
        <div className="invoice-export-columns">
          {INVOICE_COLUMNS.map((column) => (
            <span key={column.key}>{column.label}</span>
          ))}
        </div>
      </details>
      <details className="invoice-journal-preview">
        <summary>{t("journalPreview")}</summary>
        <p className="invoice-export-note">{t("journalPreviewNote")}</p>
        <div className="invoice-journal-table">
          <div className="invoice-journal-row head">
            <span>{t("journalDocType")}</span>
            <span>{t("journalDebit")}</span>
            <span>{t("journalCredit")}</span>
            <span>{t("journalAmount")}</span>
          </div>
          {journalPreviewRows(items).map((row, index) => (
            <div key={row.fileName + index} className="invoice-journal-row">
              <span>{row.docType}</span>
              <span>{row.debitAccount}</span>
              <span>{row.creditAccount}</span>
              <span>{row.amount.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </details>
      <div className="invoice-export-groups">
        <div className="invoice-export-group">
          <h4 className="invoice-export-group-title">{t("exportGroupFile")}</h4>
          <div className="invoice-export-default">
            <div>
              <strong>{t("defaultExportFormat")}</strong>
              <span>{defaultLabels[defaultExportFormat]}</span>
            </div>
            <button
              className="btn-primary"
              onClick={defaultHandlers[defaultExportFormat]}
              disabled={!exportable.length}
            >
              <Download size={14} /> {t("exportNow")}
            </button>
          </div>
          <div className="invoice-export-actions">
            <button onClick={onExportCsv} disabled={!exportable.length}><FileText size={14} /> {t("exportCsv")}</button>
            <button onClick={onExportExcel} disabled={!exportable.length}><FileSpreadsheet size={14} /> {t("exportExcel")}</button>
          </div>
        </div>
        <div className="invoice-export-group">
          <h4 className="invoice-export-group-title">{t("exportGroupAccounting")}</h4>
          <div className="invoice-export-actions">
            <button onClick={onExportFreee} disabled={!exportable.length}><FileText size={14} /> {t("exportFreeeCsv")}</button>
            <button onClick={onExportMoneyForward} disabled={!exportable.length}><FileText size={14} /> {t("exportMoneyForwardCsv")}</button>
            <button onClick={onExportKintone} disabled={!exportable.length}><FileText size={14} /> {t("exportFormatKintone")}</button>
            <button onClick={onExportYayoi} disabled={!exportable.length}><FileText size={14} /> {t("exportYayoiCsv")}</button>
          </div>
        </div>
        <details className="invoice-freee-guide">
          <summary><FileText size={14} /> {t("freeeGuideTitle")}</summary>
          <ol>
            <li>{t("freeeGuideStep1")}</li>
            <li>{t("freeeGuideStep2")}</li>
            <li>{t("freeeGuideStep3")}</li>
            <li>{t("freeeGuideStep4")}</li>
          </ol>
          <p>{t("freeeGuideNote")}</p>
        </details>
        <div className="invoice-export-group">
          <h4 className="invoice-export-group-title">{t("exportGroupCompliance")}</h4>
          <div className="invoice-export-actions">
            <button onClick={onExportEbunsho} disabled={!exportable.length || exporting}><Archive size={14} /> {t("complianceExport")}</button>
            <button onClick={onExportSummary} disabled={!exportable.length || exporting}>
              {summaryAllowed ? <Table2 size={14} /> : <Crown size={14} />} {t("exportSummary")}
            </button>
          </div>
        </div>
      </div>
      {accountingSoftware !== "none" && (
        <p className="invoice-export-note">
          {t("accountingSoftware")}: {accountingLabels[accountingSoftware]}
        </p>
      )}
      <p className="invoice-export-note">{t("exportImportNote")}</p>
    </section>
  );
}


export default memo(ExportPanel);
