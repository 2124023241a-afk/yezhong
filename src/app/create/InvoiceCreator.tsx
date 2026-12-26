import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookmarkPlus,
  Building2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  Eye,
  FileText,
  Hash,
  Mail,
  MoreHorizontal,
  PencilLine,
  Plus,
  Settings2,
  Trash2,
  Upload,
} from "lucide-react";
import { saveAs } from "file-saver";
import { useBilling } from "../../components/BillingContext";
import { useToast } from "../../components/useToast";
import { htmlToPdf, htmlToPdfBlob } from "../../utils/converters";
import { trackEvent } from "../../lib/analytics";
import { loadInvoiceClientsAsync } from "../../lib/invoice/localDbAsync";
import type { InvoiceClient } from "../../lib/invoice/types";
import {
  applyCompanyProfile,
  applyClientEntry,
  companyProfileFromDraft,
  convertDraft,
  DOC_TYPE_LABELS,
  draftTaxBreakdown,
  draftCsv,
  draftTotals,
  draftsConsolidatedCsv,
  dueDateForPaymentTerm,
  duplicateDraft,
  emailTemplate,
  emptyDraft,
  formatYen,
  INDUSTRY_TEMPLATES,
  invoiceChecklist,
  loadClientEntries,
  loadCompanyProfile,
  loadStoredDrafts,
  newDraftId,
  nextInvoiceNumber,
  formatInvoiceNumber,
  inferMaxSequence,
  loadNumberingConfig,
  serializeNumberingConfig,
  loadNumberingCounters,
  serializeNumberingCounters,
  PAYMENT_TERM_LABELS,
  PAYMENT_TERM_OPTIONS,
  parseDraft,
  parseDraftCsv,
  removeClientEntry,
  removeStoredDraft,
  rowAmounts,
  draftWithholding,
  serializeClientEntries,
  serializeCompanyProfile,
  upsertClientEntry,
  type InvoiceCompanyProfile,
  type InvoiceClientEntry,
  type InvoiceNumberingConfig,
  type InvoiceNumberingCounter,
  type CreatorDocType,
  type InvoiceDraft,
  type InvoiceDraftRow,
  type TaxRounding,
  type StoredDraft,
} from "../../lib/invoice/creator";

const NUMBERING_CONFIG_KEY = "ft-invoice-numbering-config";
const NUMBERING_COUNTERS_KEY = "ft-invoice-numbering-counters";

const COMPLIANCE_LABELS: Record<string, string> = {
  issuer: "発行元（自社名）",
  registrationNumber: "登録番号（T+13桁）",
  clientName: "請求先",
  issueDate: "発行日",
  rows: "明細（品名・単価）",
  taxRate: "税率",
  total: "合計金額",
};

const DRAFT_LIST_KEY = "ft-invoice-drafts-v1";
const LEGACY_DRAFT_KEY = "ft-invoice-draft-v1";
const COMPANY_PROFILE_KEY = "ft-invoice-company-v1";
const CLIENT_MASTER_KEY = "ft-invoice-clients-v1";

type CreateMobileSection = "basic" | "items" | "payment";

function esc(value: string | number): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeFilename(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, "-").replace(/^\.+|\.+$/g, "").slice(0, 80) || "draft";
}

function previewClientLabel(docType: CreatorDocType): string {
  if (docType === "invoice") return "請求先";
  if (docType === "quotation") return "見積先";
  if (docType === "delivery") return "納品先";
  return "宛名";
}

function clientFieldLabel(docType: CreatorDocType): string {
  if (docType === "invoice") return "請求先（得意先名）";
  if (docType === "quotation") return "見積先（得意先名）";
  if (docType === "delivery") return "納品先（得意先名）";
  return "宛名";
}

function numberFieldLabel(docType: CreatorDocType): string {
  if (docType === "invoice") return "番号";
  if (docType === "quotation") return "見積番号";
  if (docType === "delivery") return "納品番号";
  return "領収書番号";
}

function scrollToCreateSection(sectionId: string) {
  document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function buildHtml(draft: InvoiceDraft): string {
  const totals = draftTotals(draft);
  const taxRows = draftTaxBreakdown(draft)
    .map(
      (bucket) =>
        `<tr><td style="padding:4px 8px">${bucket.rate > 0 ? `消費税（${bucket.rate}%）` : "非課税"}</td><td style="text-align:right;padding:4px 8px">${formatYen(bucket.tax)}</td></tr>`
    )
    .join("");
  const typeLabel = DOC_TYPE_LABELS[draft.docType];
  const showRegistration = draft.docType === "invoice" || draft.docType === "receipt";
  const rows = draft.rows
    .map((row) => {
      const amounts = rowAmounts(row);
      const reducedMark = row.taxRate === 8 ? " ※" : "";
      return `<tr>
        <td style="text-align:left;padding:8px;border-bottom:1px solid #e5e7eb">${esc(row.itemName || "-")}${reducedMark}</td>
        <td style="text-align:right;padding:8px;border-bottom:1px solid #e5e7eb">${row.quantity || ""}</td>
        <td style="text-align:right;padding:8px;border-bottom:1px solid #e5e7eb">${row.unitPrice ? row.unitPrice.toLocaleString() : ""}</td>
        <td style="text-align:right;padding:8px;border-bottom:1px solid #e5e7eb">${amounts.subtotal ? amounts.subtotal.toLocaleString() : ""}</td>
      </tr>`;
    })
    .join("");
  const dueRow =
    draft.docType === "invoice" && draft.dueDate
      ? `<tr><th style="text-align:left;padding:4px 8px">支払期限</th><td style="padding:4px 8px">${esc(draft.dueDate)}</td></tr>`
      : "";
  return `<div style="max-width:720px;margin:0 auto;background:#fff;color:#111827;font-family:'Hiragino Sans','Noto Sans JP','Yu Gothic UI',sans-serif">
    <div class="invoice-doc-header" style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #155f45;padding-bottom:16px">
      <div class="invoice-doc-heading">
        <h1 style="margin:0;font-size:26px;font-weight:700">${typeLabel}</h1>
        <p class="invoice-doc-number" style="margin:4px 0 0;color:#4b5563;font-size:13px">No. ${esc(draft.invoiceNumber || "-")}</p>
      </div>
      <div class="invoice-doc-meta" style="text-align:right;font-size:13px">
        <div style="font-weight:700">${esc(draft.issuer || "発行元未設定")}</div>
        ${showRegistration && draft.registrationNumber ? `<div style="margin-top:2px">登録番号: ${esc(draft.registrationNumber)}</div>` : ""}
      </div>
    </div>
    <div class="invoice-doc-info" style="display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:18px 0;font-size:13px">
      <div><strong>${previewClientLabel(draft.docType)}</strong><div style="margin-top:2px">${esc(draft.clientName || "-")}</div>${draft.clientAddress ? `<div style="margin-top:2px;color:#4b5563">${esc(draft.clientAddress)}</div>` : ""}</div>
          <div style="text-align:right">
            <div class="invoice-doc-date">発行日: ${esc(draft.issueDate || "-")}</div>
            ${draft.periodStart || draft.periodEnd ? `<div>対象期間: ${esc(draft.periodStart || "")}${draft.periodStart && draft.periodEnd ? " 〜 " : ""}${esc(draft.periodEnd || "")}</div>` : ""}
            ${dueRow}
      </div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="background:#eef2ef;color:#173c2e">
        <th style="text-align:left;padding:8px">品名</th><th style="padding:8px">数量</th><th style="padding:8px">単価</th><th style="padding:8px">金額</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="display:flex;justify-content:flex-end;margin-top:14px;font-size:13px">
      <table style="width:300px;border-collapse:collapse">
        <tr><td style="padding:4px 8px">小計</td><td style="text-align:right;padding:4px 8px">${formatYen(totals.subtotal)}</td></tr>
        ${taxRows}
        <tr style="font-weight:700;border-top:1px solid #111827"><td style="padding:6px 8px">合計</td><td style="text-align:right;padding:6px 8px">${formatYen(totals.total)}</td></tr>
        ${draft.withholding ? `<tr><td style="padding:4px 8px">源泉徴収税額</td><td style="text-align:right;padding:4px 8px">-${formatYen(draftWithholding(draft).tax)}</td></tr><tr style="font-weight:700;border-top:1px solid #111827"><td style="padding:6px 8px">差引支払額</td><td style="text-align:right;padding:6px 8px">${formatYen(draftWithholding(draft).net)}</td></tr>` : ""}
      </table>
    </div>
    ${draft.rows.some((row) => row.taxRate === 8) ? `<p style="font-size:11px;color:#6b7280;margin-top:6px">※は軽減税率（8%）の対象商品です。</p>` : ""}
    ${draft.docType === "receipt" && totals.total >= 50000 ? `<p style="font-size:11px;color:#6b7280;margin-top:6px">※本領収書を紙で交付する場合、印紙税（200円〜）が必要です。電子交付（PDF等）の場合は不要です。</p>` : ""}
    ${draft.notes ? `<p style="font-size:12px;color:#374151;margin-top:16px">備考: ${esc(draft.notes)}</p>` : ""}
    ${draft.paymentTerm && draft.paymentTerm !== "custom" && PAYMENT_TERM_LABELS[draft.paymentTerm as keyof typeof PAYMENT_TERM_LABELS] ? `<p style="font-size:12px;color:#374151">支払条件: ${esc(PAYMENT_TERM_LABELS[draft.paymentTerm as keyof typeof PAYMENT_TERM_LABELS])}</p>` : ""}
    ${draft.paymentMethod ? `<p style="font-size:12px;color:#374151">支払方法: ${esc(draft.paymentMethod)}</p>` : ""}
    ${draft.bankInfo ? `<p style="font-size:12px;color:#374151">振込先: ${esc(draft.bankInfo)}</p>` : ""}
    <p style="font-size:12px;color:#6b7280;margin-top:24px">業種AIで端末内作成・PDF出力。この作成処理はブラウザ内で行われ、当社サーバーへ自動送信されません。</p>
  </div>`;
}

function sendCoverHtml(draft: InvoiceDraft): string {
  const totals = draftTotals(draft);
  const typeLabel = DOC_TYPE_LABELS[draft.docType];
  return `<div style="max-width:720px;margin:0 auto;background:#fff;color:#111827;font-family:'Hiragino Sans','Noto Sans JP','Yu Gothic UI',sans-serif;padding:24px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #155f45;padding-bottom:12px">
      <h1 style="margin:0;font-size:22px;font-weight:700">送付状</h1>
      <div style="text-align:right;font-size:12px">${esc(draft.issueDate || "")}</div>
    </div>
    <div style="margin:18px 0;font-size:13px">
      <div>${esc(draft.clientName || "御中")}</div>
      ${draft.clientAddress ? `<div style="color:#4b5563;margin-top:2px">${esc(draft.clientAddress)}</div>` : ""}
    </div>
    <p style="font-size:13px;line-height:1.8;color:#374151">${esc(draft.issuer || "自社")}です。<br />下記の書類を同封いたします。ご査収のほどよろしくお願いいたします。</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0">
      <tr><th style="text-align:left;padding:6px 8px;background:#eef2ef">書類</th><td style="padding:6px 8px">${typeLabel}</td></tr>
      <tr><th style="text-align:left;padding:6px 8px;background:#eef2ef">番号</th><td style="padding:6px 8px">${esc(draft.invoiceNumber || "-")}</td></tr>
      <tr><th style="text-align:left;padding:6px 8px;background:#eef2ef">発行日</th><td style="padding:6px 8px">${esc(draft.issueDate || "-")}</td></tr>
      ${draft.dueDate ? `<tr><th style="text-align:left;padding:6px 8px;background:#eef2ef">支払期限</th><td style="padding:6px 8px">${esc(draft.dueDate)}</td></tr>` : ""}
      <tr><th style="text-align:left;padding:6px 8px;background:#eef2ef">金額</th><td style="padding:6px 8px">${formatYen(totals.total)}</td></tr>
    </table>
    ${draft.notes ? `<p style="font-size:12px;color:#374151">備考: ${esc(draft.notes)}</p>` : ""}
    <p style="font-size:12px;color:#6b7280;margin-top:32px">業種AIで端末内作成・PDF出力。この作成処理はブラウザ内で行われ、当社サーバーへ自動送信されません。</p>
  </div>`;
}

function field(
  label: string,
  value: string,
  onChange: (value: string) => void,
  placeholder = ""
) {
  return (
    <label className="create-field">
      <span>{label}</span>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

interface BoardRequestPrefill {
  client?: string;
  name?: string;
  notes?: string;
  docType?: CreatorDocType;
  rows?: { itemName?: string; quantity?: string | number; unitPrice?: string | number }[];
}

export default function InvoiceCreator() {
  const { toast } = useToast();
  const { isPro, isTrial, invoicePlan, invoiceTokenBalance, openUpgrade } = useBilling();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initialCompanyProfile = loadCompanyProfile(localStorage.getItem(COMPANY_PROFILE_KEY));
  const [drafts, setDrafts] = useState<StoredDraft[]>(() => {
    const stored = loadStoredDrafts(localStorage.getItem(DRAFT_LIST_KEY));
    if (stored.length) return stored;
    const legacy = parseDraft(localStorage.getItem(LEGACY_DRAFT_KEY));
    if (legacy) {
      return [{ id: newDraftId(), name: "新規請求書", updatedAt: new Date().toISOString(), draft: legacy }];
    }
    const fresh = applyCompanyProfile(emptyDraft(), initialCompanyProfile);
    fresh.invoiceNumber = nextInvoiceNumber([]);
    return [{ id: newDraftId(), name: "新規請求書", updatedAt: new Date().toISOString(), draft: fresh }];
  });
  const [companyProfile, setCompanyProfile] = useState<InvoiceCompanyProfile | null>(initialCompanyProfile);
  const [clientEntries, setClientEntries] = useState<InvoiceClientEntry[]>(() =>
    loadClientEntries(localStorage.getItem(CLIENT_MASTER_KEY))
  );
  const [selectedClientId, setSelectedClientId] = useState("");
  const [workspaceClients, setWorkspaceClients] = useState<InvoiceClient[]>([]);
  const [activeId, setActiveId] = useState<string>(() => drafts[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [mobileSection, setMobileSection] = useState<CreateMobileSection>("basic");
  const [industryId, setIndustryId] = useState<string>(() => {
    try {
      return localStorage.getItem("ft-industry") || "";
    } catch {
      return "";
    }
  });
  const [numberingConfig, setNumberingConfig] = useState<InvoiceNumberingConfig>(() =>
    loadNumberingConfig(localStorage.getItem(NUMBERING_CONFIG_KEY))
  );
  const [numberingCounters, setNumberingCounters] = useState<Record<string, InvoiceNumberingCounter>>(() =>
    loadNumberingCounters(localStorage.getItem(NUMBERING_COUNTERS_KEY))
  );
  const [recurring, setRecurring] = useState<"none" | "monthly" | "quarterly">("none");
  const active = drafts.find((entry) => entry.id === activeId) || drafts[0];
  const draft = active?.draft ?? emptyDraft();

  const selectMobileSection = (section: CreateMobileSection) => {
    setMobileSection(section);
    requestAnimationFrame(() => scrollToCreateSection("create-section-nav"));
  };

  // 定期発行: 期限が来た定期草稿を新しい草稿として複製する。
  useEffect(() => {
    let duplicated = false;
    setDrafts((prev) => {
      const now = Date.now();
      const due = prev
        .filter((e) => e.recurring && (e.recurring.interval === "monthly" || e.recurring.interval === "quarterly"))
        .filter((e) => {
          const intervalMs = e.recurring?.interval === "monthly" ? 30 : 90;
          const last = new Date(e.recurring?.lastSent || e.updatedAt).getTime();
          return now - last >= intervalMs * 24 * 60 * 60 * 1000;
        });
      if (!due.length) return prev;
      duplicated = true;
      const sentAt = new Date().toISOString();
      const copies = due.map((e) => ({
        id: newDraftId(),
        name: `${e.name}（${new Date().toISOString().slice(0, 10)}）`,
        updatedAt: sentAt,
        draft: {
          ...e.draft,
          issueDate: new Date().toISOString().slice(0, 10),
          dueDate: e.draft.paymentTerm === "custom" ? e.draft.dueDate : dueDateForPaymentTerm(new Date().toISOString().slice(0, 10), e.draft.paymentTerm),
          invoiceNumber: "",
        },
        recurring: { ...e.recurring!, lastSent: sentAt },
      }));
      const dueIds = new Set(due.map((d) => d.id));
      const updatedPrev = prev.map((en) =>
        dueIds.has(en.id) && en.recurring ? { ...en, recurring: { ...en.recurring, lastSent: sentAt } } : en
      );
      return [...copies, ...updatedPrev];
    });
    if (duplicated) {
      toast("success", "定期発行の請求書を複製しました");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!industryId) return;
    // Industry-pack ids map to invoice template presets; "hotel" uses the
    // "hospitality" preset.
    const templateId = industryId === "hotel" ? "hospitality" : industryId;
    const template = INDUSTRY_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    setDrafts((prev) =>
      prev.map((entry) => {
        const existing = entry.draft;
        const isEmpty = !existing.clientName && !existing.issuer && existing.rows.every((r) => !r.itemName && !r.unitPrice);
        if (!isEmpty) return entry;
        return {
          ...entry,
          draft: {
            ...existing,
            paymentMethod: template.paymentMethod,
            paymentTerm: template.paymentTerm,
            dueDate: template.paymentTerm === "custom" ? existing.dueDate : dueDateForPaymentTerm(existing.issueDate, template.paymentTerm),
            notes: template.notes,
            rows: template.defaultRows.map((row) => ({ ...row })),
          },
        };
      })
    );
  }, [industryId]);

  const isDraftEmpty = (draft: InvoiceDraft): boolean =>
    !draft.clientName && !draft.issuer && draft.rows.every((r) => !r.itemName && !r.unitPrice);

  // ボードからの要求書プリフィル。既存の空でない草稿は上書きせず、新しい草稿を作る。
  const applyBoardPrefill = useCallback(
    (payload: BoardRequestPrefill): { needsSelect: string | null } => {
      const first = drafts[0];
      const existing = first?.draft;
      if (!existing || !isDraftEmpty(existing)) {
        const id = newDraftId();
        const base = applyCompanyProfile(emptyDraft(), initialCompanyProfile);
        const notes = [payload.notes, payload.name].filter(Boolean).join("\n");
        const prefillRows = payload.rows;
        const hasRows = !!prefillRows && prefillRows.length > 0;
        const entry: StoredDraft = {
          id,
          name: (payload.name ? payload.name : "新規請求書") + " 請求書",
          updatedAt: new Date().toISOString(),
draft: {
          ...base,
          docType: payload.docType || base.docType,
          clientName: payload.client || base.clientName,
          notes: notes || base.notes,
          rows: hasRows
            ? prefillRows.map((r) => ({
                ...base.rows[0],
                itemName: r.itemName || "",
                quantity: Number(r.quantity) || 1,
                unitPrice: Number(r.unitPrice) || 0,
              }))
            : base.rows,
        },
        };
        setDrafts((prev) => [entry, ...prev]);
        return { needsSelect: id };
      }
      const notes = [payload.notes, payload.name].filter(Boolean).join("\n");
      const prefillRows = payload.rows;
      const hasRows = !!prefillRows && prefillRows.length > 0;
      setDrafts((prev) =>
        prev.map((entry, idx) => {
          if (idx !== 0) return entry;
          return {
            ...entry,
            name: (payload.name ? payload.name : entry.name) + " 請求書",
draft: {
            ...existing,
            docType: payload.docType || existing.docType,
            clientName: payload.client || existing.clientName,
            notes: notes || existing.notes,
            rows: hasRows
              ? prefillRows.map((r) => ({
                  ...existing.rows[0],
                  itemName: r.itemName || "",
                  quantity: Number(r.quantity) || 1,
                  unitPrice: Number(r.unitPrice) || 0,
                }))
              : existing.rows,
          },
          };
        })
      );
      return { needsSelect: null };
    },
    [drafts, initialCompanyProfile]
  );

  useEffect(() => {
    setRecurring(active?.recurring?.interval || "none");
  }, [active?.id, active?.recurring?.interval]);

  useEffect(() => {
    // ボード（物流・介護等）から来た要求書プリフィル（取引先・備考・行）。
    let payload: BoardRequestPrefill | null = null;
    try {
      const raw = sessionStorage.getItem("ft-board-request");
      if (raw) payload = JSON.parse(raw) as BoardRequestPrefill;
    } catch {}
    if (!payload) return;
    try {
      sessionStorage.removeItem("ft-board-request");
    } catch {}
    const { needsSelect } = applyBoardPrefill(payload);
    if (needsSelect) setActiveId(needsSelect);
  }, [applyBoardPrefill]);

  useEffect(() => {
    // 建設業ボードから来た工事情報を初期草稿へ反映（取引先・備考）。
    let payload: { client?: string; name?: string; site?: string } | null = null;
    try {
      const raw = sessionStorage.getItem("ft-cons-request");
      if (raw) payload = JSON.parse(raw) as { client?: string; name?: string; site?: string };
    } catch {}
    if (!payload) return;
    try {
      sessionStorage.removeItem("ft-cons-request");
    } catch {}
    const mapped: BoardRequestPrefill = {
      client: payload.client,
      name: payload.name,
      notes: ["【工事】" + (payload.name || ""), payload.site ? "現場：" + payload.site : ""]
        .filter(Boolean)
        .join("\n"),
    };
    const { needsSelect } = applyBoardPrefill(mapped);
    if (needsSelect) setActiveId(needsSelect);
  }, [applyBoardPrefill]);

  useEffect(() => {
    let cancelled = false;
    loadInvoiceClientsAsync()
      .then((clients) => {
        if (!cancelled) setWorkspaceClients(clients.filter((c) => c && c.name && c.name.trim()));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const totals = useMemo(() => draftTotals(draft), [draft]);
  const unsentCount = drafts.filter((entry) => !entry.draft.sentAt).length;
  const unpaidCount = drafts.filter((entry) => entry.draft.docType === "invoice" && !entry.draft.paidAt).length;
  const canExport =
    isPro ||
    isTrial ||
    invoicePlan === "invoice_pro" ||
    (invoicePlan === "invoice_tokens" && invoiceTokenBalance > 0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      localStorage.setItem(DRAFT_LIST_KEY, JSON.stringify(drafts));
      localStorage.removeItem(LEGACY_DRAFT_KEY);
      setSaved(true);
    }, 350);
    setSaved(false);
    return () => window.clearTimeout(timer);
  }, [drafts]);

  // 画面遷移やタブを閉じる直前でも最後の編�集を確実に保存する。
  useEffect(() => {
    const draftsRef = { current: drafts };
    draftsRef.current = drafts;
    const flush = () => {
      try {
        localStorage.setItem(DRAFT_LIST_KEY, JSON.stringify(draftsRef.current));
        localStorage.removeItem(LEGACY_DRAFT_KEY);
      } catch {}
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [drafts]);

  useEffect(() => {
    localStorage.setItem(CLIENT_MASTER_KEY, serializeClientEntries(clientEntries));
  }, [clientEntries]);

  const patch = (part: Partial<InvoiceDraft>) => {
    if (!active) return;
    setDrafts((prev) =>
      prev.map((entry) => (entry.id === active.id ? { ...entry, draft: { ...entry.draft, ...part } } : entry))
    );
  };

  const applyIndustryTemplate = (industryId: string) => {
    if (!active) return;
    const template = INDUSTRY_TEMPLATES.find((t) => t.id === industryId);
    if (!template) return;
    patch({
      paymentMethod: template.paymentMethod,
      paymentTerm: template.paymentTerm,
      dueDate: template.paymentTerm === "custom" ? active.draft.dueDate : dueDateForPaymentTerm(active.draft.issueDate, template.paymentTerm),
      notes: template.notes,
      rows: template.defaultRows.map((row) => ({ ...row })),
    });
  };

  const patchRow = (index: number, part: Partial<InvoiceDraftRow>) => {
    if (!active) return;
    setDrafts((prev) =>
      prev.map((entry) =>
        entry.id === active.id
          ? { ...entry, draft: { ...entry.draft, rows: entry.draft.rows.map((row, i) => (i === index ? { ...row, ...part } : row)) } }
          : entry
      )
    );
  };

  const addRow = () => {
    if (!active) return;
    setDrafts((prev) =>
      prev.map((entry) =>
        entry.id === active.id
          ? { ...entry, draft: { ...entry.draft, rows: [...entry.draft.rows, { itemName: "", quantity: 1, unitPrice: 0, taxRate: 10 }] } }
          : entry
      )
    );
  };

  const removeRow = (index: number) => {
    if (!active) return;
    setDrafts((prev) =>
      prev.map((entry) =>
        entry.id === active.id
          ? { ...entry, draft: { ...entry.draft, rows: entry.draft.rows.length > 1 ? entry.draft.rows.filter((_, i) => i !== index) : entry.draft.rows } }
          : entry
      )
    );
  };

  const moveRow = (index: number, direction: -1 | 1) => {
    if (!active) return;
    const target = index + direction;
    if (target < 0 || target >= draft.rows.length) return;
    setDrafts((prev) =>
      prev.map((entry) => {
        if (entry.id !== active.id) return entry;
        const rows = [...entry.draft.rows];
        const [row] = rows.splice(index, 1);
        rows.splice(target, 0, row);
        return { ...entry, draft: { ...entry.draft, rows } };
      })
    );
  };

  const duplicateRow = (index: number) => {
    if (!active) return;
    setDrafts((prev) =>
      prev.map((entry) => {
        if (entry.id !== active.id) return entry;
        const rows = [...entry.draft.rows];
        rows.splice(index + 1, 0, { ...rows[index] });
        return { ...entry, draft: { ...entry.draft, rows } };
      })
    );
  };

  const createNew = () => {
    const id = newDraftId();
    setSelectedClientId("");
    const number = makeNextNumber("");
    setDrafts((prev) => {
      const fresh = applyCompanyProfile(emptyDraft(), companyProfile);
      fresh.invoiceNumber = number || nextInvoiceNumber(prev);
      return [...prev, { id, name: "新規請求書", updatedAt: new Date().toISOString(), draft: fresh }];
    });
    setActiveId(id);
  };

  const saveCompanyProfile = () => {
    const profile = companyProfileFromDraft(draft);
    localStorage.setItem(COMPANY_PROFILE_KEY, serializeCompanyProfile(profile));
    setCompanyProfile(profile);
    toast("success", "自社情報を保存しました");
  };

  const applyNextNumber = () => {
    const number = makeNextNumber(draft.clientName);
    if (!number) return;
    patch({ invoiceNumber: number });
    toast("success", "請求番号を採番しました");
  };

  const makeNextNumber = (clientName: string): string | null => {
    const now = new Date();
    const year = now.getFullYear();
    const clientKey = (clientName || "").trim() || "（未設定）";
    const counter = numberingCounters[clientKey] || { lastYear: year, lastNumber: 0 };
    const base = counter.lastYear === year ? counter.lastNumber + 1 : 1;
    const inferred = inferMaxSequence(drafts, year);
    const sequence = Math.max(base, inferred + 1);
    const nextCounters = { ...numberingCounters, [clientKey]: { lastYear: year, lastNumber: sequence } };
    setNumberingCounters(nextCounters);
    try {
      localStorage.setItem(NUMBERING_COUNTERS_KEY, serializeNumberingCounters(nextCounters));
    } catch {}
    return formatInvoiceNumber(numberingConfig, { lastYear: year, lastNumber: sequence }, now);
  };

  const saveNumberingConfig = (next: InvoiceNumberingConfig) => {
    setNumberingConfig(next);
    try {
      localStorage.setItem(NUMBERING_CONFIG_KEY, serializeNumberingConfig(next));
    } catch {}
  };

  const applyClient = (id: string) => {
    const entry = clientEntries.find((item) => item.id === id);
    if (!entry) return;
    setSelectedClientId(id);
    patch(applyClientEntry(draft, entry));
    toast("success", "取引先を適用しました");
  };

  const applyWorkspaceClient = (id: string) => {
    const client = workspaceClients.find((item) => item.id === id);
    if (!client) return;
    setSelectedClientId(id);
    patch({
      clientName: client.name,
      clientAddress: "",
    });
    toast("success", "業種AIの顧客を適用しました");
  };

  const saveClientEntry = () => {
    const name = draft.clientName.trim();
    if (!name) {
      toast("error", "取引先名を入力してください");
      return;
    }
    const existing = clientEntries.find((item) => item.name === name);
    setClientEntries((prev) =>
      upsertClientEntry(prev, {
        id: existing?.id || newDraftId(),
        name,
        address: draft.clientAddress.trim(),
        updatedAt: new Date().toISOString(),
      })
    );
    toast("success", "取引先を登録しました");
  };

  const deleteClientEntry = (id: string) => {
    const entry = clientEntries.find((item) => item.id === id);
    if (!entry) return;
    if (!window.confirm(`取引先「${entry.name}」を削除しますか？`)) return;
    setClientEntries((prev) => removeClientEntry(prev, id));
  };

  const duplicateActive = () => {
    if (!active) return;
    const id = newDraftId();
    setDrafts((prev) => [
      ...prev,
      { id, name: active.name + "（コピー）", updatedAt: new Date().toISOString(), draft: duplicateDraft(active.draft) },
    ]);
    setActiveId(id);
  };

  const toggleSent = () => patch({ sentAt: draft.sentAt ? undefined : new Date().toISOString() });
  const togglePaid = () => patch({ paidAt: draft.paidAt ? undefined : new Date().toISOString() });

  const convertActive = (docType: CreatorDocType) => {
    if (!active) return;
    const id = newDraftId();
    const converted = convertDraft(active.draft, docType);
    const name = `${DOC_TYPE_LABELS[docType]}（${active.name}）`;
    setDrafts((prev) => [
      ...prev,
      { id, name, updatedAt: new Date().toISOString(), draft: converted },
    ]);
    setActiveId(id);
    toast("success", `${name}を作成しました`);
    trackEvent("invoice_draft_convert", { from: active.draft.docType, to: docType });
  };

  const deleteActive = () => {
    if (!active) return;
    if (!window.confirm(`「${active.name}」を削除しますか？`)) return;
    if (drafts.length <= 1) {
      setDrafts([{ id: newDraftId(), name: "新規請求書", updatedAt: new Date().toISOString(), draft: emptyDraft() }]);
      setActiveId(drafts[0]?.id || "");
      return;
    }
    const next = removeStoredDraft(drafts, active.id);
    setDrafts(next);
    setActiveId(next[0].id);
  };

  const renameActive = () => {
    if (!active) return;
    const name = window.prompt("名前を入力してください", active.name);
    if (!name || !name.trim()) return;
    setDrafts((prev) => prev.map((entry) => (entry.id === active.id ? { ...entry, name: name.trim() } : entry)));
  };

  const downloadPdf = async () => {
    if (!canExport) {
      openUpgrade();
      return;
    }
    setBusy(true);
    try {
      const label = DOC_TYPE_LABELS[draft.docType];
      const filename = `${label}_${safeFilename(draft.invoiceNumber || draft.issueDate || active?.name || "draft")}.pdf`;
      await htmlToPdf(buildHtml(draft), filename);
      toast("success", "PDFを作成しました");
      trackEvent("invoice_pdf_created", { docType: draft.docType });
    } catch (e: any) {
      toast("error", e.message || "PDFの作成に失敗しました");
    }
    setBusy(false);
  };

  const downloadCoverPdf = async () => {
    if (!canExport) {
      openUpgrade();
      return;
    }
    setBusy(true);
    try {
      const filename = `送付状_${safeFilename(draft.invoiceNumber || draft.issueDate || active?.name || "draft")}.pdf`;
      await htmlToPdf(sendCoverHtml(draft), filename);
      toast("success", "送付状PDFを作成しました");
      trackEvent("invoice_cover_pdf", { docType: draft.docType });
    } catch (e: any) {
      toast("error", e.message || "送付状PDFの作成に失敗しました");
    }
    setBusy(false);
  };

  const downloadAllPdf = async () => {
    if (!canExport) {
      openUpgrade();
      return;
    }
    setBusy(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const folder = zip.folder("invoices");
      for (const entry of drafts) {
        const label = DOC_TYPE_LABELS[entry.draft.docType];
        const filename = `${label}_${safeFilename(entry.draft.invoiceNumber || entry.draft.issueDate || entry.name || "draft")}.pdf`;
        const blob = await htmlToPdfBlob(buildHtml(entry.draft));
        folder?.file(filename, blob);
      }
      const output = await zip.generateAsync({ type: "blob" });
      const stamp = new Date().toISOString().slice(0, 10);
      saveAs(output, `invoices-${stamp}.zip`);
      toast("success", `全件PDF（${drafts.length}件）をZIPで作成しました`);
      trackEvent("invoice_pdf_all", { count: drafts.length });
    } catch (e: any) {
      toast("error", e.message || "PDFの作成に失敗しました");
    }
    setBusy(false);
  };

  const copyEmailText = async () => {
    const { subject, body } = emailTemplate(draft);
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      toast("success", "メール文面をコピーしました");
      trackEvent("invoice_email_copy", { docType: draft.docType });
    } catch {
      toast("error", "クリップボードにコピーできませんでした");
    }
  };

  const downloadCsv = () => {
    if (!canExport) {
      openUpgrade();
      return;
    }
    saveAs(new Blob(["\uFEFF" + draftCsv(draft)], { type: "text/csv;charset=utf-8" }), `${safeFilename(active?.name || "draft")}.csv`);
    toast("success", "CSVを書き出しました");
    trackEvent("invoice_draft_csv", { docType: draft.docType });
  };

  const downloadAllCsv = () => {
    if (!canExport) {
      openUpgrade();
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    saveAs(
      new Blob(["\uFEFF" + draftsConsolidatedCsv(drafts)], { type: "text/csv;charset=utf-8" }),
      `invoices_${date}.csv`
    );
    toast("success", "全件CSVを書き出しました");
    trackEvent("invoice_draft_all_csv", { count: drafts.length });
  };

  const importCsv = (file: File) => {
    file.text().then((text) => {
      const rows = parseDraftCsv(text);
      if (!rows.length) {
        toast("error", "CSVを読み込めませんでした（品名,数量,単価,税率 の形式で指定してください）");
        return;
      }
      setDrafts((prev) =>
        prev.map((entry) =>
          entry.id === active.id ? { ...entry, draft: { ...entry.draft, rows } } : entry
        )
      );
      toast("success", `${rows.length} 行を読み込みました`);
    });
  };

  const downloadCsvExample = () => {
    const csv = [
      "品名,数量,単価,税率",
      "システム導入支援,1,100000,10",
      "保守サポート,1,20000,10",
    ].join("\n");
    saveAs(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }), "invoice-rows-example.csv");
  };

  return (
    <div className="create-workspace">
      <div className="create-toolbar">
        <div>
          <h2>請求書・帳票作成</h2>
          <p>見積書・納品書・請求書・領収書を管理できます。入力内容はこの端末に自動保存されます。</p>
        </div>
        <div className="create-toolbar-actions">
          <span className="create-saved">{saved ? "保存済み" : "保存中..."}</span>
          {industryId && (
            <span className="create-industry-badge">
              <span className="create-industry-dot" />
              {INDUSTRY_TEMPLATES.find((t) => t.id === (industryId === "hotel" ? "hospitality" : industryId))?.label || industryId}
            </span>
          )}
          <span className="create-status-summary" title="送付・入金の状況">
            <span className={unsentCount ? "create-status-warn" : ""}>未送付 {unsentCount}</span>
            <span className={unpaidCount ? "create-status-warn" : ""}>未入金 {unpaidCount}</span>
          </span>
          <div className="create-toolbar-primary">
            <select
              className="create-draft-select"
              value={active?.id || ""}
              onChange={(e) => setActiveId(e.target.value)}
              aria-label="書類を選択"
            >
              {drafts.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </select>
            <button className="btn-secondary" onClick={createNew} title="新規作成"><Plus size={14} /> 新規</button>
            <button onClick={downloadPdf} disabled={busy} aria-label="PDFをダウンロード" title="PDFをダウンロード">
              {canExport ? <Download size={14} /> : <Crown size={14} />}
              <span className="create-pdf-label-long">{busy ? "作成中..." : "PDFをダウンロード"}</span>
              <span className="create-pdf-label-short">{busy ? "作成中" : "PDF"}</span>
            </button>
            <details className="create-more-menu">
              <summary className="btn-secondary">
                <MoreHorizontal size={14} /> その他
              </summary>
              <div className="create-more-panel">
                <div className="create-more-group">
                  <span className="create-more-title">文書管理</span>
                  <button className="btn-secondary" onClick={duplicateActive} title="複製"><Copy size={14} /> 複製</button>
                  <button className="btn-secondary" onClick={renameActive} title="名前を変更"><FileText size={14} /> 名前</button>
                  <button className="btn-secondary create-danger" onClick={deleteActive} title="削除"><Trash2 size={14} /> 削除</button>
                </div>
                <div className="create-more-group">
                  <span className="create-more-title">入力・設定</span>
                  <button className="btn-secondary" onClick={() => fileInputRef.current?.click()} title="明細CSVを読み込み">
                    <Upload size={14} /> CSV取込
                  </button>
                  <button className="btn-secondary" onClick={downloadCsvExample} title="CSV形式の例">
                    <FileText size={14} /> CSV形式の例
                  </button>
                  <button className="btn-secondary" onClick={saveCompanyProfile} title="発行元・登録番号・振込先を保存">
                    <Building2 size={14} /> 自社情報保存
                  </button>
                  <button className="btn-secondary" onClick={applyNextNumber} title="請求番号を自動採番">
                    <Hash size={14} /> 自動採番
                  </button>
                </div>
                <div className="create-more-group">
                  <span className="create-more-title">書き出し・送付</span>
                  <button className="btn-secondary" onClick={downloadCsv} disabled={busy} title="明細CSVを書き出し">
                    <Download size={14} /> CSV出力
                  </button>
                  <button className="btn-secondary" onClick={downloadAllCsv} disabled={busy} title="全件CSVを書き出し">
                    <Download size={14} /> 全件CSV
                  </button>
                  <button className="btn-secondary" onClick={() => void downloadCoverPdf()} disabled={busy} title="送付状PDFを書き出し">
                    <FileText size={14} /> 送付状PDF
                  </button>
                  <button className="btn-secondary" onClick={() => void copyEmailText()} disabled={busy} title="メール文面をコピー">
                    <Mail size={14} /> メール文面
                  </button>
                  <button className="btn-secondary" onClick={() => void downloadAllPdf()} disabled={busy} title="全草稿をPDFにまとめてZIPで書き出し">
                    <Download size={14} /> 全件PDF
                  </button>
                </div>
              </div>
            </details>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importCsv(file);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <details className="create-numbering-settings">
        <summary><Settings2 size={14} /> 番号設定</summary>
        <div className="create-numbering-settings-row">
          <label>
            <span>プレフィックス</span>
            <input
              value={numberingConfig.prefix}
              maxLength={12}
              onChange={(e) => saveNumberingConfig({ ...numberingConfig, prefix: e.target.value })}
            />
          </label>
          <label>
            <span>連番の桁数</span>
            <input
              type="number"
              min="1"
              max="9"
              value={numberingConfig.width}
              onChange={(e) =>
                saveNumberingConfig({ ...numberingConfig, width: Math.max(1, Math.min(9, Number(e.target.value) || 4)) })
              }
            />
          </label>
          <span className="create-numbering-next">
            次の番号:{" "}
            {(() => {
              const counter = numberingCounters[(draft.clientName || "").trim() || "（未設定）"] || {
                lastYear: new Date().getFullYear(),
                lastNumber: 0,
              };
              const now = new Date();
              const base = counter.lastYear === now.getFullYear() ? counter.lastNumber + 1 : 1;
              const sequence = Math.max(base, inferMaxSequence(drafts, now.getFullYear()) + 1);
              return formatInvoiceNumber(numberingConfig, { lastYear: now.getFullYear(), lastNumber: sequence }, now);
            })()}
          </span>
          <button className="btn-secondary" onClick={() => saveNumberingConfig({ prefix: "INV-", width: 4 })}>
            既定に戻す
          </button>
        </div>
      </details>

      <div className="create-mobile-view-switch" role="group" aria-label="入力とプレビューの切り替え">
        <button
          type="button"
          className={"create-mobile-view-button" + (mobileView === "edit" ? " active" : "")}
          aria-pressed={mobileView === "edit"}
          onClick={() => setMobileView("edit")}
        >
          <PencilLine size={15} />
          入力
        </button>
        <button
          type="button"
          className={"create-mobile-view-button" + (mobileView === "preview" ? " active" : "")}
          aria-pressed={mobileView === "preview"}
          onClick={() => setMobileView("preview")}
        >
          <Eye size={15} />
          プレビュー
        </button>
      </div>

      {mobileView === "edit" && (
        <nav id="create-section-nav" className="create-section-nav" aria-label="入力セクション">
          <button
            type="button"
            className={"create-section-nav-button" + (mobileSection === "basic" ? " active" : "")}
            aria-pressed={mobileSection === "basic"}
            onClick={() => selectMobileSection("basic")}
          >
            基本情報
          </button>
          <button
            type="button"
            className={"create-section-nav-button" + (mobileSection === "items" ? " active" : "")}
            aria-pressed={mobileSection === "items"}
            onClick={() => selectMobileSection("items")}
          >
            明細
          </button>
          <button
            type="button"
            className={"create-section-nav-button" + (mobileSection === "payment" ? " active" : "")}
            aria-pressed={mobileSection === "payment"}
            onClick={() => selectMobileSection("payment")}
          >
            送付・入金
          </button>
        </nav>
      )}

      <div className={"create-grid" + (mobileView === "preview" ? " show-mobile-preview" : "")}>
        <section className="create-form">
          <div className={"create-form-section" + (mobileSection !== "basic" ? " create-form-section-hidden" : "")}>
          <div id="create-section-basic" className="create-section-title">基本情報</div>
          <div className="create-form-grid">
            <label className="create-field">
              <span>種別</span>
              <select value={draft.docType} onChange={(e) => patch({ docType: e.target.value as InvoiceDraft["docType"] })}>
                <option value="invoice">請求書</option>
                <option value="receipt">領収書</option>
                <option value="quotation">見積書</option>
                <option value="delivery">納品書</option>
              </select>
            </label>
            <label className="create-field">
              <span>帳票変換</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    convertActive(e.target.value as CreatorDocType);
                    e.target.value = "";
                  }
                }}
                aria-label="変換先を選択"
              >
                <option value="">変換先を選択</option>
                {(["quotation", "delivery", "invoice", "receipt"] as CreatorDocType[])
                  .filter((type) => type !== draft.docType)
                  .map((type) => (
                    <option key={type} value={type}>{DOC_TYPE_LABELS[type]}に変換して複製</option>
                  ))}
              </select>
            </label>
            <label className="create-field">
              <span>業種テンプレート</span>
              <select
                value={industryId}
                onChange={(e) => {
                  setIndustryId(e.target.value);
                  if (e.target.value) {
                    applyIndustryTemplate(e.target.value);
                  }
                }}
                aria-label="業種テンプレートを適用"
              >
                <option value="">業種テンプレートを適用</option>
                {INDUSTRY_TEMPLATES.map((template) => (
                  <option key={template.id} value={template.id}>{template.label}</option>
                ))}
              </select>
            </label>
            <label className="create-field">
              <span>定期発行</span>
              <select value={recurring} onChange={(e) => {
                const v = e.target.value as "none" | "monthly" | "quarterly";
                setRecurring(v);
                setDrafts((prev) => prev.map((en) => en.id === active?.id ? { ...en, recurring: v === "none" ? undefined : { interval: v, lastSent: new Date().toISOString() } } : en));
              }} aria-label="定期発行">
                <option value="none">なし</option>
                <option value="monthly">毎月</option>
                <option value="quarterly">毎3ヶ月</option>
              </select>
            </label>
            {field("発行元（自社名）", draft.issuer, (value) => patch({ issuer: value }), "株式会社サンプル商事")}
            <div className="create-client-row">
              <select value={selectedClientId} onChange={(e) => applyClient(e.target.value)} aria-label="取引先">
                <option value="">取引先を選択</option>
                {clientEntries.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </select>
              <button className="btn-secondary" onClick={saveClientEntry} title="現在の請求先を取引先として登録">
                <BookmarkPlus size={14} /> 登録
              </button>
              {selectedClientId && (
                <button
                  className="btn-secondary create-danger"
                  onClick={() => {
                    deleteClientEntry(selectedClientId);
                    setSelectedClientId("");
                  }}
                  title="選択中の取引先を削除"
                >
                  <Trash2 size={14} /> 削除
                </button>
              )}
            </div>
            {workspaceClients.length > 0 && (
              <label className="create-field">
                <span>業種AIの顧客から選択</span>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      applyWorkspaceClient(e.target.value);
                      e.target.value = "";
                    }
                  }}
                  aria-label="業種AIの顧客から選択"
                >
                  <option value="">業種AIの顧客を選択</option>
                  {workspaceClients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
              </label>
            )}
            {field(clientFieldLabel(draft.docType), draft.clientName, (value) => patch({ clientName: value }), "株式会社サンプルクライアント")}
            <label className="create-field create-field-wide">
              <span>住所</span>
              <input type="text" value={draft.clientAddress} onChange={(e) => patch({ clientAddress: e.target.value })} placeholder="東京都千代田区丸の内1-1-1" />
            </label>
            {field(numberFieldLabel(draft.docType), draft.invoiceNumber, (value) => patch({ invoiceNumber: value }), "INV-2026-0001")}
            {field(
              "発行日",
              draft.issueDate,
              (value) =>
                patch({
                  issueDate: value,
                  ...(draft.paymentTerm && draft.paymentTerm !== "custom"
                    ? { dueDate: dueDateForPaymentTerm(value, draft.paymentTerm) }
                    : {}),
                }),
              "2026-08-15"
            )}
            {draft.docType === "invoice" && (
              <label className="create-field">
                <span>支払条件</span>
                <select
                  value={draft.paymentTerm || "custom"}
                  onChange={(e) => {
                    const term = e.target.value;
                    patch({
                      paymentTerm: term,
                      dueDate: term === "custom" ? draft.dueDate : dueDateForPaymentTerm(draft.issueDate, term),
                    });
                  }}
                >
                  {PAYMENT_TERM_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            )}
            {draft.docType === "invoice" && field("対象期間（開始）", draft.periodStart || "", (value) => patch({ periodStart: value }), "2026-08-01")}
          {draft.docType === "invoice" && field("対象期間（終了）", draft.periodEnd || "", (value) => patch({ periodEnd: value }), "2026-08-31")}
          {draft.docType === "invoice" && field("支払期限", draft.dueDate, (value) => patch({ dueDate: value }), "2026-09-15")}
            {field("支払方法", draft.paymentMethod, (value) => patch({ paymentMethod: value }), "銀行振込")}
            {field("振込先", draft.bankInfo, (value) => patch({ bankInfo: value }), "みずほ銀行 東京支店")}
            {field("登録番号", draft.registrationNumber, (value) => patch({ registrationNumber: value }), "T1234567890123")}
          <label className="invoice-check">
            <input type="checkbox" checked={!!draft.withholding} onChange={(e) => patch({ withholding: e.target.checked })} />
            源泉徴収（報酬・料金等の支払い。100万円以下10.21%）
          </label>
            <label className="create-field create-field-wide">
              <span>備考</span>
              <textarea value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder="但し書きや備考" rows={2} />
            </label>
          </div>
          <div className="create-section-step-actions">
            <span />
            <button type="button" className="btn-primary" onClick={() => selectMobileSection("items")}>
              明細へ <ArrowRight size={14} />
            </button>
          </div>
          </div>

          <div className={"create-form-section" + (mobileSection !== "items" ? " create-form-section-hidden" : "")}>
          <div id="create-section-items" className="create-section-title">明細</div>
          <div className="create-rows">
            <div className="create-row head">
              <span>品名</span><span>数量</span><span>単価</span><span>税率(%)</span><span>税抜金額</span><span />
            </div>
            {draft.rows.map((row, index) => {
              const amounts = rowAmounts(row);
              return (
                <div key={index} className="create-row">
                  <input type="text" value={row.itemName} onChange={(e) => patchRow(index, { itemName: e.target.value })} placeholder="品名" />
                  <input type="number" min="0" value={row.quantity} onChange={(e) => patchRow(index, { quantity: +e.target.value })} />
                  <input type="number" min="0" value={row.unitPrice} onChange={(e) => patchRow(index, { unitPrice: +e.target.value })} />
                  <input type="number" min="0" step="0.1" value={row.taxRate} onChange={(e) => patchRow(index, { taxRate: +e.target.value })} />
                  <span className="create-row-amount">{amounts.subtotal ? formatYen(amounts.subtotal) : "-"}</span>
                  <span className="create-row-controls">
                    <button onClick={() => moveRow(index, -1)} title="上へ" aria-label="上へ"><ChevronUp size={14} /></button>
                    <button onClick={() => moveRow(index, 1)} title="下へ" aria-label="下へ"><ChevronDown size={14} /></button>
                    <button onClick={() => duplicateRow(index)} title="複製" aria-label="複製"><Copy size={14} /></button>
                    <button onClick={() => removeRow(index)} title="削除" aria-label="削除"><Trash2 size={14} /></button>
                  </span>
                </div>
              );
            })}
          </div>
          <button className="btn-secondary" onClick={addRow}><Plus size={14} /> 行を追加</button>

          <label className="create-tax-rounding">
            <span>消費税の端数処理</span>
            <select
              value={draft.taxRounding ?? "floor"}
              onChange={(e) => patch({ taxRounding: e.target.value as TaxRounding })}
            >
              <option value="floor">切捨て</option>
              <option value="round">四捨五入</option>
              <option value="ceil">切上げ</option>
            </select>
            <small>税率ごとに合計した金額へ1回だけ適用します。</small>
          </label>

          <div className="create-totals">
            <div><span>小計</span><b>{formatYen(totals.subtotal)}</b></div>
            {draftTaxBreakdown(draft).map((bucket) => (
              <div key={bucket.rate}>
                <span>{bucket.rate > 0 ? `消費税（${bucket.rate}%）` : "非課税"}</span>
                <b>{formatYen(bucket.tax)}</b>
              </div>
            ))}
            <div><span>合計</span><b>{formatYen(totals.total)}</b></div>
          </div>
          <div className="create-section-step-actions">
            <button type="button" className="btn-secondary" onClick={() => selectMobileSection("basic")}>
              基本情報へ
            </button>
            <button type="button" className="btn-primary" onClick={() => selectMobileSection("payment")}>
              送付・入金へ <ArrowRight size={14} />
            </button>
          </div>
          </div>

          <div className={"create-form-section" + (mobileSection !== "payment" ? " create-form-section-hidden" : "")}>
          <div id="create-section-payment" className="create-section-title">送付・入金管理</div>
          <div className="create-status-row">
            <button
              type="button"
              className={"create-status-button " + (draft.sentAt ? "active" : "")}
              onClick={toggleSent}
            >
              {draft.sentAt ? "送付済み" : "未送付"}
            </button>
            <button
              type="button"
              className={"create-status-button " + (draft.paidAt ? "active" : "")}
              onClick={togglePaid}
            >
              {draft.paidAt ? "入金済み" : "未入金"}
            </button>
            <span className="create-status-time">
              {draft.sentAt ? `送付日: ${draft.sentAt.slice(0, 10)}` : ""}
              {draft.sentAt && draft.paidAt ? " / " : ""}
              {draft.paidAt ? `入金日: ${draft.paidAt.slice(0, 10)}` : ""}
            </span>
          </div>

          {draft.docType === "invoice" && (
            <div className="create-compliance">
              <h4 className="create-compliance-title">適格請求書チェック</h4>
              <ul>
                {invoiceChecklist(draft).map((item) => (
                  <li key={item.key} className={item.ok ? "ok" : "missing"}>
                    {item.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                    {COMPLIANCE_LABELS[item.key]}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="create-section-step-actions">
            <button type="button" className="btn-secondary" onClick={() => selectMobileSection("items")}>
              明細へ
            </button>
            <span />
          </div>
          </div>
        </section>

        <section className="create-preview-wrap">
          <div className="create-preview" dangerouslySetInnerHTML={{ __html: buildHtml(draft) }} />
        </section>
      </div>
    </div>
  );
}
