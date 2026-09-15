import { memo, useMemo, useState } from "react";
import { Columns, Download, Lock, Table2, Upload } from "lucide-react";
import { buildLedgerRows, ledgerTotals, unpaidSchedule } from "../../lib/invoice/ledger.ts";
import type { DuplicateMatch, LedgerRow, UnpaidScheduleRow } from "../../lib/invoice/ledger";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import type { InvoiceItem, InvoiceTemplate } from "../../lib/invoice/types";
import type { InvoiceT } from "./InvoiceHeader";

type LedgerColumnKey =
  | "date"
  | "docType"
  | "issuer"
  | "category"
  | "number"
  | "total"
  | "status"
  | "templateName"
  | "duplicate"
  | "paymentStatus"
  | "avgConfidence"
  | "lowConfidenceCount";

const LEDGER_COLUMNS: { key: LedgerColumnKey; labelKey: InvoiceI18nKey }[] = [
  { key: "date", labelKey: "issueDate" },
  { key: "docType", labelKey: "docType" },
  { key: "issuer", labelKey: "issuer" },
  { key: "category", labelKey: "category" },
  { key: "number", labelKey: "invoiceNumber" },
  { key: "total", labelKey: "total" },
  { key: "status", labelKey: "allStatus" },
  { key: "templateName", labelKey: "templates" },
  { key: "duplicate", labelKey: "duplicate" },
  { key: "paymentStatus", labelKey: "paymentStatus" },
  { key: "avgConfidence", labelKey: "ledgerAvgConfidence" },
  { key: "lowConfidenceCount", labelKey: "ledgerLowConfidence" },
];

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  templates: InvoiceTemplate[];
  duplicateMap: Record<string, DuplicateMatch[]>;
  clientId?: string;
  lockedMonths: Record<string, string[]>;
  onToggleLockMonth: (clientId: string, month: string) => void;
  onExportCsv: (rows: LedgerRow[]) => void;
  onOpenItem?: (itemId: string) => void;
  onExportSchedule: (rows: UnpaidScheduleRow[]) => void;
  onTogglePayment: (itemId: string, paid: boolean) => void;
  onExportAllClients: () => void;
  onExportMonthlyClose: (month: string) => void;
  onExportMonthlyClosePdf: (month: string) => void;
}

function LedgerPanel({ t, items, templates, duplicateMap, clientId, lockedMonths, onToggleLockMonth, onExportCsv, onOpenItem, onExportSchedule, onTogglePayment, onExportAllClients, onExportMonthlyClose, onExportMonthlyClosePdf }: Props) {
  const [month, setMonth] = useState("all");
  const [status, setStatus] = useState<"all" | "review" | "confirmed">("all");
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [category, setCategory] = useState("all");
  const [minAmount, setMinAmount] = useState("");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(200);
  const [maxAmount, setMaxAmount] = useState("");
  const [view, setView] = useState<"ledger" | "schedule">("ledger");
  const [hiddenColumns, setHiddenColumns] = useState<Set<LedgerColumnKey>>(new Set());
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);

  const allRows = useMemo(() => buildLedgerRows(items, duplicateMap, templates), [items, duplicateMap, templates]);
  const months = Array.from(new Set(allRows.map((row) => row.date.slice(0, 7)).filter(Boolean))).sort().reverse();
  const categories = Array.from(new Set(allRows.map((row) => row.category).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ja"));
  const rows = allRows.filter((row) => {
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const hay = `${row.issuer || ""} ${row.total || ""} ${row.date || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (month !== "all" && row.date.slice(0, 7) !== month) return false;
    if (status !== "all" && row.status !== status) return false;
    if (duplicatesOnly && row.duplicateReasons.length === 0) return false;
    if (unpaidOnly && row.paymentStatus === "paid") return false;
    if (category !== "all" && row.category !== category) return false;
    const amount = Number(String(row.total || "").replace(/,/g, ""));
    if (Number.isFinite(amount)) {
      const min = Number(minAmount);
      const max = Number(maxAmount);
      if (minAmount.trim() !== "" && Number.isFinite(min) && amount < min) return false;
      if (maxAmount.trim() !== "" && Number.isFinite(max) && amount > max) return false;
    }
    return true;
  });
  const totals = ledgerTotals(rows);
  const schedule = unpaidSchedule(rows);
  const confidenceClass = (value: number) => value >= 90 ? "high" : value >= 75 ? "medium" : value > 0 ? "low" : "";
  const visibleColumns = LEDGER_COLUMNS.filter((column) => !hiddenColumns.has(column.key));

  const toggleColumn = (key: LedgerColumnKey) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        if (LEDGER_COLUMNS.length - prev.size <= 1) return prev;
        next.add(key);
      }
      return next;
    });
  };

  const renderLedgerCell = (row: LedgerRow, key: LedgerColumnKey) => {
    switch (key) {
      case "date":
        return row.date || "—";
      case "docType":
        return row.docType === "invoice" ? t("invoice") : row.docType === "receipt" ? t("receipt") : t("unknown");
      case "issuer":
        return row.issuer;
      case "category":
        return row.category || "—";
      case "number":
        return row.number || "—";
      case "total":
        return row.total || "—";
      case "status":
        return (
          <span className={"invoice-ledger-status status-" + row.status}>
            {row.status === "confirmed" ? t("confirmed") : t("review")}
          </span>
        );
      case "templateName":
        return row.templateName || "—";
      case "duplicate":
        return row.duplicateReasons.map((reason) => (
          <span key={reason} className="invoice-duplicate-badge">
            {reason === "number" ? t("duplicateNumber") : t("duplicateAmount")}
          </span>
        ));
      case "paymentStatus":
        return (
          <button
            className={"invoice-ledger-paid status-" + row.paymentStatus}
            onClick={(e) => { e.stopPropagation(); onTogglePayment(row.id, row.paymentStatus !== "paid"); }}
          >
            {row.paymentStatus === "paid" ? t("paid") : t("unpaid")}
          </button>
        );
      case "avgConfidence":
        return row.avgConfidence ? `${row.avgConfidence}%` : "—";
      case "lowConfidenceCount":
        return row.lowConfidenceCount || "—";
    }
  };

  const ledgerCellClass = (row: LedgerRow, key: LedgerColumnKey) => {
    if (key === "issuer") return "invoice-ledger-issuer";
    if (key === "total") return "invoice-ledger-number";
    if (key === "avgConfidence") return "invoice-ledger-number invoice-ledger-confidence " + confidenceClass(row.avgConfidence);
    if (key === "lowConfidenceCount") {
      return "invoice-ledger-number" + (row.lowConfidenceCount ? " invoice-ledger-confidence low" : "");
    }
    return "";
  };

  return (
    <section className="invoice-ledger">
      <div className="invoice-ledger-head">
        <h3><Table2 size={14} /> {t("ledger")}</h3>
        <span className="invoice-ledger-total">
          {t("ledgerTotal", { count: totals.count, total: totals.total.toLocaleString("ja-JP") })}
          {totals.unpaidTotal > 0 ? ` ・ ${t("ledgerUnpaidTotal", { total: totals.unpaidTotal.toLocaleString("ja-JP") })}` : ""}
        </span>
      </div>
      <p className="invoice-ledger-note">{t("ledgerNote")}</p>
      <div className="invoice-ledger-toolbar">
        <input
          type="search"
          className="invoice-ledger-search"
          value={query}
          placeholder={t("ledgerSearchPlaceholder")}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t("ledgerSearchPlaceholder")}
        />
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("ledgerMonthAll")}>
          <option value="all">{t("ledgerMonthAll")}</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {m}
              {(lockedMonths[clientId || ""] || []).includes(m) ? `（${t("monthLockedBadge")}）` : ""}
            </option>
          ))}
        </select>
        {month !== "all" && clientId && (
          <button
            className={"btn-secondary" + ((lockedMonths[clientId] || []).includes(month) ? " is-locked" : "")}
            onClick={() => onToggleLockMonth(clientId, month)}
            title={t("monthLockTip")}
          >
            <Lock size={14} />
            {(lockedMonths[clientId] || []).includes(month) ? t("unlockMonth") : t("lockMonth")}
          </button>
        )}
        {month !== "all" && (lockedMonths[clientId || ""] || []).includes(month) && (
          <button className="btn-secondary" onClick={() => onExportMonthlyClose(month)} title={t("monthlyCloseExportTip")}>
            <Download size={14} /> {t("monthlyCloseExport")}
          </button>
        )}
        {month !== "all" && (lockedMonths[clientId || ""] || []).includes(month) && (
          <button className="btn-secondary" onClick={() => onExportMonthlyClosePdf(month)} title={t("monthlyClosePdfTip")}>
            <Download size={14} /> {t("monthlyClosePdf")}
          </button>
        )}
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
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("category")}>
          <option value="all">{t("allStatus")}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="invoice-ledger-amount" aria-label={t("ledgerAmountRange")}>
          <input type="number" min="0" value={minAmount} placeholder="最低" onChange={(e) => setMinAmount(e.target.value)} />
          <span>〜</span>
          <input type="number" min="0" value={maxAmount} placeholder="最高" onChange={(e) => setMaxAmount(e.target.value)} />
        </label>
        <div className="invoice-ledger-columns">
          <button className="btn-secondary" onClick={() => setColumnMenuOpen((open) => !open)} aria-expanded={columnMenuOpen}>
            <Columns size={14} /> {t("ledgerColumns")}
          </button>
          {columnMenuOpen && (
            <div className="invoice-ledger-column-menu">
              {LEDGER_COLUMNS.map((column) => (
                <label key={column.key}>
                  <input
                    type="checkbox"
                    checked={!hiddenColumns.has(column.key)}
                    onChange={() => toggleColumn(column.key)}
                  />
                  {t(column.labelKey)}
                </label>
              ))}
            </div>
          )}
        </div>
        <button className="btn-secondary" onClick={() => onExportCsv(rows)} disabled={rows.length === 0}>
          <Download size={14} /> {t("ledgerExport")}
        </button>
        <button className="btn-secondary" onClick={onExportAllClients} title={t("allClientsExportTitle")}>
          <Download size={14} /> {t("allClientsExport")}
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
              <Upload size={14} /> {t("selectFiles")}
            </button>
          </div>
        ) : (
          <div className="invoice-ledger-scroll">
            <table className="invoice-ledger-table">
              <thead>
                <tr>
                  {visibleColumns.map((column) => (
                    <th key={column.key}>{t(column.labelKey)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, visibleCount).map((row) => (
                  <tr key={row.id} className="invoice-ledger-row-click" onClick={() => onOpenItem?.(row.id)}>
                    {visibleColumns.map((column) => (
                      <td
                        key={column.key}
                        data-label={t(column.labelKey)}
                        className={ledgerCellClass(row, column.key)}
                        title={column.key === "issuer" ? row.issuer : undefined}
                      >
                        {renderLedgerCell(row, column.key)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > visibleCount && (
              <div className="invoice-ledger-more">
                <span>{t("ledgerShowing", { shown: visibleCount, total: rows.length })}</span>
                <button className="btn-secondary" type="button" onClick={() => setVisibleCount((n) => n + 200)}>
                  {t("ledgerShowMore")}
                </button>
              </div>
            )}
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
            <Upload size={14} /> {t("selectFiles")}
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


export default memo(LedgerPanel);
