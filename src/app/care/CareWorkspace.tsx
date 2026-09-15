import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Calendar, Check, ClipboardList, Download, FileText, ShieldCheck,
  HeartPulse, Pencil, Plus, Save, Sparkles, Stethoscope, Trash2, UserRound, Users, X, XCircle, Clock,
} from "lucide-react";
import type { CareCheck, CareClient, CareRecord, CareServiceType, CheckStatus } from "../../lib/care/types";
import { CARE_CHECK_ITEMS, CARE_RECORD_TEMPLATES, CARE_ROLES, CARE_SERVICE_TYPES, currentMonth, newCareId } from "../../lib/care/types";
import { loadChecksAsync, loadClientsAsync, loadRecordsAsync, saveChecksAsync, saveClientsAsync, saveRecordsAsync } from "../../lib/care/storage";
import { fallbackEnum } from "../../lib/sanitize";
import { useAppLocale } from "../../components/useAppLocale";
import { useToast } from "../../components/useToast";
import { boardById } from "../../config/boards";
import { BOARD_TRIAL_LIMIT, trialFull } from "../../config/boards";
import { isBoardSubscribed } from "../../lib/subscriptions";
import BetaTrialBanner from "../../components/BetaTrialBanner";
import OnboardStrip from "../../components/OnboardStrip";
import RecycleBin from "../../components/RecycleBin";
import { useDebouncedPersist } from "../../lib/useDebouncedPersist";
import { detectBonusFromRecords } from "../../lib/care/bonusDetect";

const SERVICE_LABELS: Record<CareServiceType, string> = {
  home: "訪問介護",
  daycare: "通所介護",
  facility: "施設入所",
  other: "その他",
};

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

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

const STATUS_LABELS: Record<CheckStatus, string> = {
  pending: "未確認",
  ok: "確認済み",
  ng: "不備あり",
};

interface Props {
  onOpenCreator?: () => void;
}

export default function CareWorkspace({ onOpenCreator }: Props) {
  const { t } = useAppLocale();
  const { toast } = useToast();

  const [clients, setClients] = useState<CareClient[]>([]);
  const [records, setRecords] = useState<CareRecord[]>([]);
  const [checks, setChecks] = useState<CareCheck[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [tab, setTab] = useState<"clients" | "records" | "checks">("clients");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [checkMonth, setCheckMonth] = useState(currentMonth());

  // client modal
  const [clientModal, setClientModal] = useState(false);
  const [editClientId, setEditClientId] = useState<string | null>(null);
  const [cName, setCName] = useState("");
  const [cType, setCType] = useState<CareServiceType>("home");
  const [cStart, setCStart] = useState("");
  const [cStaff, setCStaff] = useState("");
  const [cNotes, setCNotes] = useState("");

  // record modal
  const [recordModal, setRecordModal] = useState(false);
  const [rDate, setRDate] = useState(todayStr());
  const [rRole, setRRole] = useState(CARE_ROLES[0]);
  const [rMinutes, setRMinutes] = useState("30");
  const [rContent, setRContent] = useState("");

  const saveClients = useCallback((c: CareClient[]) => {
    void saveClientsAsync(c).catch((err) => console.warn("care save failed", err));
  }, []);
  const saveRecords = useCallback((r: CareRecord[]) => {
    void saveRecordsAsync(r).catch((err) => console.warn("care records save failed", err));
  }, []);
  const saveChecks = useCallback((c: CareCheck[]) => {
    void saveChecksAsync(c).catch((err) => console.warn("care checks save failed", err));
  }, []);

  useDebouncedPersist(loaded, clients, saveClients);
  useDebouncedPersist(loaded, records, saveRecords);
  useDebouncedPersist(loaded, checks, saveChecks);

  useEffect(() => {
    let alive = true;
    Promise.all([loadClientsAsync(), loadRecordsAsync(), loadChecksAsync()])
      .then(([cl, rc, ck]) => {
        if (!alive) return;
        setClients(cl);
        setRecords(rc);
        setChecks(ck);
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const selectedClient = useMemo(() => clients.find((c) => c.id === selectedClientId) ?? null, [clients, selectedClientId]);
  const clientRecords = useMemo(
    () => records.filter((r) => r.clientId === selectedClientId && !r.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [records, selectedClientId]
  );
  const recordCount = (cid: string) => records.filter((r) => r.clientId === cid && !r.deletedAt).length;
  const latestRecordOf = (cid: string) =>
    records.filter((r) => r.clientId === cid && !r.deletedAt).sort((a, b) => b.date.localeCompare(a.date))[0]?.date;

  const board = boardById("care");

  // ---- month checks ----
  const monthChecks = useMemo(() => {
    const list = CARE_CHECK_ITEMS.map((item) => ({
      item,
      check: checks.find((c) => c.month === checkMonth && c.itemId === item.id) ?? null,
    }));
    return list;
  }, [checks, checkMonth]);

  const setCheckStatus = (itemId: string, status: CheckStatus) => {
    setChecks((prev) => {
      const existing = prev.find((c) => c.month === checkMonth && c.itemId === itemId);
      if (existing) {
        return prev.map((c) => (c.id === existing.id ? { ...c, status, updatedAt: Date.now() } : c));
      }
      return [...prev, { id: newCareId(), month: checkMonth, itemId, status, note: "", updatedAt: Date.now() }];
    });
  };
  const setCheckNote = (itemId: string, note: string) => {
    setChecks((prev) => {
      const existing = prev.find((c) => c.month === checkMonth && c.itemId === itemId);
      if (existing) {
        return prev.map((c) => (c.id === existing.id ? { ...c, note, updatedAt: Date.now() } : c));
      }
      return [...prev, { id: newCareId(), month: checkMonth, itemId, status: "pending" as CheckStatus, note, updatedAt: Date.now() }];
    });
  };
  const checkTotals = useMemo(() => {
    const list = monthChecks.map(({ check }) => check?.status ?? "pending");
    return {
      ok: list.filter((s) => s === "ok").length,
      ng: list.filter((s) => s === "ng").length,
      pending: list.filter((s) => s === "pending").length,
    };
  }, [monthChecks]);

  const detectedBonus = useMemo(() => detectBonusFromRecords(records.filter((r) => !r.deletedAt)), [records]);

  // ---- CRUD ----
  const openNewClient = () => {
    setEditClientId(null);
    setCName(""); setCType("home"); setCStart(""); setCStaff(""); setCNotes("");
    setClientModal(true);
  };
  const openEditClient = () => {
    if (!selectedClient) return;
    setEditClientId(selectedClient.id);
    setCName(selectedClient.name); setCType(selectedClient.serviceType);
    setCStart(selectedClient.startDate); setCStaff(selectedClient.staff); setCNotes(selectedClient.notes);
    setClientModal(true);
  };
  const saveClient = () => {
    if (!cName.trim()) {
      toast("info", t("careNameRequired"));
      return;
    }
    if (trialFull(clients.length) && !isBoardSubscribed("care")) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    if (editClientId) {
      setClients((prev) => prev.map((c) =>
        c.id === editClientId
          ? { ...c, name: cName.trim(), serviceType: cType, startDate: cStart, staff: cStaff.trim(), notes: cNotes.trim() }
          : c
      ));
      toast("success", t("careSaved"));
    } else {
      const id = newCareId();
      setClients((prev) => [...prev, { id, name: cName.trim(), serviceType: cType, startDate: cStart, staff: cStaff.trim(), notes: cNotes.trim(), createdAt: Date.now() }]);
      setSelectedClientId(id);
      setTab("records");
      toast("success", t("careClientCreated"));
    }
    setClientModal(false);
  };
  const deleteClient = (id: string) => {
    setClients((prev) => prev.map((c) => (c.id === id ? { ...c, deletedAt: Date.now() } : c)));
    if (selectedClientId === id) setSelectedClientId("");
    toast("success", t("careDeleted"));
  };

  const openNewRecord = () => {
    setRDate(todayStr()); setRRole(CARE_ROLES[0]); setRMinutes("30"); setRContent("");
    setRecordModal(true);
  };
  const saveRecord = () => {
    if (!selectedClient) return;
    if (!rContent.trim()) {
      toast("info", t("careContentRequired"));
      return;
    }
    const minutes = Math.max(1, Math.min(1440, parseInt(rMinutes, 10) || 30));
    setRecords((prev) => [
      ...prev,
      { id: newCareId(), clientId: selectedClient.id, date: rDate, role: rRole, minutes, content: rContent.trim(), createdAt: Date.now() },
    ]);
    setRecordModal(false);
    toast("success", t("careSaved"));
  };
  const deleteRecord = (id: string) => {
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, deletedAt: Date.now() } : r)));
    toast("success", t("careDeleted"));
  };

  // ---- ゴミ箱 ----
  const [recycleOpen, setRecycleOpen] = useState(false);
  const recycleItems = useMemo(() => {
    const list = [
      ...clients.filter((c) => c.deletedAt).map((c) => ({ id: c.id, label: c.name, sub: t("careCountClients"), deletedAt: c.deletedAt as number })),
      ...records.filter((r) => r.deletedAt).map((r) => ({ id: r.id, label: `${r.date} ${r.content}`, sub: t("careCountRecords"), deletedAt: r.deletedAt as number })),
    ];
    return list.sort((a, b) => b.deletedAt - a.deletedAt);
  }, [clients, records, t]);
  const restoreItem = (id: string) => {
    setClients((prev) => prev.map((c) => (c.id === id ? { ...c, deletedAt: undefined } : c)));
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, deletedAt: undefined } : r)));
    toast("success", t("recycleRestored"));
  };
  const purgeItem = (id: string) => {
    setClients((prev) => prev.filter((c) => c.id !== id));
    setRecords((prev) => prev.filter((r) => r.id !== id));
    toast("success", t("recyclePurged"));
  };

  const exportRecordsCsv = () => {
    if (!selectedClient) return;
    const rows = clientRecords.map((r) => [r.date, r.role, r.minutes, r.content]);
    const csv = [["日付", "職種", "所要時間(分)", "記録内容"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`ケア記録_${selectedClient.name}.csv`, csv);
    toast("success", t("careExported"));
  };

  const exportChecksCsv = () => {
    const rows = monthChecks.map(({ item, check }) => [
      item.category, item.label, STATUS_LABELS[check?.status ?? "pending"], check?.note ?? "",
    ]);
    const csv = [["区分", "加算・項目", "状態", "備考"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`加算チェック_${checkMonth}.csv`, csv);
    toast("success", t("careExported"));
  };

  // 記録月報CSV（月の記録を利用者別に集計）
  const exportRecordsMonthly = () => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const monthRecords = records.filter((r) => !r.deletedAt && r.date.startsWith(month));
    const byClient = new Map<string, { count: number; minutes: number }>();
    for (const r of monthRecords) {
      const cur = byClient.get(r.clientId) ?? { count: 0, minutes: 0 };
      cur.count += 1;
      cur.minutes += r.minutes;
      byClient.set(r.clientId, cur);
    }
    const rows = [...byClient.entries()].map(([cid, v]) => [
      clients.find((c) => c.id === cid)?.name || "—",
      v.count,
      v.minutes,
    ]);
    const csv = [["利用者", "記録件数", "所要時間(分)"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`記録月報_${month}.csv`, csv);
    toast("success", t("careExported"));
  };

  const openFeeInvoice = () => {
    if (!selectedClient) return;
    try {
      sessionStorage.setItem(
        "ft-board-request",
        JSON.stringify({
          client: selectedClient.name,
          name: `${selectedClient.name} 利用料`,
          notes: `【介護】${SERVICE_LABELS[fallbackEnum(selectedClient.serviceType, CARE_SERVICE_TYPES.map((s) => s.id), "other" as CareServiceType)]}`,
        })
      );
    } catch {}
    onOpenCreator?.();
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
          <span className="cons-brand-icon"><Stethoscope size={20} /></span>
          <div>
            <h1>{board.name} <em>β</em></h1>
            <p>{t("careHeaderDesc")}</p>
          </div>
        </div>
        <div className="cons-header-stats">
          <span><Users size={14} /> {clients.filter((c) => !c.deletedAt).length} {t("careCountClients")}</span>
          <span><ClipboardList size={14} /> {records.filter((r) => !r.deletedAt).length} {t("careCountRecords")}</span>
          <span><HeartPulse size={14} /> {checkTotals.ok + checkTotals.ng}/{monthChecks.length} {t("careCountChecks")}</span>
          <button type="button" className="cons-btn ghost" onClick={() => setRecycleOpen(true)} title={t("recycleTitle")}>
            <Trash2 size={14} /> {recycleItems.length}
          </button>
          <button type="button" className="cons-btn ghost" onClick={exportRecordsMonthly} title={t("careMonthly")}>
            <Download size={14} /> {t("careMonthly")}
          </button>
        </div>
      </div>

      <BetaTrialBanner boardId="care" count={clients.length + records.length} />

      <OnboardStrip boardId="care" title={t("careOnboardTitle")} steps={[t("careNewClient"), t("careAddRecord"), t("careChecks")]} />

      <div className="care-privacy-strip">
        <ShieldCheck size={14} /> {t("carePrivacyPromise")}
      </div>

      <div className="cons-tabs">
        {([
          ["clients", t("careClients"), Users],
          ["records", t("careRecords"), ClipboardList],
          ["checks", t("careChecks"), HeartPulse],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* 利用者 */}
      {tab === "clients" && (
        <div className="cons-photos">
          <div className="cons-section-head">
            <h3>{t("careClients")}</h3>
            <div className="cons-section-actions">
              <button type="button" className="btn-primary" onClick={openNewClient}><Plus size={14} /> {t("careNewClient")}</button>
            </div>
          </div>
          {clients.length === 0 ? (
            <div className="cons-empty small">
              <UserRound size={24} />
              <p>{t("careEmptyClients")}</p>
              <button className="btn-primary" onClick={openNewClient}><Plus size={14} /> {t("careNewClient")}</button>
            </div>
          ) : (
            <div className="cons-project-grid">
              {[...clients].filter((c) => !c.deletedAt).sort((a, b) => b.createdAt - a.createdAt).map((c) => (
                <div key={c.id} className="cons-project-card" role="button" tabIndex={0} onClick={() => { setSelectedClientId(c.id); setTab("records"); }} onKeyDown={(e) => { if (e.key === "Enter") { setSelectedClientId(c.id); setTab("records"); } }}>
                  <div className="cons-project-card-head">
                    <strong>{c.name}</strong>
                    <span><ArrowLeft size={14} style={{ transform: "rotate(180deg)" }} /></span>
                  </div>
                  <div className="cons-project-card-meta">
                    <span><HeartPulse size={12} /> {SERVICE_LABELS[fallbackEnum(c.serviceType, CARE_SERVICE_TYPES.map((s) => s.id), "other" as CareServiceType)]}</span>
                    {c.staff && <span><UserRound size={12} /> {c.staff}</span>}
                  </div>
                  <div className="cons-project-card-dates">
                    <Calendar size={12} /> {t("careStart")}: {c.startDate || "—"}
                  </div>
                  <div className="cons-project-card-tags">
                    <span><ClipboardList size={12} /> {recordCount(c.id)}</span>
                    {latestRecordOf(c.id) && <span className="care-latest"><Calendar size={12} /> {latestRecordOf(c.id)}</span>}
                  </div>
                  <button type="button" className="care-card-delete" title={t("careDelete")} onClick={(e) => { e.stopPropagation(); deleteClient(c.id); }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ケア記録 */}
      {tab === "records" && (
        <div className="cons-logs">
          <div className="cons-section-head">
            <h3>{t("careRecords")}</h3>
            <div className="cons-section-actions">
              {selectedClient && (
                <>
                  <button type="button" className="cons-btn ghost" onClick={openFeeInvoice}><FileText size={14} /> {t("careCreateInvoice")}</button>
                  <button type="button" className="cons-btn ghost" onClick={exportRecordsCsv}><Download size={14} /> {t("careExportCsv")}</button>
                  <button type="button" className="btn-primary" onClick={openNewRecord}><Plus size={14} /> {t("careAddRecord")}</button>
                </>
              )}
            </div>
          </div>

          <div className="care-client-select">
            <label>{t("careSelectClient")}</label>
            <select value={selectedClientId} onChange={(e) => setSelectedClientId(e.target.value)}>
              <option value="">{t("careNoClientSelected")}</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {selectedClient && (
              <button type="button" className="cons-btn ghost" onClick={openEditClient}><Pencil size={12} /> {t("careEdit")}</button>
            )}
          </div>

          {!selectedClient ? (
            <div className="cons-empty small">
              <UserRound size={24} />
              <p>{t("carePickClientHint")}</p>
            </div>
          ) : clientRecords.length === 0 ? (
            <div className="cons-empty small">
              <ClipboardList size={24} />
              <p>{t("careEmptyRecords")}</p>
              <button className="btn-primary" onClick={openNewRecord}><Plus size={14} /> {t("careAddRecord")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {clientRecords.map((r) => (
                <div key={r.id} className="cons-log-card">
                  <div className="cons-log-date">
                    <strong>{r.date}</strong>
                    <span>{r.role}</span>
                  </div>
                  <div className="cons-log-body">
                    <p className="cons-log-work">{r.content}</p>
                    <div className="cons-log-meta">
                      <span><Clock size={12} /> {r.minutes}分</span>
                    </div>
                  </div>
                  <button type="button" className="cons-photo-delete" onClick={() => deleteRecord(r.id)} title={t("careDelete")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 加算チェック */}
      {tab === "checks" && (
        <div className="care-checks">
          <div className="cons-section-head">
            <h3>{t("careChecks")} <small className="care-month">{checkMonth}</small></h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={exportChecksCsv}><Download size={14} /> {t("careExportCsv")}</button>
              <button
                type="button"
                className="cons-btn ghost"
                onClick={() => {
                  monthChecks.filter(({ check }) => !check || check.status === "pending").forEach(({ item }) => setCheckStatus(item.id, "ok"));
                  toast("success", t("careMarkAllDone"));
                }}
              >
                <Check size={14} /> {t("careMarkAll")}
              </button>
            </div>
          </div>

          <div className="care-client-select">
            <label>{t("careCheckMonth")}</label>
            <input type="month" value={checkMonth} onChange={(e) => setCheckMonth(e.target.value)} />
          </div>

          <div className="care-check-summary">
            <span className="ok"><Check size={14} /> {checkTotals.ok}</span>
            <span className="ng"><XCircle size={14} /> {checkTotals.ng}</span>
            <span className="pending"><Clock size={14} /> {checkTotals.pending}</span>
            <em>{Math.round((checkTotals.ok / Math.max(1, monthChecks.length)) * 100)}% {t("careCheckProgress")}</em>
          </div>

          <p className="care-compliance-note">{t("careComplianceNote")}</p>

          {detectedBonus.length > 0 && (
            <div className="care-detect">
              <h4><Sparkles size={14} /> {t("careDetectedBonus")}</h4>
              <div className="care-detect-list">
                {detectedBonus.map((d) => (
                  <button
                    key={d.itemId}
                    type="button"
                    className="care-detect-item"
                    onClick={() => {
                      setCheckStatus(d.itemId, "ok");
                      toast("success", t("careMarkDetected"));
                    }}
                  >
                    <span className="care-detect-label">{d.label}</span>
                    <span className="care-detect-count">{d.count}件</span>
                    <span className="care-detect-action">{t("careMarkDetected")}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="care-check-table">
            <div className="care-check-row head">
              <span>{t("careCategory")}</span>
              <span>{t("careItem")}</span>
              <span>{t("careStatus")}</span>
              <span>{t("careNotes")}</span>
            </div>
            {monthChecks.map(({ item, check }) => {
              const status = check?.status ?? "pending";
              return (
                <div key={item.id} className="care-check-row">
                  <span className="care-check-cat">{item.category}</span>
                  <span className="care-check-item">{item.label}</span>
                  <span className="care-check-status">
                    {(["ok", "ng", "pending"] as CheckStatus[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        className={status === s ? "on " + s : ""}
                        onClick={() => setCheckStatus(item.id, s)}
                      >
                        {s === "ok" ? <Check size={12} /> : s === "ng" ? <XCircle size={12} /> : <Clock size={12} />}
                        {STATUS_LABELS[s]}
                      </button>
                    ))}
                  </span>
                  <span className="care-check-note">
                    <input
                      value={check?.note ?? ""}
                      placeholder="—"
                      onChange={(e) => setCheckNote(item.id, e.target.value)}
                    />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* client modal */}
      {clientModal && (
        <div className="cons-modal-backdrop" onClick={() => setClientModal(false)}>
          <div className="cons-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cons-modal-head">
              <h3>{editClientId ? t("careEditClient") : t("careNewClient")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setClientModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <label>{t("careName")} <b>*</b>
                <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder={t("careNamePlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("careServiceType")}
                  <select value={cType} onChange={(e) => setCType(e.target.value as CareServiceType)}>
                    {CARE_SERVICE_TYPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </label>
                <label>{t("careStart")}
                  <input type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} />
                </label>
              </div>
              <label>{t("careStaff")}
                <input value={cStaff} onChange={(e) => setCStaff(e.target.value)} placeholder={t("careStaffPlaceholder")} />
              </label>
              <label>{t("careNotes")}
                <textarea value={cNotes} onChange={(e) => setCNotes(e.target.value)} rows={2} />
              </label>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setClientModal(false)}>{t("careCancel")}</button>
              <button className="btn-primary" onClick={saveClient}><Save size={14} /> {t("careSave")}</button>
            </div>
          </div>
        </div>
      )}

      {/* record modal */}
      {recordModal && selectedClient && (
        <div className="cons-modal-backdrop" onClick={() => setRecordModal(false)}>
          <div className="cons-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cons-modal-head">
              <h3>{t("careAddRecord")} <span className="care-modal-client">{selectedClient.name}</span></h3>
              <button type="button" className="cons-modal-close" onClick={() => setRecordModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <div className="cons-form-row">
                <label>{t("careDate")}
                  <input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} />
                </label>
                <label>{t("careRole")}
                  <select value={rRole} onChange={(e) => setRRole(e.target.value)}>
                    {CARE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("careMinutes")}
                  <input type="number" min={1} max={1440} value={rMinutes} onChange={(e) => setRMinutes(e.target.value)} />
                </label>
                <div />
              </div>
              <label>{t("careContent")} <b>*</b>
                <textarea value={rContent} onChange={(e) => setRContent(e.target.value)} rows={3} placeholder={t("careContentPlaceholder")} />
              </label>
              <div className="care-template-block">
                <small>{t("careTemplate")}</small>
                <div className="care-template-chips">
                  {CARE_RECORD_TEMPLATES.map((tmpl) => (
                    <button key={tmpl} type="button" className="care-template-chip" onClick={() => setRContent(tmpl)}>
                      {tmpl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setRecordModal(false)}>{t("careCancel")}</button>
              <button className="btn-primary" onClick={saveRecord}><Save size={14} /> {t("careSave")}</button>
            </div>
          </div>
        </div>
      )}

      {recycleOpen && (
        <RecycleBin items={recycleItems} onRestore={restoreItem} onPurge={purgeItem} onClose={() => setRecycleOpen(false)} />
      )}
    </div>
  );
}