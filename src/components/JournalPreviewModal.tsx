import { useMemo, useState } from "react";
import { Download, X } from "lucide-react";
import type { InvoiceItem } from "../lib/invoice/types";
import { journalLabel, suggestJournal } from "../lib/invoice/journals";
import { csvCell } from "../lib/invoice/csv.ts";
import type { InvoiceT } from "./invoice/InvoiceHeader";
import { useModalA11y } from "./useModalA11y";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  onClose: () => void;
}

function amountOf(item: InvoiceItem): number {
  const raw = item.fields?.amount || item.fields?.total || item.fields?.subtotal || "";
  const n = parseInt(String(raw).replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

// 仕訳プレビュー: 取引ごとの借方/貸方を表示し、CSVで書き出す。
export default function JournalPreviewModal({ t, items, onClose }: Props) {
  const dialog = useModalA11y();
  const [exported, setExported] = useState(false);

  const rows = useMemo(() => {
    return items
      .filter((i) => i.status === "review" || i.status === "confirmed")
      .map((i) => {
        const direction = i.fields?.direction === "income" ? "income" : "expense";
        const s = suggestJournal({
          direction,
          amount: amountOf(i),
          category: i.fields?.category,
          paymentMethod: i.fields?.paymentMethod,
          notes: i.fields?.notes,
        });
        return {
          id: i.id,
          date: i.fields?.issueDate || "",
          issuer: i.fields?.issuer || "",
          amount: amountOf(i),
          direction,
          label: journalLabel(s),
        };
      });
  }, [items]);

  const exportCsv = () => {
    const csv = [
      ["日付", "取引先", "金額", "収支", "借方 / 貸方"],
      ...rows.map((r) => [r.date, r.issuer, r.amount, r.direction === "income" ? "収入" : "支出", r.label]),
    ]
      .map((r) => r.map(csvCell).join(","))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `仕訳-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExported(true);
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("journalPreviewTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3>{t("journalPreviewTitle")} ({rows.length})</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="journal-preview-list">
          {rows.length === 0 ? (
            <p style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{t("journalPreviewEmpty")}</p>
          ) : (
            rows.map((r) => (
              <div key={r.id} className="journal-preview-row">
                <div className="journal-preview-main">
                  <strong>{r.issuer || "—"}</strong>
                  <small>{r.date} · {r.direction === "income" ? "収入" : "支出"} · {r.amount.toLocaleString("ja-JP")}円</small>
                </div>
                <span className={"journal-preview-label " + r.direction}>{r.label}</span>
              </div>
            ))
          )}
        </div>
        <div className="cons-modal-actions">
          <button className="cons-btn ghost" onClick={() => void exportCsv()}><Download size={14} /> {exported ? t("journalExported") : t("journalExport")}</button>
          <button className="cons-btn ghost" onClick={onClose}>{t("journalClose")}</button>
        </div>
      </div>
    </div>
  );
}
