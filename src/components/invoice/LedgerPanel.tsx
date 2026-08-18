import { useState } from "react";
import { Download, Table2, Upload } from "lucide-react";
import { buildLedgerRows, ledgerTotals, unpaidSchedule } from "../../lib/invoice/ledger.ts";
import type { DuplicateMatch, LedgerRow, UnpaidScheduleRow } from "../../lib/invoice/ledger";
import type { InvoiceItem, InvoiceTemplate } from "../../lib/invoice/types";
import type { InvoiceT } from "./InvoiceHeader";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  templates: InvoiceTemplate[];
  duplicateMap: Record<string, DuplicateMatch[]>;
  onExportCsv: (rows: LedgerRow[]) => void;
  onExportSchedule: (rows: UnpaidScheduleRow[]) => void;
  onTogglePayment: (itemId: string, paid: boolean) => void;
}

export default function LedgerPanel({ t, items, templates, duplicateMap, onExportCsv, onExportSchedule, onTogglePayment }: Props) {
  const [month, setMonth] = useState("all");
  const [status, setStatus] = useState<"all" | "review" | "confirmed">("all");
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [view, setView] = useState<"ledger" | "schedule">("ledger");

  const allRows = buildLedgerRows(items, duplicateMap, templates);
  const months = Array.from(new Set(allRows.map((row) => row.date.slice(0, 7)).filter(Boolean))).sort().reverse();
  const rows = allRows.filter((row) => {
    if (month !== "all" && row.date.slice(0, 7) !== month) return false;
    if (status !== "all" && row.status !== status) return false;
    if (duplicatesOnly && row.duplicateReasons.length === 0) return false;
    if (unpaidOnly && row.paymentStatus === "paid") return false;
    return true;
  });
  const totals = ledgerTotals(rows);
  const schedule = unpaidSchedule(rows);
  const confidenceClass = (value: number) => value >= 90 ? "high" : value >= 75 ? "medium" : value > 0 ? "low" : "";

  return (
    <section className="invoice-ledger">
      <div className="invoice-ledger-head">
        <h3><Table2 size={15} /> {t("ledger")}</h3>
        <span className="invoice-ledger-total">
          {t("ledgerTotal", { count: totals.count, total: totals.total.toLocaleString("ja-JP") })}
          {totals.unpaidTotal > 0 ? ` ・ ${t("ledgerUnpaidTotal", { total: totals.unpaidTotal.toLocaleString("ja-JP") })}` : ""}
        </span>
      </div>
      <p className="invoice-ledger-note">{t("ledgerNote")}</p>
      <div className="invoice-ledger-toolbar">
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("ledgerMonthAll")}>
          <option value="all">{t("ledgerMonthAll")}</option>
          {months.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as "all" | "review" | "confirmed")} aria-label={t("allStatus")}>
          <option value="all">{t("allStatus")}</option>
          <option value="review">{t("review")}</option>
          <option value="confirmed">{t("confirmed")}</option>
        </select>
        <label className="invoice-check">
          <input type="checkbox" checked={duplicatesOnly} onChange={(e) => setDuplicatesOnly(e.target.checked)} />
          {t("ledgerDuplicatesOnly")}
        </label>
        <label className="invoice-check">
          <input type="checkbox" checked={unpaidOnly} onChange={(e) => setUnpaidOnly(e.target.checked)} />
          {t("ledgerUnpaidOnly")}
        </label>
        <button className="btn-secondary" onClick={() => onExportCsv(rows)} disabled={rows.length === 0}>
          <Download size={14} /> {t("ledgerExport")}
        </button>
      </div>
      <div className="invoice-ledger-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={view === "ledger"}
          className={view === "ledger" ? "active" : ""}
          onClick={() => setView("ledger")}
        >
          {t("ledger")}
        </button>
        <button
          role="tab"
          aria-selected={view === "schedule"}
          className={view === "schedule" ? "active" : ""}
          onClick={() => setView("schedule")}
        >
          {t("unpaidSchedule")}
        </button>
      </div>
      {view === "ledger" ? (
        rows.length === 0 ? (
          <div className="invoice-empty-state">
            <p className="invoice-empty">{t("ledgerEmpty")}</p>
            <button
              className="btn-secondary"
              type="button"
              onClick={() => document.querySelector(".invoice-upload")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              <Upload size={13} /> {t("selectFiles")}
            </button>
          </div>
        ) : (
          <div className="invoice-ledger-scroll">
            <table className="invoice-ledger-table">
              <thead>
                <tr>
                  <th>{t("issueDate")}</th>
                  <th>{t("docType")}</th>
                  <th>{t("issuer")}</th>
                  <th>{t("category")}</th>
                  <th>{t("invoiceNumber")}</th>
                  <th>{t("total")}</th>
                  <th>{t("allStatus")}</th>
                  <th>{t("templates")}</th>
                  <th>{t("duplicate")}</th>
                  <th>{t("paymentStatus")}</th>
                  <th>{t("ledgerAvgConfidence")}</th>
                  <th>{t("ledgerLowConfidence")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("issueDate")}>{row.date || "—"}</td>
                    <td data-label={t("docType")}>
                      {row.docType === "invoice" ? t("invoice") : row.docType === "receipt" ? t("receipt") : t("unknown")}
                    </td>
                    <td data-label={t("issuer")} className="invoice-ledger-issuer" title={row.issuer}>{row.issuer}</td>
                    <td data-label={t("category")}>{row.category || "—"}</td>
                    <td data-label={t("invoiceNumber")}>{row.number || "—"}</td>
                    <td data-label={t("total")} className="invoice-ledger-number">{row.total || "—"}</td>
                    <td data-label={t("allStatus")}>
                      <span className={"invoice-ledger-status status-" + row.status}>
                        {row.status === "confirmed" ? t("confirmed") : t("review")}
                      </span>
                    </td>
                    <td data-label={t("templates")}>{row.templateName || "—"}</td>
                    <td data-label={t("duplicate")}>
                      {row.duplicateReasons.map((reason) => (
                        <span key={reason} className="invoice-duplicate-badge">
                          {reason === "number" ? t("duplicateNumber") : t("duplicateAmount")}
                        </span>
                      ))}
                    </td>
                    <td data-label={t("paymentStatus")}>
                      <button
                        className={"invoice-ledger-paid status-" + row.paymentStatus}
                        onClick={() => onTogglePayment(row.id, row.paymentStatus !== "paid")}
                      >
                        {row.paymentStatus === "paid" ? t("paid") : t("unpaid")}
                      </button>
                    </td>
                    <td
                      data-label={t("ledgerAvgConfidence")}
                      className={"invoice-ledger-number invoice-ledger-confidence " + confidenceClass(row.avgConfidence)}
                    >
                      {row.avgConfidence ? `${row.avgConfidence}%` : "—"}
                    </td>
                    <td
                      data-label={t("ledgerLowConfidence")}
                      className={
                        "invoice-ledger-number" + (row.lowConfidenceCount ? " invoice-ledger-confidence low" : "")
                      }
                    >
                      {row.lowConfidenceCount || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : schedule.length === 0 ? (
        <div className="invoice-empty-state">
          <p className="invoice-empty">{t("ledgerEmpty")}</p>
          <button
            className="btn-secondary"
            type="button"
            onClick={() => document.querySelector(".invoice-upload")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            <Upload size={13} /> {t("selectFiles")}
          </button>
        </div>
      ) : (
        <div className="invoice-ledger-schedule">
          <div className="invoice-ledger-schedule-head">
            <strong>{t("unpaidSchedule")}</strong>
            <button className="btn-secondary" onClick={() => onExportSchedule(schedule)}>
              <Download size={14} /> {t("unpaidScheduleExport")}
            </button>
          </div>
          <div className="invoice-ledger-scroll">
            <table className="invoice-ledger-table">
              <thead>
                <tr>
                  <th>{t("period")}</th>
                  <th>{t("issuer")}</th>
                  <th>{t("ledgerCount")}</th>
                  <th>{t("ledgerUnpaidAmount")}</th>
                </tr>
              </thead>
              <tbody>
                {schedule.map((row) => (
                  <tr key={`${row.period}|${row.issuer}`}>
                    <td data-label={t("period")}>{row.period}</td>
                    <td data-label={t("issuer")} className="invoice-ledger-issuer" title={row.issuer}>{row.issuer}</td>
                    <td data-label={t("ledgerCount")} className="invoice-ledger-number">{row.count}</td>
                    <td data-label={t("ledgerUnpaidAmount")} className="invoice-ledger-number">
                      {row.total.toLocaleString("ja-JP")}円
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
