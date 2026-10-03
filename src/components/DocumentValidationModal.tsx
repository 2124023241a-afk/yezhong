import { useMemo } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { validateInvoice } from "../lib/invoice/fieldValidation";
import type { InvoiceItem } from "../lib/invoice/types";
import type { InvoiceT } from "./invoice/InvoiceHeader";
import { useModalA11y } from "./useModalA11y";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  onClose: () => void;
}

// 帳票の検証結果: 誤読・不整合・低信頼を一覧化し、自動確定を防ぐ。
export default function DocumentValidationModal({ t, items, onClose }: Props) {
  const dialog = useModalA11y();
  const results = useMemo(
    () =>
      items
        .filter((i) => i.status === "confirmed" || i.status === "review")
        .map((item) => ({ item, report: validateInvoice(item.fields, item.confidence) }))
        .filter((r) => r.report.issues.length > 0),
    [items]
  );
  const errorCount = results.reduce((acc, r) => acc + r.report.errors, 0);
  const warnCount = results.reduce((acc, r) => acc + r.report.warns, 0);

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("validationTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><CheckCircle2 size={16} /> {t("validationTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "var(--text-muted)" }}>
          {t("validationDesc")}
        </p>
        {results.length === 0 ? (
          <p className="ocr-model-ok"><CheckCircle2 size={14} /> {t("validationAllOk")}</p>
        ) : (
          <>
            <p style={{ margin: "0 0 8px", fontSize: 12.5 }}>
              {errorCount > 0 && <span style={{ color: "var(--danger)" }}>エラー {errorCount} 件 / </span>}
              <span style={{ color: "var(--warn)" }}>確認 {warnCount} 件</span>
            </p>
            <div className="ai-journal-list">
              {results.map(({ item, report }) => (
                <div key={item.id} className="ai-journal-card">
                  <div className="ai-journal-head">
                    <div className="ai-journal-main">
                      <strong>{item.fields?.issuer || "—"}</strong>
                      <small>{item.fields?.issueDate || ""} · {item.fields?.total ? `¥${item.fields.total}` : ""}</small>
                    </div>
                  </div>
                  <ul className="ai-journal-reasons">
                    {report.issues.map((issue, idx) => (
                      <li key={idx} style={{ color: issue.level === "error" ? "var(--danger)" : "var(--warn)" }}>
                        {issue.level === "error" ? <AlertCircle size={12} /> : <AlertTriangle size={12} />} {issue.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="cons-modal-actions">
          <button type="button" className="cons-btn ghost" onClick={onClose}>{t("validationClose")}</button>
        </div>
      </div>
    </div>
  );
}
