import { useMemo, useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import type { InvoiceItem } from "../lib/invoice/types";
import { suggestForItem } from "../lib/invoice/aiSuggest";
import { DEFAULT_EXPENSE_ACCOUNTS } from "../lib/invoice/journals";
import type { InvoiceT } from "./invoice/InvoiceHeader";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  onApply: (updates: { id: string; category: string }[]) => void;
  onClose: () => void;
}

function amountOf(item: InvoiceItem): number {
  const raw = item.fields?.amount || item.fields?.total || item.fields?.subtotal || "";
  const n = parseInt(String(raw).replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

// AI仕訳アシスト: 科目候補・信頼度・根拠を提示し、ユーザーが確定/変更する。
export default function AiJournalAssistant({ t, items, onApply, onClose }: Props) {
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [decided, setDecided] = useState<Record<string, string>>({});
  const [changed, setChanged] = useState<Record<string, string>>({});

  const targets = useMemo(
    () => items.filter((i) => i.status === "confirmed" || i.status === "review"),
    [items]
  );

  const suggestions = useMemo(() => {
    return targets.map((i) => ({ item: i, sug: suggestForItem(i, targets) }));
  }, [targets]);

  const pct = (n: number) => Math.round(n * 100) + "%";

  const confirmAll = () => {
    const updates = suggestions.map(({ item, sug }) => ({ id: item.id, category: sug.debit }));
    onApply(updates);
    toast("success", t("aiJournalApplied", { count: updates.length }));
    onClose();
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("aiJournalTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3>{t("aiJournalTitle")} ({suggestions.length})</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
          {t("aiJournalNote")}
        </p>
        <div className="ai-journal-list">
          {suggestions.map(({ item, sug }) => {
            const isDecided = !!decided[item.id];
            const cat = changed[item.id] ?? sug.debit;
            return (
              <div key={item.id} className="ai-journal-card">
                <div className="ai-journal-head">
                  <div className="ai-journal-main">
                    <strong>{item.fields?.issuer || "—"}</strong>
                    <small>{item.fields?.issueDate || ""} · {amountOf(item).toLocaleString("ja-JP")}円 · {item.fields?.direction === "income" ? "収入" : "支出"}</small>
                  </div>
                  <span className={"ai-journal-conf" + (sug.confidence >= 0.75 ? " high" : "")}>{pct(sug.confidence)}</span>
                </div>
                <div className="ai-journal-sug">
                  <span className="ai-journal-label">{cat} / {sug.credit}</span>
                  {!isDecided && (
                    <select
                      className="ai-journal-change"
                      value={cat}
                      onChange={(e) => setChanged((p) => ({ ...p, [item.id]: e.target.value }))}
                      aria-label={t("aiJournalChange")}
                    >
                      {sug.debit !== cat && <option value={cat}>{cat}</option>}
                      {Object.values(DEFAULT_EXPENSE_ACCOUNTS).map((a) => <option key={a} value={a}>{a}</option>)}
                      <option value="売上高">売上高</option>
                      <option value="売掛金">売掛金</option>
                      <option value="仕入">仕入</option>
                      <option value="経費">経費</option>
                    </select>
                  )}
                </div>
                <ul className="ai-journal-reasons">
                  {sug.reasons.map((r) => <li key={r}>{r}</li>)}
                </ul>
                <div className="ai-journal-actions">
                  <button
                    className={isDecided ? "cons-btn primary" : "cons-btn ghost"}
                    onClick={() => {
                      setDecided((p) => ({ ...p, [item.id]: cat }));
                      onApply([{ id: item.id, category: cat }]);
                      toast("success", t("aiJournalDecided"));
                    }}
                    disabled={isDecided}
                  >
                    <Check size={12} /> {t("aiJournalConfirm")}
                  </button>
                  {isDecided && (
                    <button className="cons-btn ghost" onClick={() => setDecided((p) => { const n = { ...p }; delete n[item.id]; return n; })}>
                      <RotateCcw size={12} /> {t("aiJournalRevert")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="cons-modal-actions">
          <button className="cons-btn ghost" onClick={() => void confirmAll()}><Check size={14} /> {t("aiJournalConfirmAll")}</button>
          <button className="cons-btn ghost" onClick={onClose}>{t("aiJournalClose")}</button>
        </div>
      </div>
    </div>
  );
}
