import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Banknote, Calculator, CreditCard, Download, Landmark, Plus,
  Receipt, Save, Send, ShoppingBag, Trash2, Upload, Wallet, X, Calendar,
} from "lucide-react";
import type { ExpenseCategory, PayMethod, RetailExpense, RetailRevenue } from "../../lib/retail/types";
import { EXPENSE_CATEGORIES, PAY_METHODS, newRetailId } from "../../lib/retail/types";
import { loadExpensesAsync, loadRevenuesAsync, saveExpensesAsync, saveRevenuesAsync } from "../../lib/retail/storage";
import { fallbackEnum } from "../../lib/sanitize";
import { useAppLocale } from "../../components/useAppLocale";
import { useToast } from "../../components/useToast";
import { boardById } from "../../config/boards";
import { BOARD_TRIAL_LIMIT, boardTrialRemaining, countActiveBoardRecords, trialFull } from "../../config/boards";
import { useBilling } from "../../components/BillingContext";
import BetaTrialBanner from "../../components/BetaTrialBanner";
import BoardSaveStatus from "../../components/BoardSaveStatus";
import OnboardStrip from "../../components/OnboardStrip";
import RecycleBin from "../../components/RecycleBin";
import ModalShell from "../../components/ModalShell";
import BoardOcrButton from "../../components/BoardOcrButton";
import { appendOcrNote, buildOcrAuditNote, mapRetailOcr } from "../../lib/boardOcrMapping";
import { useDebouncedPersist } from "../../lib/useDebouncedPersist";
import type { PersistStatus } from "../../lib/useDebouncedPersist";
import { pushToLedger } from "../../lib/invoice/crossBoard";
import { isHeaderRow, parseBoardCsv, pick, pickNum } from "../../lib/boardCsv";

type Tab = "list" | "summary" | "sales";

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function downloadCsv(filename: string, content: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvCell(v: string | number): string {
  const s = String(v);
  const safe = /^[=+@]/.test(s) || /^-(?![0-9])/.test(s) ? "'" + s : s;
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

const yen = (n: number) => n.toLocaleString("ja-JP") + "円";

const CATEGORY_LABELS: Record<ExpenseCategory, string> = Object.fromEntries(
  EXPENSE_CATEGORIES.map((c) => [c.id, c.label])
) as Record<ExpenseCategory, string>;

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  shiiire: "#2f6fed",
  personnel: "#9333ea",
  utility: "#0891b2",
  comm: "#d97706",
  consumables: "#16a34a",
  travel: "#dc2626",
  outsource: "#7c3aed",
  rent: "#0d9488",
  other: "#6b7280",
};

const PAY_LABELS: Record<PayMethod, string> = Object.fromEntries(
  PAY_METHODS.map((p) => [p.id, p.label])
) as Record<PayMethod, string>;

const PAY_ICONS: Record<PayMethod, typeof Wallet> = {
  cash: Wallet,
  card: CreditCard,
  transfer: Landmark,
  other: Calculator,
};

export default function RetailWorkspace() {
  const { t } = useAppLocale();
  const { toast } = useToast();
  const { boardEntitlements } = useBilling();

  const [expenses, setExpenses] = useState<RetailExpense[]>([]);
  const [revenues, setRevenues] = useState<RetailRevenue[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [persistStatuses, setPersistStatuses] = useState<Record<string, PersistStatus>>({});
  const [tab, setTab] = useState<Tab>("list");
  const [month, setMonth] = useState(currentMonth());

  const updatePersistStatus = useCallback((key: string, status: PersistStatus) => {
    setPersistStatuses((current) => current[key] === status ? current : { ...current, [key]: status });
  }, []);

  const [modal, setModal] = useState(false);
  const [exDate, setExDate] = useState(todayStr());
  const [exCategory, setExCategory] = useState<ExpenseCategory>("shiiire");
  const [exPay, setExPay] = useState<PayMethod>("cash");
  const [exAmount, setExAmount] = useState("");
  const [exVendor, setExVendor] = useState("");
  const [exNote, setExNote] = useState("");
  const [exTaxRate, setExTaxRate] = useState<"8" | "10" | "none">("10");
  const [salesModal, setSalesModal] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [rvDate, setRvDate] = useState(todayStr());
  const [rvAmount, setRvAmount] = useState("");
  const [rvCustomer, setRvCustomer] = useState("");
  const [rvNote, setRvNote] = useState("");

  const hasBoardAccess = boardEntitlements.includes("retail");
  const trialUsed = useMemo(
    () => countActiveBoardRecords(expenses, revenues),
    [expenses, revenues]
  );

  const saveExpenses = useCallback((e: RetailExpense[]) => {
    return saveExpensesAsync(e);
  }, []);
  const saveRevenues = useCallback((r: RetailRevenue[]) => {
    return saveRevenuesAsync(r);
  }, []);

  const retryExpenses = useDebouncedPersist(loaded, expenses, saveExpenses, 120, (status) => updatePersistStatus("expenses", status));
  const retryRevenues = useDebouncedPersist(loaded, revenues, saveRevenues, 120, (status) => updatePersistStatus("revenues", status));

  const retryFailedSaves = () => {
    if (persistStatuses.expenses === "error") retryExpenses();
    if (persistStatuses.revenues === "error") retryRevenues();
  };

  useEffect(() => {
    let alive = true;
    Promise.all([loadExpensesAsync(), loadRevenuesAsync()])
      .then(([list, rev]) => {
        if (!alive) return;
        setExpenses(list);
        setRevenues(rev);
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const board = boardById("retail");

  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.date.startsWith(month) && !e.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [expenses, month]
  );
  const monthRevenues = useMemo(
    () => revenues.filter((r) => r.date.startsWith(month) && !r.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [revenues, month]
  );
  const monthRevenueTotal = monthRevenues.reduce((s, r) => s + r.amount, 0);

  const summaryRows = useMemo(() => {
    const map = new Map<ExpenseCategory, { count: number; total: number }>();
    for (const e of monthExpenses) {
      const cur = map.get(e.category) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += e.amount;
      map.set(e.category, cur);
    }
    return EXPENSE_CATEGORIES
      .map((c) => ({ category: c.id, label: c.label, count: map.get(c.id)?.count ?? 0, total: map.get(c.id)?.total ?? 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.total - a.total);
  }, [monthExpenses]);

  const monthTotal = useMemo(() => monthExpenses.reduce((s, e) => s + e.amount, 0), [monthExpenses]);
  const monthCount = monthExpenses.length;

  const monthlyTrend = useMemo(() => {
    const out: { month: string; total: number; count: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const list = expenses.filter((e) => !e.deletedAt && e.date.startsWith(key));
      out.push({ month: key, total: list.reduce((s, e) => s + e.amount, 0), count: list.length });
    }
    return out;
  }, [expenses]);

  const vendorOptions = useMemo(
    () => [...new Set(expenses.map((e) => e.vendor).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja")),
    [expenses]
  );

  const payBreakdown = useMemo(() => {
    const map = new Map<PayMethod, number>();
    for (const e of monthExpenses) map.set(e.payMethod, (map.get(e.payMethod) ?? 0) + e.amount);
    return PAY_METHODS.filter((p) => map.has(p.id)).map((p) => ({ pay: p.id, label: p.label, total: map.get(p.id) ?? 0 }));
  }, [monthExpenses]);

  const openNew = () => {
    setExDate(todayStr()); setExCategory("shiiire"); setExPay("cash"); setExAmount(""); setExVendor(""); setExNote(""); setExTaxRate("10");
    setModal(true);
  };

  // 経費CSV一括取込（日付,区分,支払,金額,取引先,備考,税率）
  const importExpensesCsv = async (file: File | undefined) => {
    if (!file) return;
    try {
      const rows = parseBoardCsv(await file.text()).filter((r) => !isHeaderRow(r));
      const now = Date.now();
      const added = rows
        .filter((r) => r.length >= 1 && pick(r, 0))
        .map((r, i) => {
          const catLabel = pick(r, 1);
          const payLabel = pick(r, 2);
          const taxV = pick(r, 6);
          return {
            id: newRetailId(),
            date: pick(r, 0),
            category: (EXPENSE_CATEGORIES.find((c) => c.label === catLabel)?.id || "other") as ExpenseCategory,
            payMethod: (PAY_METHODS.find((p) => p.label === payLabel)?.id || "cash") as PayMethod,
            amount: pickNum(r, 3),
            vendor: pick(r, 4),
            note: pick(r, 5),
            taxRate: (taxV.includes("8") ? "8" : taxV.includes("10") ? "10" : "none") as "8" | "10" | "none",
            createdAt: now + i,
          };
        });
      if (!added.length) {
        toast("info", t("retailCsvEmpty"));
        return;
      }
      const accepted = hasBoardAccess ? added : added.slice(0, boardTrialRemaining(trialUsed));
      if (!accepted.length) {
        toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
        return;
      }
      setExpenses((prev) => [...prev, ...accepted]);
      const skipped = added.length - accepted.length;
      toast("success", skipped
        ? t("boardBatchTrimmed", { limit: BOARD_TRIAL_LIMIT, accepted: accepted.length, skipped })
        : t("retailCsvImported", { count: accepted.length }));
    } catch (err) {
      console.error(err);
      toast("error", t("retailCsvError"));
    }
  };

  const saveExpense = () => {
    const amount = Math.max(1, parseInt(exAmount, 10) || 0);
    if (!amount) {
      toast("info", t("retailAmountRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setExpenses((prev) => [
      ...prev,
      { id: newRetailId(), date: exDate, category: exCategory, payMethod: exPay, amount, vendor: exVendor.trim(), note: exNote.trim(), taxRate: exTaxRate, createdAt: Date.now() },
    ]);
    setModal(false);
  };

  const deleteExpense = (id: string) => {
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, deletedAt: Date.now() } : e)));
    toast("success", t("retailDeleted"));
  };

  // ---- ゴミ箱 ----
  const [recycleOpen, setRecycleOpen] = useState(false);
  const recycleItems = useMemo(() =>
    expenses.filter((e) => e.deletedAt)
      .map((e) => ({ id: e.id, label: `${e.vendor || "—"} ${yen(e.amount)}`, sub: e.date, deletedAt: e.deletedAt as number }))
      .sort((a, b) => b.deletedAt - a.deletedAt),
    [expenses]
  );
  const restoreItem = (id: string) => {
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, deletedAt: undefined } : e)));
    toast("success", t("recycleRestored"));
  };
  const purgeItem = (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    toast("success", t("recyclePurged"));
  };

  const exportListCsv = () => {
    const rows = monthExpenses.map((e) => [e.date, CATEGORY_LABELS[e.category], PAY_LABELS[e.payMethod], e.amount, e.vendor, e.taxRate === "none" ? "なし" : e.taxRate ? e.taxRate + "%" : "", e.note]);
    const csv = [["日付", "区分", "支払方法", "金額(円)", "取引先", "消費税", "備考"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`経費台帳_${month}.csv`, csv);
    toast("success", t("retailExported"));
  };

  const exportSummaryCsv = () => {
    const rows = summaryRows.map((r) => [r.label, r.count, r.total]);
    const csv = [["区分", "件数", "合計(円)"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`経費集計_${month}.csv`, csv);
    toast("success", t("retailExported"));
  };

  const sendMonthToLedger = () => {
    if (!monthCount) return;
    void pushToLedger({
      clientName: "経費・仕入",
      date: month + "-01",
      amount: monthTotal,
      direction: "expense",
      memo: `経費 ${month} ${monthCount}件`,
      source: "小売",
    }).then(() => toast("success", t("retailSentLedger"))).catch(() => toast("error", t("retailLedgerError")));
  };

  // ---- 売上 ----
  const saveRevenue = () => {
    const amount = Math.max(1, parseInt(rvAmount, 10) || 0);
    if (!amount) {
      toast("info", t("retailAmountRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setRevenues((prev) => [
      ...prev,
      { id: newRetailId(), date: rvDate, amount, customer: rvCustomer.trim(), note: rvNote.trim(), createdAt: Date.now() },
    ]);
    setSalesModal(false);
    setRvAmount(""); setRvCustomer(""); setRvNote("");
  };
  const deleteRevenue = (id: string) => {
    setRevenues((prev) => prev.map((r) => (r.id === id ? { ...r, deletedAt: Date.now() } : r)));
    toast("success", t("retailDeleted"));
  };
  const exportRevenuesCsv = () => {
    const rows = monthRevenues.map((r) => [r.date, r.customer, r.amount, r.note]);
    const csv = [["日付", "顧客", "金額(円)", "備考"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`売上_${month}.csv`, csv);
    toast("success", t("retailExported"));
  };

  if (!loaded) {
    return (
      <div className="cons-workspace cons-loading">
        <span className="spinner" />
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="cons-workspace">
      <div className="cons-header">
        <div className="cons-brand">
          <span className="cons-brand-icon"><ShoppingBag size={20} /></span>
          <div>
            <h1>{board.name} <em>β</em></h1>
            <p>{t("retailHeaderDesc")}</p>
          </div>
        </div>
        <div className="cons-header-stats">
          <span><Receipt size={14} /> {expenses.filter((e) => !e.deletedAt).length} {t("retailCountExpenses")}</span>
          <span><Calendar size={14} /> {monthCount} {t("retailCountThisMonth")}</span>
          <span><Banknote size={14} /> {yen(monthTotal)}</span>
          <button type="button" className="cons-btn ghost" onClick={() => setRecycleOpen(true)} title={t("recycleTitle")}>
            <Trash2 size={14} /> {recycleItems.length}
          </button>
        </div>
      </div>

      <BoardSaveStatus statuses={Object.values(persistStatuses)} onRetry={retryFailedSaves} />
      <BetaTrialBanner boardId="retail" count={trialUsed} />

      <OnboardStrip boardId="retail" title={t("retailOnboardTitle")} steps={[t("retailAddExpense"), t("retailAddSale"), t("retailSummary")]} />

      <div className="cons-tabs">
        {([
          ["list", t("retailList"), Receipt],
          ["sales", t("retailSales") + " (" + monthRevenues.length + ")", Banknote],
          ["summary", t("retailSummary"), Banknote],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      <div className="care-client-select">
        <label>{t("retailMonth")}</label>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>

      {/* 一覧 */}
      {tab === "list" && (
        <div className="cons-logs">
          <div className="retail-month-card">
            <div className="retail-month-head"><Calendar size={14} /> {t("retailThisMonth")} <strong>{month}</strong></div>
            <div className="retail-month-stats">
              <span><Receipt size={12} /> {monthCount}件</span>
              <span><Banknote size={12} /> {yen(monthTotal)}</span>
            </div>
          </div>

          <div className="cons-section-head">
            <h3>{t("retailList")}</h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={exportListCsv}><Download size={14} /> {t("retailExportCsv")}</button>
              <button type="button" className="cons-btn ghost" onClick={() => csvInputRef.current?.click()}><Upload size={14} /> {t("retailCsvImport")}</button>
              <input ref={csvInputRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={(e) => void importExpensesCsv(e.target.files?.[0])} />
              <button type="button" className="btn-primary" onClick={openNew}><Plus size={14} /> {t("retailAddExpense")}</button>
            </div>
          </div>
          {monthExpenses.length === 0 ? (
            <div className="cons-empty small">
              <Receipt size={24} />
              <p>{t("retailEmpty")}</p>
              <button className="btn-primary" onClick={openNew}><Plus size={14} /> {t("retailAddExpense")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {monthExpenses.map((e) => {
                const pay = fallbackEnum(e.payMethod, PAY_METHODS.map((p) => p.id), "other" as PayMethod);
                const cat = fallbackEnum(e.category, EXPENSE_CATEGORIES.map((c) => c.id), "other" as ExpenseCategory);
                const PayIcon = PAY_ICONS[pay] ?? Wallet;
                return (
                  <div key={e.id} className="cons-log-card">
                    <div className="cons-log-date">
                      <strong>{e.date}</strong>
                      <span style={{ background: CATEGORY_COLORS[cat] + "22", color: CATEGORY_COLORS[cat] }}>{CATEGORY_LABELS[cat]}</span>
                    </div>
                    <div className="cons-log-body">
                      <p className="cons-log-work">
                        {e.vendor || "—"} <span className="log-fare">{yen(e.amount)}</span>
                      </p>
                      <div className="cons-log-meta">
                        <span><PayIcon size={12} /> {PAY_LABELS[pay]}</span>
                        {e.taxRate && e.taxRate !== "none" && <span>{t("retailTax")} {e.taxRate}%</span>}
                        {e.note && <span className="cons-log-notes">{e.note}</span>}
                      </div>
                    </div>
                    <button type="button" className="cons-photo-delete" onClick={() => deleteExpense(e.id)} title={t("retailDelete")}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 集計 */}
      {tab === "sales" && (
        <div className="cons-logs">
          <div className="cons-section-head">
            <h3>{t("retailSales")} ({monthRevenues.length})</h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={exportRevenuesCsv}><Download size={14} /> {t("retailExportCsv")}</button>
              <button type="button" className="btn-primary" onClick={() => setSalesModal(true)}><Plus size={14} /> {t("retailAddSale")}</button>
            </div>
          </div>
          {monthRevenues.length === 0 ? (
            <div className="cons-empty small">
              <Banknote size={24} />
              <p>{t("retailEmptySales")}</p>
              <button className="btn-primary" onClick={() => setSalesModal(true)}><Plus size={14} /> {t("retailAddSale")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {monthRevenues.map((r) => (
                <div key={r.id} className="cons-log-card">
                  <div className="cons-log-date"><strong>{r.date || "—"}</strong></div>
                  <div className="cons-log-body">
                    <p className="cons-log-work">{r.customer || "—"} <span className="log-fare">{yen(r.amount)}</span></p>
                    {r.note && <div className="cons-log-meta"><span>{r.note}</span></div>}
                  </div>
                  <button type="button" className="cons-photo-delete" onClick={() => deleteRevenue(r.id)} title={t("retailDelete")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "summary" && (
        <div className="care-checks">
          <div className="cons-section-head">
            <h3>{t("retailSummary")} <small className="care-month">{month}</small></h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={exportSummaryCsv}><Download size={14} /> {t("retailExportCsv")}</button>
              <button type="button" className="cons-btn ghost" onClick={sendMonthToLedger} disabled={!monthCount}><Send size={14} /> {t("retailSendLedger")}</button>
            </div>
          </div>

          <div className="care-check-summary">
            <span className="ok"><Banknote size={14} /> {t("retailSales")}: {yen(monthRevenueTotal)}</span>
            <span className="ok"><Receipt size={14} /> {t("retailExpenses")}: {yen(monthTotal)}</span>
            <span className={monthRevenueTotal - monthTotal >= 0 ? "ok" : "ng"}>{t("retailBalance")}: {yen(monthRevenueTotal - monthTotal)}</span>
          </div>

          <div className="retail-trend">
            <h4>{t("retailByMonth")}</h4>
            <div className="retail-trend-bars">
              {monthlyTrend.map((m) => (
                <div key={m.month} className="retail-trend-col">
                  <span className="retail-trend-val">{m.total > 0 ? Math.round(m.total / 1000) + "k" : "0"}</span>
                  <span className="retail-trend-bar"><i style={{ height: m.total > 0 ? Math.max(6, Math.round((m.total / Math.max(1, ...monthlyTrend.map((x) => x.total))) * 100)) + "%" : "4%" }} /></span>
                  <small>{m.month.slice(2)}</small>
                </div>
              ))}
            </div>
          </div>

          {summaryRows.length === 0 ? (
            <div className="cons-empty small">
              <Receipt size={24} />
              <p>{t("retailEmptyMonth")}</p>
            </div>
          ) : (
            <div className="retail-summary-grid">
              {summaryRows.map((r) => {
                const pct = Math.round((r.total / Math.max(1, monthTotal)) * 100);
                return (
                  <div key={r.category} className="retail-summary-card">
                    <div className="retail-summary-head">
                      <span className="retail-summary-dot" style={{ background: CATEGORY_COLORS[r.category] }} />
                      <strong>{r.label}</strong>
                      <em>{pct}%</em>
                    </div>
                    <div className="retail-summary-val"><Banknote size={14} /> {yen(r.total)}</div>
                    <small>{r.count} {t("retailCountExpenses")}</small>
                    <div className="retail-bar"><i style={{ width: pct + "%", background: CATEGORY_COLORS[r.category] }} /></div>
                  </div>
                );
              })}
            </div>
          )}

          {payBreakdown.length > 0 && (
            <div className="retail-pay-breakdown">
              <h4>{t("retailPayBreakdown")}</h4>
              <div className="care-check-summary">
                {payBreakdown.map((p) => {
                  const PIcon = PAY_ICONS[p.pay];
                  return (
                    <span key={p.pay} className="pending">
                      <PIcon size={12} /> {p.label}: {yen(p.total)}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* modal */}
      {modal && (
        <ModalShell ariaLabel={t("retailAddExpense")} onClose={() => setModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("retailAddExpense")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <div className="cons-form-row">
                <label>{t("retailDate")}
                  <input type="date" value={exDate} onChange={(e) => setExDate(e.target.value)} />
                </label>
                <label>{t("retailAmount")} <b>*</b>
                  <input type="number" min={1} value={exAmount} onChange={(e) => setExAmount(e.target.value)} placeholder="0" />
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("retailCategory")}
                  <select value={exCategory} onChange={(e) => setExCategory(e.target.value as ExpenseCategory)}>
                    {EXPENSE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
                <label>{t("retailPay")}
                  <select value={exPay} onChange={(e) => setExPay(e.target.value as PayMethod)}>
                    {PAY_METHODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </label>
              </div>
              <label>{t("retailVendor")}
                <input value={exVendor} onChange={(e) => setExVendor(e.target.value)} list="retail-vendors" placeholder={t("retailVendorPlaceholder")} />
                <datalist id="retail-vendors">
                  {vendorOptions.map((v) => <option key={v} value={v} />)}
                </datalist>
              </label>
              <div className="cons-form-row">
                <label>{t("retailTaxRate")}
                  <select value={exTaxRate} onChange={(e) => setExTaxRate(e.target.value as "8" | "10" | "none")}>
                    <option value="10">10%</option>
                    <option value="8">8%</option>
                    <option value="none">{t("retailTaxNone")}</option>
                  </select>
                </label>
                <div />
              </div>
              <label>{t("retailNote")}
                <textarea value={exNote} onChange={(e) => setExNote(e.target.value)} rows={2} />
              </label>
              <div className="cons-capture-actions">
                <BoardOcrButton
                  label={t("retailOcrCapture")}
                  onResult={(r) => {
                    const mapped = mapRetailOcr(r);
                    if (mapped.vendor) setExVendor(mapped.vendor);
                    if (mapped.amount) setExAmount(String(mapped.amount));
                    if (mapped.date) setExDate(mapped.date);
                    if (mapped.payMethod) setExPay(mapped.payMethod);
                    if (mapped.category) setExCategory(mapped.category);
                    if (mapped.taxRate) setExTaxRate(mapped.taxRate);
                    setExNote((current) => appendOcrNote(
                      appendOcrNote(current, mapped.note || ""),
                      buildOcrAuditNote(r, "経費"),
                    ));
                  }}
                />
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setModal(false)}>{t("retailCancel")}</button>
              <button className="btn-primary" onClick={saveExpense}><Save size={14} /> {t("retailSave")}</button>
            </div>
        </ModalShell>
      )}

      {recycleOpen && (
        <RecycleBin items={recycleItems} onRestore={restoreItem} onPurge={purgeItem} onClose={() => setRecycleOpen(false)} />
      )}

      {salesModal && (
        <ModalShell ariaLabel={t("retailAddSale")} onClose={() => setSalesModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("retailAddSale")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setSalesModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <div className="cons-form-row">
                <label>{t("retailDate")}
                  <input type="date" value={rvDate} onChange={(e) => setRvDate(e.target.value)} />
                </label>
                <label>{t("retailAmount")} <b>*</b>
                  <input type="number" min={1} value={rvAmount} onChange={(e) => setRvAmount(e.target.value)} placeholder="0" />
                </label>
              </div>
              <label>{t("retailCustomer")}
                <input value={rvCustomer} onChange={(e) => setRvCustomer(e.target.value)} placeholder={t("retailCustomerPlaceholder")} />
              </label>
              <label>{t("retailNote")}
                <textarea value={rvNote} onChange={(e) => setRvNote(e.target.value)} rows={2} />
              </label>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setSalesModal(false)}>{t("retailCancel")}</button>
              <button className="btn-primary" onClick={saveRevenue}><Save size={14} /> {t("retailSave")}</button>
            </div>
        </ModalShell>
      )}
    </div>
  );
}
