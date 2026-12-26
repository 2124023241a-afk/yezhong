import { useRef, useState } from "react";
import { Check, Download, Plug, Upload, X } from "lucide-react";
import type { InvoiceItem } from "../../lib/invoice/types";
import { autoReconcile, buildReconcileCsv, parseBankCsv, type BankRow, type ReconcileMatch } from "../../lib/invoice/payment";
import { fetchBankRowsFromApi, loadApiSyncConfig } from "../../lib/apiSync";
import type { InvoiceT } from "./InvoiceHeader";
import { useModalA11y } from "../useModalA11y";
import { useToast } from "../useToast";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  onApply: (matches: ReconcileMatch[]) => void;
  onClose: () => void;
}

// 入金消込: 銀行明細CSVを読み込み、未収請求と自動照合して入金済みにする。
export default function PaymentReconcile({ t, items, onApply, onClose }: Props) {
  const dialog = useModalA11y();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [matched, setMatched] = useState<ReconcileMatch[]>([]);
  const [unmatched, setUnmatched] = useState<{ date: string; amount: number; name: string }[]>([]);
  const [fileName, setFileName] = useState("");
  const [applied, setApplied] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const rows = parseBankCsv(text);
      applyRows(rows);
      setFileName(file.name);
      setApplied(false);
    } catch (err) {
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  const applyRows = (rows: BankRow[]) => {
    const result = autoReconcile(items, rows);
    setMatched(result.matched);
    setUnmatched(result.unmatched);
  };

  const fetchFromApi = async () => {
    const cfg = loadApiSyncConfig();
    if (!cfg) {
      toast("info", t("paymentBankNotConfigured"));
      return;
    }
    setBusy(true);
    try {
      const rows = await fetchBankRowsFromApi(cfg);
      if (!rows.length) {
        toast("info", t("paymentBankNoData"));
        return;
      }
      applyRows(rows.map((r) => ({ date: r.date, amount: r.amount, name: r.name || "" })));
      setFileName("セルフホストAPI");
      setApplied(false);
    } catch (err) {
      console.error(err);
      toast("error", t("paymentBankFetchError"));
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    onApply(matched);
    setApplied(true);
  };

  const download = () => {
    const blob = new Blob(["\uFEFF" + buildReconcileCsv(matched)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "入金消込.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("reconcileTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3>{t("reconcileTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="cons-form">
          <div className="cons-capture-actions">
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => inputRef.current?.click()}>
              <Upload size={14} /> {t("reconcileUpload")}
            </button>
            <button type="button" className="cons-capture-btn" disabled={busy} onClick={() => void fetchFromApi()}>
              <Plug size={14} /> {t("paymentBankFetch")}
            </button>
            <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={(e) => void handleFile(e.target.files?.[0])} />
          </div>
          {fileName && <small style={{ color: "var(--text-muted)" }}>{fileName}</small>}

          {!busy && (matched.length > 0 || unmatched.length > 0) && (
            <div className="reconcile-result">
              <div className="reconcile-summary">
                <span className="ok"><Check size={14} /> {t("reconcileMatched")}: {matched.length}</span>
                <span className="pending">{t("reconcileUnmatched")}: {unmatched.length}</span>
              </div>
              {matched.length > 0 && (
                <div className="cons-log-list">
                  {matched.map((m) => (
                    <div key={m.itemId} className="cons-log-card">
                      <div className="cons-log-date"><strong>{m.date || "—"}</strong><span>{m.source}</span></div>
                      <div className="cons-log-body">
                        <p className="cons-log-work">{m.amount.toLocaleString("ja-JP")}円</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {!busy && !fileName && (
            <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: 0 }}>{t("reconcileHint")}</p>
          )}
        </div>

        <div className="cons-modal-actions">
          {matched.length > 0 && !applied && (
            <button className="btn-primary" onClick={apply}><Check size={14} /> {t("reconcileApply")}</button>
          )}
          {applied && (
            <button className="cons-btn ghost" onClick={download}><Download size={14} /> {t("reconcileExport")}</button>
          )}
          <button className="cons-btn ghost" onClick={onClose}>{t("reconcileClose")}</button>
        </div>
      </div>
    </div>
  );
}
