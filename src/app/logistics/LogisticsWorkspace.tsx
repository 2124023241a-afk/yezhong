import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Calendar, Download, FileText, Plus,
  Save, Send, Trash2, Truck, Upload, UserRound, Users, Wrench, X, Banknote, Route, Fuel,
} from "lucide-react";
import type { LogisticsTrip, LogisticsVehicle, TripSummaryRow } from "../../lib/logistics/types";
import { VEHICLE_TYPES, newLogisticsId } from "../../lib/logistics/types";
import {
  loadTripsAsync, loadVehiclesAsync, saveTripsAsync, saveVehiclesAsync,
} from "../../lib/logistics/storage";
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
import { appendOcrNote, buildOcrAuditNote, mapLogisticsOcr } from "../../lib/boardOcrMapping";
import { useDebouncedPersist } from "../../lib/useDebouncedPersist";
import type { PersistStatus } from "../../lib/useDebouncedPersist";
import { pushToLedger } from "../../lib/invoice/crossBoard";
import { htmlToPdfBlob } from "../../utils/converters";
import { isHeaderRow, parseBoardCsv, pick, pickNum } from "../../lib/boardCsv";

type Tab = "vehicles" | "trips" | "summary";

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

interface Props {
  onOpenCreator?: () => void;
}

export default function LogisticsWorkspace({ onOpenCreator }: Props) {
  const { t } = useAppLocale();
  const { toast } = useToast();
  const { boardEntitlements } = useBilling();

  const [vehicles, setVehicles] = useState<LogisticsVehicle[]>([]);
  const [trips, setTrips] = useState<LogisticsTrip[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [persistStatuses, setPersistStatuses] = useState<Record<string, PersistStatus>>({});
  const [tab, setTab] = useState<Tab>("trips");
  const [summaryMonth, setSummaryMonth] = useState(currentMonth());

  const updatePersistStatus = useCallback((key: string, status: PersistStatus) => {
    setPersistStatuses((current) => current[key] === status ? current : { ...current, [key]: status });
  }, []);

  const [vehicleModal, setVehicleModal] = useState(false);
  const [vPlate, setVPlate] = useState("");
  const [vType, setVType] = useState(VEHICLE_TYPES[0]);
  const [vLoad, setVLoad] = useState("");

  const [tripModal, setTripModal] = useState(false);
  const [tpDate, setTpDate] = useState(todayStr());
  const [tpVehicle, setTpVehicle] = useState("");
  const [tpDriver, setTpDriver] = useState("");
  const [tpClient, setTpClient] = useState("");
  const [tpFrom, setTpFrom] = useState("");
  const [tpTo, setTpTo] = useState("");
  const [tpDist, setTpDist] = useState("");
  const [tpFare, setTpFare] = useState("");
  const [tpFuel, setTpFuel] = useState("");
  const [tpFuelLiters, setTpFuelLiters] = useState("");
  const [tpNotes, setTpNotes] = useState("");
  const csvInputRef = useRef<HTMLInputElement>(null);

  const hasBoardAccess = boardEntitlements.includes("logistics");
  const trialUsed = useMemo(
    () => countActiveBoardRecords(vehicles, trips),
    [vehicles, trips]
  );

  const saveVehicles = useCallback((v: LogisticsVehicle[]) => {
    return saveVehiclesAsync(v);
  }, []);
  const saveTrips = useCallback((tr: LogisticsTrip[]) => {
    return saveTripsAsync(tr);
  }, []);

  const retryVehicles = useDebouncedPersist(loaded, vehicles, saveVehicles, 120, (status) => updatePersistStatus("vehicles", status));
  const retryTrips = useDebouncedPersist(loaded, trips, saveTrips, 120, (status) => updatePersistStatus("trips", status));

  const retryFailedSaves = () => {
    if (persistStatuses.vehicles === "error") retryVehicles();
    if (persistStatuses.trips === "error") retryTrips();
  };

  useEffect(() => {
    let alive = true;
    Promise.all([loadVehiclesAsync(), loadTripsAsync()])
      .then(([v, tr]) => {
        if (!alive) return;
        setVehicles(v);
        setTrips(tr);
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const board = boardById("logistics");

  const vehicleLabel = useCallback(
    (id: string) => vehicles.find((v) => v.id === id)?.plate ?? "—",
    [vehicles]
  );

  const tripCount = (vid: string) => trips.filter((tr) => tr.vehicleId === vid).length;
  const vehicleDistance = (vid: string) => trips.filter((tr) => tr.vehicleId === vid).reduce((s, tr) => s + tr.distance, 0);

  // summary by client for a month
  const summaryRows = useMemo<TripSummaryRow[]>(() => {
    const monthTrips = trips.filter((tr) => tr.date.startsWith(summaryMonth) && !tr.deletedAt);
    const map = new Map<string, { count: number; distance: number; fare: number }>();
    for (const tr of monthTrips) {
      const key = tr.client || t("logUnassigned");
      const cur = map.get(key) ?? { count: 0, distance: 0, fare: 0 };
      cur.count += 1;
      cur.distance += tr.distance;
      cur.fare += tr.fare;
      map.set(key, cur);
    }
    return [...map.entries()]
      .map(([client, v]) => ({ client, ...v }))
      .sort((a, b) => b.fare - a.fare);
  }, [trips, summaryMonth, t]);

  const monthTotal = useMemo(() => summaryRows.reduce((s, r) => s + r.fare, 0), [summaryRows]);
  const monthDistance = useMemo(() => summaryRows.reduce((s, r) => s + r.distance, 0), [summaryRows]);

  const driverRows = useMemo(() => {
    const monthTrips = trips.filter((tr) => tr.date.startsWith(summaryMonth) && !tr.deletedAt);
    const map = new Map<string, { count: number; distance: number; fare: number; fuel: number; liters: number }>();
    for (const tr of monthTrips) {
      const key = tr.driver || t("logUnassigned");
      const cur = map.get(key) ?? { count: 0, distance: 0, fare: 0, fuel: 0, liters: 0 };
      cur.count += 1;
      cur.distance += tr.distance;
      cur.fare += tr.fare;
      cur.fuel += tr.fuel ?? 0;
      cur.liters += tr.fuelLiters ?? 0;
      map.set(key, cur);
    }
    return [...map.entries()]
      .map(([driver, v]) => ({ driver, ...v, kmPerL: v.liters > 0 ? v.distance / v.liters : 0 }))
      .sort((a, b) => b.fare - a.fare);
  }, [trips, summaryMonth, t]);

  const vehicleRows = useMemo(() => {
    const monthTrips = trips.filter((tr) => tr.date.startsWith(summaryMonth) && !tr.deletedAt);
    const map = new Map<string, { count: number; distance: number; fare: number }>();
    for (const tr of monthTrips) {
      const key = tr.vehicleId ? vehicleLabel(tr.vehicleId) : t("logNoVehicle");
      const cur = map.get(key) ?? { count: 0, distance: 0, fare: 0 };
      cur.count += 1;
      cur.distance += tr.distance;
      cur.fare += tr.fare;
      map.set(key, cur);
    }
    return [...map.entries()]
      .map(([vehicle, v]) => ({ vehicle, ...v }))
      .sort((a, b) => b.fare - a.fare);
  }, [trips, summaryMonth, t, vehicleLabel]);

  const todayTrips = useMemo(() => trips.filter((tr) => !tr.deletedAt && tr.date === todayStr()), [trips]);
  const todayKm = todayTrips.reduce((s, tr) => s + tr.distance, 0);
  const todayFare = todayTrips.reduce((s, tr) => s + tr.fare, 0);

  // ドライバー日報PDF（対象月の運行をまとめて書き出す）
  const exportDriverReportPdf = async (driver: string) => {
    const rows = trips
      .filter((tr) => !tr.deletedAt && tr.date.startsWith(summaryMonth) && (tr.driver || t("logUnassigned")) === driver)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) return;
    const trHtml = rows
      .map(
        (tr) =>
          `<tr><td>${tr.date}</td><td>${vehicleLabel(tr.vehicleId)}</td><td>${tr.from || "—"} → ${tr.to || "—"}</td><td>${tr.client}</td><td style="text-align:right">${tr.distance}</td><td style="text-align:right">${(tr.fare).toLocaleString("ja-JP")}</td></tr>`
      )
      .join("");
    const totalKm = rows.reduce((s, tr) => s + tr.distance, 0);
    const totalFare = rows.reduce((s, tr) => s + tr.fare, 0);
    const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>body{font-family:'Hiragino Sans',sans-serif;font-size:12px;color:#222;padding:24px}h1{font-size:16px;margin:0 0 2px}.sub{color:#666;font-size:11px;margin-bottom:14px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f0f0f0}.sum{margin-top:12px;font-size:13px}</style></head><body><h1>運行日報</h1><div class="sub">ドライバー: ${driver} / ${summaryMonth} / ${rows.length}件</div><table><thead><tr><th>日付</th><th>車両</th><th>区間</th><th>荷主</th><th>距離</th><th>運賃</th></tr></thead><tbody>${trHtml}</tbody></table><div class="sum">合計: ${totalKm}km / ${totalFare.toLocaleString("ja-JP")}円</div></body></html>`;
    try {
      const blob = await htmlToPdfBlob(html);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `運行日報_${driver}_${summaryMonth}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast("success", t("logReportDone"));
    } catch (err) {
      console.error(err);
      toast("error", t("logReportError"));
    }
  };

  const saveVehicle = () => {
    if (!vPlate.trim()) {
      toast("info", t("logPlateRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setVehicles((prev) => [...prev, { id: newLogisticsId(), plate: vPlate.trim(), type: vType, maxLoad: vLoad.trim(), createdAt: Date.now() }]);
    setVehicleModal(false);
  };
  const deleteVehicle = (id: string) => {
    setVehicles((prev) => prev.map((v) => (v.id === id ? { ...v, deletedAt: Date.now() } : v)));
    toast("success", t("logDeleted"));
  };

  // 運行CSV一括取込（日付,車両,ドライバー,荷主,出発,到着,距離,運賃,燃料費,燃料量L）
  const importTripsCsv = async (file: File | undefined) => {
    if (!file) return;
    try {
      const rows = parseBoardCsv(await file.text()).filter((r) => !isHeaderRow(r));
      const now = Date.now();
      const added = rows
        .filter((r) => r.length >= 1 && pick(r, 0))
        .map((r, i) => ({
          id: newLogisticsId(),
          date: pick(r, 0),
          vehicleId: "",
          driver: pick(r, 2),
          client: pick(r, 3),
          from: pick(r, 4),
          to: pick(r, 5),
          distance: pickNum(r, 6),
          fare: pickNum(r, 7),
          fuel: pickNum(r, 8) || undefined,
          fuelLiters: parseFloat(pick(r, 9)) || undefined,
          notes: "",
          createdAt: now + i,
        }));
      if (!added.length) {
        toast("info", t("logCsvEmpty"));
        return;
      }
      const accepted = hasBoardAccess ? added : added.slice(0, boardTrialRemaining(trialUsed));
      if (!accepted.length) {
        toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
        return;
      }
      setTrips((prev) => [...prev, ...accepted]);
      const skipped = added.length - accepted.length;
      toast("success", skipped
        ? t("boardBatchTrimmed", { limit: BOARD_TRIAL_LIMIT, accepted: accepted.length, skipped })
        : t("logCsvImported", { count: accepted.length }));
    } catch (err) {
      console.error(err);
      toast("error", t("logCsvError"));
    }
  };

  const openTrip = () => {
    setTpDate(todayStr()); setTpVehicle(""); setTpDriver(""); setTpClient(""); setTpFrom(""); setTpTo("");
    setTpDist(""); setTpFare(""); setTpFuel(""); setTpFuelLiters(""); setTpNotes("");
    setTripModal(true);
  };

  const saveTrip = () => {
    if (!tpClient.trim()) {
      toast("info", t("logClientRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    const distance = Math.max(0, parseFloat(tpDist) || 0);
    const fare = Math.max(0, parseInt(tpFare, 10) || 0);
    const fuel = Math.max(0, parseInt(tpFuel, 10) || 0);
    const fuelLiters = Math.max(0, parseFloat(tpFuelLiters) || 0);
    setTrips((prev) => [
      ...prev,
      {
        id: newLogisticsId(),
        date: tpDate,
        vehicleId: tpVehicle,
        driver: tpDriver.trim(),
        client: tpClient.trim(),
        from: tpFrom.trim(),
        to: tpTo.trim(),
        distance,
        fare,
        fuel: fuel || undefined,
        fuelLiters: fuelLiters || undefined,
        notes: tpNotes.trim(),
        createdAt: Date.now(),
      },
    ]);
    setTripModal(false);
  };
  const deleteTrip = (id: string) => {
    setTrips((prev) => prev.map((tr) => (tr.id === id ? { ...tr, deletedAt: Date.now() } : tr)));
    toast("success", t("logDeleted"));
  };

  // ---- ゴミ箱 ----
  const [recycleOpen, setRecycleOpen] = useState(false);
  const recycleItems = useMemo(() => {
    const list = [
      ...vehicles.filter((v) => v.deletedAt).map((v) => ({ id: v.id, label: v.plate, sub: t("logCountVehicles"), deletedAt: v.deletedAt as number })),
      ...trips.filter((tr) => tr.deletedAt).map((tr) => ({ id: tr.id, label: `${tr.date} ${tr.client}`, sub: t("logTrips"), deletedAt: tr.deletedAt as number })),
    ];
    return list.sort((a, b) => b.deletedAt - a.deletedAt);
  }, [vehicles, trips, t]);
  const restoreItem = (id: string) => {
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setVehicles((prev) => prev.map((v) => (v.id === id ? { ...v, deletedAt: undefined } : v)));
    setTrips((prev) => prev.map((tr) => (tr.id === id ? { ...tr, deletedAt: undefined } : tr)));
    toast("success", t("recycleRestored"));
  };
  const purgeItem = (id: string) => {
    setVehicles((prev) => prev.filter((v) => v.id !== id));
    setTrips((prev) => prev.filter((tr) => tr.id !== id));
    toast("success", t("recyclePurged"));
  };

  const sendToLedger = (row: TripSummaryRow) => {
    void pushToLedger({
      clientName: row.client,
      date: summaryMonth + "-01",
      amount: row.fare,
      direction: "income",
      memo: `運賃 ${summaryMonth} ${row.count}件`,
      source: "物流",
    }).then(() => toast("success", t("logSentLedger"))).catch(() => toast("error", t("logLedgerError")));
  };

  const exportTripsCsv = () => {
    const rows = [...trips]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((tr) => [tr.date, vehicleLabel(tr.vehicleId), tr.driver, tr.client, tr.from, tr.to, tr.distance, tr.fare, tr.notes]);
    const csv = [["日付", "車両", "ドライバー", "荷主", "出発地", "到着地", "距離(km)", "運賃(円)", "備考"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv("運行記録.csv", csv);
    toast("success", t("logExported"));
  };

  const exportSummaryCsv = () => {
    const rows = summaryRows.map((r) => [r.client, r.count, r.distance, r.fare]);
    const csv = [["荷主", "件数", "距離(km)", "運賃(円)"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`運賃集計_${summaryMonth}.csv`, csv);
    toast("success", t("logExported"));
  };

  const openFareInvoice = (row: TripSummaryRow) => {
    try {
      sessionStorage.setItem(
        "ft-board-request",
        JSON.stringify({
          client: row.client,
          name: `${row.client} 運賃`,
          notes: `【運送】集計：${summaryMonth} / ${row.count}件 / 距離 ${row.distance.toLocaleString("ja-JP")}km`,
          rows: [{ itemName: `運送料（${row.count}件）`, quantity: 1, unitPrice: row.fare }],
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
          <span className="cons-brand-icon"><Truck size={20} /></span>
          <div>
            <h1>{board.name} <em>β</em></h1>
            <p>{t("logHeaderDesc")}</p>
          </div>
        </div>
        <div className="cons-header-stats">
          <span><Truck size={14} /> {vehicles.filter((v) => !v.deletedAt).length} {t("logCountVehicles")}</span>
          <span><Route size={14} /> {monthDistance.toLocaleString("ja-JP")}km</span>
          <span><Banknote size={14} /> {yen(monthTotal)}</span>
          <button type="button" className="cons-btn ghost" onClick={() => setRecycleOpen(true)} title={t("recycleTitle")}>
            <Trash2 size={14} /> {recycleItems.length}
          </button>
        </div>
      </div>

      <BoardSaveStatus statuses={Object.values(persistStatuses)} onRetry={retryFailedSaves} />
      <BetaTrialBanner boardId="logistics" count={trialUsed} />

      <OnboardStrip boardId="logistics" title={t("logOnboardTitle")} steps={[t("logAddTrip"), t("logByDriver"), t("logCreateInvoice")]} />

      <div className="cons-tabs">
        {([
          ["trips", t("logTrips"), Route],
          ["vehicles", t("logVehicles"), Truck],
          ["summary", t("logSummary"), Banknote],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* 運行記録 */}
      {tab === "trips" && (
        <div className="cons-logs">
          <div className="log-today">
            <div className="log-today-head"><Calendar size={14} /> {t("logToday")} <strong>{todayStr()}</strong></div>
            <div className="log-today-stats">
              <span><Route size={12} /> {todayTrips.length}件</span>
              <span><Wrench size={12} /> {todayKm}km</span>
              <span><Banknote size={12} /> {yen(todayFare)}</span>
            </div>
          </div>

          <div className="cons-section-head">
            <h3>{t("logTrips")}</h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={exportTripsCsv}><Download size={14} /> {t("logExportCsv")}</button>
              <button type="button" className="cons-btn ghost" onClick={() => csvInputRef.current?.click()}><Upload size={14} /> {t("logCsvImport")}</button>
              <input ref={csvInputRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={(e) => void importTripsCsv(e.target.files?.[0])} />
              <button type="button" className="btn-primary" onClick={openTrip}><Plus size={14} /> {t("logAddTrip")}</button>
            </div>
          </div>
          {trips.length === 0 ? (
            <div className="cons-empty small">
              <Route size={24} />
              <p>{t("logEmptyTrips")}</p>
              <button className="btn-primary" onClick={() => setTripModal(true)}><Plus size={14} /> {t("logAddTrip")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {[...trips].filter((tr) => !tr.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).map((tr) => (
                <div key={tr.id} className="cons-log-card">
                  <div className="cons-log-date">
                    <strong>{tr.date}</strong>
                    <span>{vehicleLabel(tr.vehicleId)}</span>
                  </div>
                  <div className="cons-log-body">
                    <p className="cons-log-work">
                      <span className="log-from">{tr.from || "—"}</span> <ArrowLeft size={12} className="log-arrow" /> <span className="log-to">{tr.to || "—"}</span>
                    </p>
                    <div className="cons-log-meta">
                      <span><UserRound size={12} /> {tr.driver || "—"}</span>
                      <span><Users size={12} /> {tr.client}</span>
                      {tr.distance > 0 && <span><Route size={12} /> {tr.distance}km</span>}
                      <span className="log-fare"><Banknote size={12} /> {yen(tr.fare)}</span>
                      {tr.fuel ? <span><Fuel size={12} /> {tr.fuel}円</span> : null}
                      {tr.fuelLiters ? <span><Wrench size={12} /> {(tr.distance / tr.fuelLiters).toFixed(1)}km/L</span> : null}
                      {tr.notes && <span className="cons-log-notes">{tr.notes}</span>}
                    </div>
                  </div>
                  <button type="button" className="cons-photo-delete" onClick={() => deleteTrip(tr.id)} title={t("logDelete")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 車両台帳 */}
      {tab === "vehicles" && (
        <div className="cons-photos">
          <div className="cons-section-head">
            <h3>{t("logVehicles")}</h3>
            <div className="cons-section-actions">
              <button type="button" className="btn-primary" onClick={() => setVehicleModal(true)}><Plus size={14} /> {t("logAddVehicle")}</button>
            </div>
          </div>
          {vehicles.length === 0 ? (
            <div className="cons-empty small">
              <Truck size={24} />
              <p>{t("logEmptyVehicles")}</p>
              <button className="btn-primary" onClick={() => setVehicleModal(true)}><Plus size={14} /> {t("logAddVehicle")}</button>
            </div>
          ) : (
            <div className="cons-project-grid">
              {[...vehicles].filter((v) => !v.deletedAt).sort((a, b) => b.createdAt - a.createdAt).map((v) => (
                <div key={v.id} className="cons-project-card" style={{ position: "relative" }}>
                  <div className="cons-project-card-head">
                    <strong>{v.plate}</strong>
                  </div>
                  <div className="cons-project-card-meta">
                    <span><Truck size={12} /> {v.type}</span>
                    {v.maxLoad && <span><Fuel size={12} /> {t("logMaxLoad")}: {v.maxLoad}</span>}
                  </div>
                  <div className="cons-project-card-tags">
                    <span><Route size={12} /> {tripCount(v.id)}件</span>
                    <span><Wrench size={12} /> {vehicleDistance(v.id)}km</span>
                  </div>
                  <button type="button" className="care-card-delete" onClick={() => deleteVehicle(v.id)} title={t("logDelete")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 運賃集計 */}
      {tab === "summary" && (
        <div className="care-checks">
          <div className="cons-section-head">
            <h3>{t("logSummary")} <small className="care-month">{summaryMonth}</small></h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={exportSummaryCsv}><Download size={14} /> {t("logExportCsv")}</button>
            </div>
          </div>
          <div className="care-client-select">
            <label>{t("logSummaryMonth")}</label>
            <input type="month" value={summaryMonth} onChange={(e) => setSummaryMonth(e.target.value)} />
          </div>

          <div className="care-check-summary">
            <span className="ok"><Route size={14} /> {monthDistance.toLocaleString("ja-JP")}km</span>
            <span className="ok"><Banknote size={14} /> {yen(monthTotal)}</span>
            <span className="pending"><Users size={14} /> {summaryRows.length} {t("logCountClients")}</span>
          </div>

          {driverRows.length > 0 && (
            <div className="log-driver-block">
              <h4>{t("logByDriver")}</h4>
              <div className="cons-project-grid">
                {driverRows.map((d) => (
                  <div key={d.driver} className="cons-project-card" style={{ position: "relative" }}>
                    <div className="cons-project-card-head">
                      <strong>{d.driver}</strong>
                    </div>
                    <div className="cons-project-card-meta">
                      <span><Route size={12} /> {d.count}件 / {d.distance.toLocaleString("ja-JP")}km</span>
                    </div>
                    <div className="cons-project-card-tags">
                      <span><Banknote size={12} /> {yen(d.fare)}</span>
                      {d.fuel > 0 && <span><Fuel size={12} /> {d.fuel}円</span>}
                      {d.kmPerL > 0 && <span><Wrench size={12} /> {d.kmPerL.toFixed(1)}km/L</span>}
                    </div>
                    <button type="button" className="log-fare-btn secondary" onClick={() => void exportDriverReportPdf(d.driver)}>
                      <FileText size={12} /> {t("logReportPdf")}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {vehicleRows.length > 0 && (
            <div className="log-driver-block">
              <h4>{t("logByVehicle")}</h4>
              <div className="cons-project-grid">
                {vehicleRows.map((v) => (
                  <div key={v.vehicle} className="cons-project-card" style={{ position: "relative" }}>
                    <div className="cons-project-card-head">
                      <strong>{v.vehicle}</strong>
                    </div>
                    <div className="cons-project-card-meta">
                      <span><Route size={12} /> {v.count}件 / {v.distance.toLocaleString("ja-JP")}km</span>
                    </div>
                    <div className="cons-project-card-tags">
                      <span><Banknote size={12} /> {yen(v.fare)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {summaryRows.length === 0 ? (
            <div className="cons-empty small">
              <Route size={24} />
              <p>{t("logEmptyMonth")}</p>
            </div>
          ) : (
            <div className="cons-project-grid">
              {summaryRows.map((r) => (
                <div key={r.client} className="cons-project-card" style={{ position: "relative" }}>
                  <div className="cons-project-card-head">
                    <strong>{r.client}</strong>
                  </div>
                  <div className="cons-project-card-meta">
                    <span><Route size={12} /> {r.count}件 / {r.distance.toLocaleString("ja-JP")}km</span>
                  </div>
                  <div className="cons-project-card-tags">
                    <span><Banknote size={12} /> {yen(r.fare)}</span>
                  </div>
                  <button
                    type="button"
                    className="log-fare-btn"
                    onClick={() => openFareInvoice(r)}
                  >
                    <FileText size={12} /> {t("logCreateInvoice")}
                  </button>
                  <button
                    type="button"
                    className="log-fare-btn secondary"
                    onClick={() => sendToLedger(r)}
                  >
                    <Send size={12} /> {t("logSendLedger")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* vehicle modal */}
      {vehicleModal && (
        <ModalShell ariaLabel={t("logAddVehicle")} onClose={() => setVehicleModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("logAddVehicle")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setVehicleModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <label>{t("logPlate")} <b>*</b>
                <input value={vPlate} onChange={(e) => setVPlate(e.target.value)} placeholder={t("logPlatePlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("logVehicleType")}
                  <select value={vType} onChange={(e) => setVType(e.target.value)}>
                    {VEHICLE_TYPES.map((vt) => <option key={vt} value={vt}>{vt}</option>)}
                  </select>
                </label>
                <label>{t("logMaxLoad")}
                  <input value={vLoad} onChange={(e) => setVLoad(e.target.value)} placeholder={t("logMaxLoadPlaceholder")} />
                </label>
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setVehicleModal(false)}>{t("logCancel")}</button>
              <button className="btn-primary" onClick={saveVehicle}><Save size={14} /> {t("logSave")}</button>
            </div>
        </ModalShell>
      )}

      {/* trip modal */}
      {tripModal && (
        <ModalShell ariaLabel={t("logAddTrip")} onClose={() => setTripModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("logAddTrip")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setTripModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <div className="cons-form-row">
                <label>{t("logDate")}
                  <input type="date" value={tpDate} onChange={(e) => setTpDate(e.target.value)} />
                </label>
                <label>{t("logVehicle")}
                  <select value={tpVehicle} onChange={(e) => setTpVehicle(e.target.value)}>
                    <option value="">{t("logNoVehicle")}</option>
                    {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
                  </select>
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("logDriver")}
                  <input value={tpDriver} onChange={(e) => setTpDriver(e.target.value)} placeholder={t("logDriverPlaceholder")} />
                </label>
                <label>{t("logClient")} <b>*</b>
                  <input value={tpClient} onChange={(e) => setTpClient(e.target.value)} list="log-clients" placeholder={t("logClientPlaceholder")} />
                  <datalist id="log-clients">
                    {[...new Set(trips.map((tr) => tr.client).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja")).map((c) => <option key={c} value={c} />)}
                  </datalist>
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("logFrom")}
                  <input value={tpFrom} onChange={(e) => setTpFrom(e.target.value)} placeholder={t("logFromPlaceholder")} />
                </label>
                <label>{t("logTo")}
                  <input value={tpTo} onChange={(e) => setTpTo(e.target.value)} placeholder={t("logToPlaceholder")} />
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("logDistance")}
                  <input type="number" min={0} value={tpDist} onChange={(e) => setTpDist(e.target.value)} placeholder="0" />
                </label>
                <label>{t("logFare")}
                  <input type="number" min={0} value={tpFare} onChange={(e) => setTpFare(e.target.value)} placeholder="0" />
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("logFuel")}
                  <input type="number" min={0} value={tpFuel} onChange={(e) => setTpFuel(e.target.value)} placeholder="0" />
                </label>
                <label>{t("logFuelLiters")}
                  <input type="number" min={0} value={tpFuelLiters} onChange={(e) => setTpFuelLiters(e.target.value)} placeholder="0" />
                </label>
              </div>
              <label>{t("logNotes")}
                <textarea value={tpNotes} onChange={(e) => setTpNotes(e.target.value)} rows={2} />
              </label>
              <div className="cons-capture-actions">
                <BoardOcrButton
                  label={t("logOcrCapture")}
                  onResult={(r) => {
                    const mapped = mapLogisticsOcr(r);
                    if (mapped.clientName) setTpClient(mapped.clientName);
                    if (mapped.date) setTpDate(mapped.date);
                    if (mapped.kind === "fare" && mapped.fare) setTpFare(String(mapped.fare));
                    if (mapped.kind === "fuel" && mapped.fuel) setTpFuel(String(mapped.fuel));
                    if (mapped.kind === "fuel" && mapped.fuelLiters) setTpFuelLiters(String(mapped.fuelLiters));
                    setTpNotes((current) => appendOcrNote(
                      appendOcrNote(current, mapped.notes),
                      buildOcrAuditNote(r, mapped.kind === "other" ? "用途確認" : "運行"),
                    ));
                  }}
                />
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setTripModal(false)}>{t("logCancel")}</button>
              <button className="btn-primary" onClick={saveTrip}><Save size={14} /> {t("logSave")}</button>
            </div>
        </ModalShell>
      )}

      {recycleOpen && (
        <RecycleBin items={recycleItems} onRestore={restoreItem} onPurge={purgeItem} onClose={() => setRecycleOpen(false)} />
      )}
    </div>
  );
}
