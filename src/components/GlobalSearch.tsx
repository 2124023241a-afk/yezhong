import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Factory, Search, ShoppingBag, Stethoscope, Truck, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { loadProjectsAsync } from "../lib/construction/storage";
import { loadClientsAsync, loadRecordsAsync } from "../lib/care/storage";
import { loadVehiclesAsync, loadTripsAsync } from "../lib/logistics/storage";
import { loadExpensesAsync } from "../lib/retail/storage";
import { loadInvoiceItemsAsync } from "../lib/invoice/localDbAsync";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";

interface Result {
  key: string;
  label: string;
  sub?: string;
  route: string;
  icon: LucideIcon;
  group: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

// 全ボード横断のグローバル検索（端末内データのみ）。
export default function GlobalSearch({ open, onClose }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setResults([]);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !q.trim()) {
      setResults([]);
      return;
    }
    const keyword = q.trim().toLowerCase();
    setBusy(true);
    const timer = window.setTimeout(() => {
      void Promise.all([
        loadProjectsAsync().catch(() => []),
        loadClientsAsync().catch(() => []),
        loadRecordsAsync().catch(() => []),
        loadVehiclesAsync().catch(() => []),
        loadTripsAsync().catch(() => []),
        loadExpensesAsync().catch(() => []),
        loadInvoiceItemsAsync().catch(() => []),
      ])
        .then(([projects, clients, records, vehicles, trips, expenses, invoiceItems]) => {
          const out: Result[] = [];
          const match = (...vals: (string | number | undefined)[]) =>
            vals.some((v) => typeof v === "string" && v.toLowerCase().includes(keyword));
          for (const p of projects) {
            if (match(p.name, p.site, p.client)) {
              out.push({ key: "c-" + p.id, label: p.name, sub: `建設 ${p.site || p.client || ""}`.trim(), route: "#/construction", icon: Factory, group: t("constructionBoard") });
            }
          }
          for (const c of clients) {
            if (match(c.name)) {
              out.push({ key: "a-" + c.id, label: c.name, sub: "介護", route: "#/care", icon: Stethoscope, group: t("careBoard") });
            }
          }
          for (const r of records) {
            if (match(r.content, r.role)) {
              out.push({ key: "ar-" + r.id, label: r.content, sub: `介護 ${r.date}`, route: "#/care", icon: Stethoscope, group: t("careBoard") });
            }
          }
          for (const v of vehicles) {
            if (match(v.plate, v.type)) {
              out.push({ key: "v-" + v.id, label: v.plate, sub: `物流 ${v.type}`, route: "#/logistics", icon: Truck, group: t("logisticsBoard") });
            }
          }
          for (const tr of trips) {
            if (match(tr.client, tr.driver, tr.from, tr.to)) {
              out.push({ key: "t-" + tr.id, label: `${tr.client} ${tr.from}→${tr.to}`.trim(), sub: `物流 ${tr.date}`, route: "#/logistics", icon: Truck, group: t("logisticsBoard") });
            }
          }
          for (const e of expenses) {
            if (match(e.vendor, e.note)) {
              out.push({ key: "e-" + e.id, label: `${e.vendor || "経費"} ${e.amount.toLocaleString("ja-JP")}円`, sub: `小売 ${e.date}`, route: "#/retail", icon: ShoppingBag, group: t("retailBoard") });
            }
          }
          for (const it of invoiceItems) {
            const name = it.fileName || "";
            const issuer = it.fields?.issuer || "";
            if (match(name, issuer, it.fields?.notes, it.fields?.amount)) {
              out.push({ key: "i-" + it.id, label: issuer || name, sub: `会計 ${it.fields?.issueDate || ""}`.trim(), route: "#/invoice", icon: Building2, group: t("accountingBoard") });
            }
          }
          setResults(out.slice(0, 40));
        })
        .finally(() => setBusy(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [q, open, t]);

  const grouped = useMemo(() => {
    const map = new Map<string, Result[]>();
    for (const r of results) {
      const arr = map.get(r.group) ?? [];
      arr.push(r);
      map.set(r.group, arr);
    }
    return [...map.entries()];
  }, [results]);

  if (!open) return null;

  const go = (route: string) => {
    onClose();
    window.location.hash = route;
  };

  return (
    <div className="cons-modal-backdrop gs-backdrop" onClick={onClose}>
      <div className="gs-panel" {...dialog} aria-label={t("globalSearchPlaceholder")} onClick={(e) => e.stopPropagation()}>
        <div className="gs-head">
          <Search size={14} className="gs-head-icon" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("globalSearchPlaceholder")}
            onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
          />
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="gs-body">
          {!q.trim() ? (
            <p className="gs-empty">{t("globalSearchHint")}</p>
          ) : busy ? (
            <p className="gs-empty">検索中...</p>
          ) : results.length === 0 ? (
            <p className="gs-empty">{t("globalSearchNoResult")}</p>
          ) : (
            grouped.map(([group, items]) => (
              <div key={group} className="gs-group">
                <h4>{group}</h4>
                {items.map((r) => (
                  <button key={r.key} type="button" className="gs-item" onClick={() => go(r.route)}>
                    <span className="gs-item-icon"><r.icon size={14} /></span>
                    <span className="gs-item-body">
                      <strong>{r.label}</strong>
                      {r.sub && <small>{r.sub}</small>}
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
