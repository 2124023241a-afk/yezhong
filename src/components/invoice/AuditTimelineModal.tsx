import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Download, FileText, Filter, PackageCheck, ShieldCheck, UserRound, X } from "lucide-react";
import type { InvoiceT } from "./InvoiceHeader";
import type { InvoiceItem } from "../../lib/invoice/types";
import { auditOpLabel, collectAuditEvents, type AuditTimelineEntry } from "../../lib/invoice/auditTrail";
import { useModalA11y } from "../useModalA11y";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  onExportCsv: () => void;
  onVerify: () => void;
  onOpenEvidencePackage: () => void;
  onClose: () => void;
}

function shortHash(hash: string): string {
  if (!hash) return "-";
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

function formatTimestamp(ts: string): string {
  if (!ts) return "-";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return ts;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function amountOf(item: InvoiceItem): string {
  return item.fields?.amount || item.fields?.total || item.fields?.subtotal || "";
}

// 監査イベントの閲覧タイムライン。記録・検証の結果をその場で確認できる。
export default function AuditTimelineModal({ t, items, onExportCsv, onVerify, onOpenEvidencePackage, onClose }: Props) {
  const dialog = useModalA11y();
  const entries = useMemo(() => collectAuditEvents(items).reverse(), [items]);
  const operators = useMemo(
    () => [...new Set(entries.map(({ event }) => event.operator || "").filter(Boolean))].sort(),
    [entries]
  );
  const documents = useMemo(
    () => [...new Set(entries.map(({ item }) => item.id))].sort((a, b) => a.localeCompare(b)),
    [entries]
  );
  const documentLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const { item } of entries) {
      if (!labels.has(item.id)) labels.set(item.id, item.fileName || item.fields?.issuer || item.id);
    }
    return labels;
  }, [entries]);
  const [opFilter, setOpFilter] = useState("all");
  const [operatorFilter, setOperatorFilter] = useState("all");
  const [documentFilter, setDocumentFilter] = useState("all");

  const filtered = useMemo(
    () => entries.filter(({ item, event }) => {
      if (opFilter !== "all" && event.op !== opFilter) return false;
      if (operatorFilter !== "all" && (event.operator || "") !== operatorFilter) return false;
      if (documentFilter !== "all" && item.id !== documentFilter) return false;
      return true;
    }),
    [documentFilter, entries, opFilter, operatorFilter]
  );
  const opCovered = useMemo(() => new Set(entries.map(({ event }) => event.op)).size, [entries]);
  const operatorCount = useMemo(
    () => new Set(entries.map(({ event }) => event.operator || "")).size,
    [entries]
  );

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal invoice-audit-modal" {...dialog} aria-label={t("auditTimelineTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <div>
            <h3><Clock size={16} /> {t("auditTimelineTitle")}</h3>
            <p className="invoice-audit-subtitle">{t("auditTimelineDesc")}</p>
          </div>
          <button type="button" className="cons-modal-close" onClick={onClose} aria-label={t("close")}><X size={16} /></button>
        </div>

        <div className="invoice-audit-summary">
          <span><FileText size={13} /> {t("auditTimelineDocuments", { count: documents.length })}</span>
          <span><Filter size={13} /> {t("auditTimelineOps", { count: opCovered })}</span>
          <span><UserRound size={13} /> {t("auditTimelineOperators", { count: operatorCount })}</span>
          <span><ShieldCheck size={13} /> {t("auditTimelineEvents", { count: entries.length })}</span>
        </div>

        <div className="invoice-audit-filters">
          <label>
            {t("auditTimelineFilterOp")}
            <select value={opFilter} onChange={(e) => setOpFilter(e.target.value)}>
              <option value="all">{t("auditTimelineAll")}</option>
              {[...new Set(entries.map(({ event }) => event.op))].sort().map((op) => (
                <option key={op} value={op}>{auditOpLabel(op)}</option>
              ))}
            </select>
          </label>
          <label>
            {t("auditTimelineFilterOperator")}
            <select value={operatorFilter} onChange={(e) => setOperatorFilter(e.target.value)}>
              <option value="all">{t("auditTimelineAll")}</option>
              {operators.map((operator) => (
                <option key={operator} value={operator}>{operator}</option>
              ))}
            </select>
          </label>
          <label>
            {t("auditTimelineFilterDocument")}
            <select value={documentFilter} onChange={(e) => setDocumentFilter(e.target.value)}>
              <option value="all">{t("auditTimelineAll")}</option>
              {documents.map((id) => {
                return <option key={id} value={id}>{documentLabels.get(id) || id}</option>;
              })}
            </select>
          </label>
        </div>

        <div className="invoice-audit-list">
          {filtered.length === 0 ? (
            <p className="invoice-audit-empty">{t("auditTimelineEmpty")}</p>
          ) : filtered.map(({ item, event }: AuditTimelineEntry, index) => (
            <article className="invoice-audit-event" key={`${item.id}-${event.hash}-${index}`}>
              <span className="invoice-audit-marker" aria-hidden="true"><CheckCircle2 size={13} /></span>
              <div className="invoice-audit-event-body">
                <div className="invoice-audit-event-head">
                  <strong>{auditOpLabel(event.op)}</strong>
                  <time dateTime={event.ts}>{formatTimestamp(event.ts)}</time>
                </div>
                <div className="invoice-audit-meta">
                  <span><UserRound size={12} /> {event.operator || t("auditTimelineNoOperator")}{event.operatorRole ? ` / ${event.operatorRole}` : ""}</span>
                  <span><FileText size={12} /> {item.fileName || item.fields?.issuer || item.id}</span>
                  {amountOf(item) && <span>{t("auditTimelineAmount")}: {amountOf(item)}</span>}
                </div>
                <p className="invoice-audit-hash">
                  <span title={event.hash}>{t("auditTimelineHash")}: {shortHash(event.hash)}</span>
                  <span title={event.prevHash}>{t("auditTimelinePrevHash")}: {shortHash(event.prevHash)}</span>
                </p>
              </div>
            </article>
          ))}
        </div>

        <div className="cons-modal-actions invoice-audit-actions">
          <button type="button" className="cons-btn" onClick={onOpenEvidencePackage}><PackageCheck size={14} /> {t("auditPackage")}</button>
          <button type="button" className="cons-btn" onClick={onVerify}><CheckCircle2 size={14} /> {t("auditVerify")}</button>
          <button type="button" className="cons-btn" onClick={onExportCsv}><Download size={14} /> {t("auditExport")}</button>
        </div>
      </div>
    </div>
  );
}
