import { memo, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, Check, CheckCheck, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CopyCheck, EyeOff, FileUp, GitMerge, Plus, Printer, RotateCcw, RotateCw, ScanLine, Table2, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { auditSourceMap, findFieldAtPosition, sourcePageNumber } from "../../lib/invoice/sourceMap";
import { requiredFieldKeys } from "../../lib/invoice/extractors";
import { validateRegistrationNumber } from "../../lib/invoice/validators";
import { validateInvoice } from "../../lib/invoice/fieldValidation";
import { itemQualityStats, previewDuplicateMerge, resolveItemQualityNotice, shouldOfferAccurateRetry } from "../../lib/invoice/ledger";
import type { DuplicateMatch } from "../../lib/invoice/ledger";
import { FIELD_LABELS } from "../../lib/invoice/fieldLabels";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import type { FieldPosition, InvoiceDetailRow, InvoiceDocType, InvoiceDuplicateReason, InvoiceFieldKey, InvoiceItem, InvoiceItemStatus } from "../../lib/invoice/types";
import type { InvoiceT } from "./InvoiceHeader";

interface FieldDef {
  key: InvoiceFieldKey;
  label: InvoiceI18nKey;
}

const INVOICE_FIELDS: FieldDef[] = [
  { key: "docType", label: "docType" },
  { key: "direction", label: "direction" },
  { key: "taxRate", label: "taxRate" },
  { key: "issuer", label: "issuer" },
  { key: "invoiceNumber", label: "invoiceNumber" },
  { key: "issueDate", label: "issueDate" },
  { key: "dueDate", label: "dueDate" },
  { key: "subtotal", label: "subtotal" },
  { key: "tax", label: "tax" },
  { key: "total", label: "total" },
  { key: "registrationNumber", label: "registrationNumber" },
  { key: "paymentMethod", label: "paymentMethod" },
  { key: "bankInfo", label: "bankInfo" },
  { key: "category", label: "category" },
  { key: "notes", label: "notes" },
];

const RECEIPT_FIELDS: FieldDef[] = [
  { key: "docType", label: "docType" },
  { key: "direction", label: "direction" },
  { key: "taxRate", label: "taxRate" },
  { key: "issuer", label: "issuer" },
  { key: "receiptNumber", label: "receiptNumber" },
  { key: "issueDate", label: "issueDate" },
  { key: "amount", label: "amount" },
  { key: "taxIncluded", label: "taxIncluded" },
  { key: "tax", label: "tax" },
  { key: "itemName", label: "itemName" },
  { key: "category", label: "category" },
  { key: "registrationNumber", label: "registrationNumber" },
  { key: "notes", label: "notes" },
];

const ALL_FIELDS = Array.from(new Map([...INVOICE_FIELDS, ...RECEIPT_FIELDS].map((f) => [f.key, f])).values());

function fieldsFor(docType: InvoiceDocType): FieldDef[] {
  if (docType === "receipt") return RECEIPT_FIELDS;
  if (docType === "invoice") return INVOICE_FIELDS;
  return ALL_FIELDS;
}

const STATUS_KEYS: Record<InvoiceItemStatus, InvoiceI18nKey> = {
  queued: "queued",
  ocr: "ocr",
  review: "review",
  confirmed: "confirmed",
  error: "error",
};

function confidenceClass(value: number, threshold: number): string {
  if (value <= 0) return "unscored";
  if (value >= threshold) return "high";
  if (value >= threshold - 25) return "medium";
  return "low";
}

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  allItems: InvoiceItem[];
  duplicates: Record<string, DuplicateMatch[]>;
  categoryOptions: string[];
  activeIndex: number;
  matchScores: Record<string, number>;
  threshold: number;
  lowOnly: boolean;
  onThresholdChange: (value: number) => void;
  onLowOnlyChange: (value: boolean) => void;
  onSelect: (index: number) => void;
  onFieldChange: (itemId: string, field: InvoiceFieldKey, value: string) => void;
  onDetailRowChange: (itemId: string, index: number, field: keyof InvoiceDetailRow, value: string) => void;
  onDetailRowAdd: (itemId: string) => void;
  onDetailRowRemove: (itemId: string, index: number) => void;
  onBatchApply: (field: InvoiceFieldKey, value: string) => void;
  onConfirm: (itemId: string) => void;
  onConfirmMany: (itemIds: string[]) => void;
  onRevert: (itemId: string) => void;
  onPrint: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onDeleteMany: (itemIds: string[]) => void;
  onConfirmAll: () => void;
  onRetry: (itemId: string) => void;
  onRetryAccurate: (itemId: string) => void;
  onReplaceFile: (itemId: string, file: File) => void;
  onAttachSource: (itemId: string, file: File) => void;
  onRenderPagePreview: (itemId: string, page: number) => Promise<string | undefined>;
  onMergeDuplicate: (sourceId: string, matchedItemId: string, reason: InvoiceDuplicateReason) => void;
  onMarkDistinct: (sourceId: string, matchedItemId: string, reason: InvoiceDuplicateReason) => void;
  onIgnoreDuplicate: (sourceId: string, matchedItemId: string, reason: InvoiceDuplicateReason) => void;
}

function ReviewPanel({
  t,
  items,
  allItems,
  duplicates,
  categoryOptions,
  activeIndex,
  matchScores,
  threshold,
  lowOnly,
  onThresholdChange,
  onLowOnlyChange,
  onSelect,
  onFieldChange,
  onDetailRowChange,
  onDetailRowAdd,
  onDetailRowRemove,
  onBatchApply,
  onConfirm,
  onConfirmMany,
  onRevert,
  onPrint,
  onDeleteItem,
  onDeleteMany,
  onConfirmAll,
  onRetry,
  onRetryAccurate,
  onReplaceFile,
  onAttachSource,
  onRenderPagePreview,
  onMergeDuplicate,
  onMarkDistinct,
  onIgnoreDuplicate,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<"all" | InvoiceItemStatus>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeSource, setActiveSource] = useState<{ itemId: string; field: InvoiceFieldKey } | null>(null);
  const [showSourceMap, setShowSourceMap] = useState(true);
  const [visibleCount, setVisibleCount] = useState(200);
  const [mobileQueueOpen, setMobileQueueOpen] = useState(false);
  const [batchField, setBatchField] = useState<InvoiceFieldKey | "">("");
  const [batchValue, setBatchValue] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pagePreview, setPagePreview] = useState<{
    itemId: string;
    page: number;
    url?: string;
    loading: boolean;
    error: boolean;
  } | null>(null);
  const pagePreviewCacheRef = useRef(new Map<string, string>());
  const current = items[activeIndex] || null;
  const currentItemId = current?.id || "";
  const currentFileType = current?.fileType;
  const currentPreviewDataUrl = current?.previewDataUrl;
  const activeSourceField = current && activeSource?.itemId === current.id ? activeSource.field : null;
  const currentQuality = current ? itemQualityStats(current.confidence) : { avg: 0, lowCount: 0 };
  const currentQualityNotice = current
    ? resolveItemQualityNotice(current, currentQuality.avg, {
        lowQuality: t("lowQuality"),
        lowConfidence: t("lowConfidenceShort"),
        lowConfidenceHint: t("qualityHintLowConfidence"),
      })
    : { label: "", hint: "" };
  const currentNeedsAccurateRetry = Boolean(
    current &&
      current.status === "review" &&
      !current.correctedAt &&
      shouldOfferAccurateRetry(current, currentQuality.avg)
  );
  const currentValidation = useMemo(
    () => (current ? validateInvoice(current.fields, current.confidence) : null),
    [current]
  );
  const validationErrorFields = new Set(
    currentValidation?.issues.filter((issue) => issue.level === "error").map((issue) => issue.field) || []
  );
  const validationWarnFields = new Set(
    currentValidation?.issues
      .filter((issue) => issue.level === "warn" && issue.code !== "low-confidence")
      .map((issue) => issue.field) || []
  );
  const required = current ? requiredFieldKeys(current.fields.docType) : [];
  const sourceAudit = current ? auditSourceMap(current.sourcePositions || {}, required, current.fields) : null;
  const visibleFields = current
    ? fieldsFor(current.fields.docType).filter((def) => !lowOnly || (current.confidence[def.key] ?? 0) < threshold)
    : [];
  const visibleFieldKeys = new Set(visibleFields.map((field) => field.key));
  const sourcePositionEntries = (Object.entries(current?.sourcePositions || {}) as [InvoiceFieldKey, FieldPosition][])
    .filter(([field]) => visibleFieldKeys.has(field));
  const pageCount = useMemo(() => {
    if (!current) return 1;
    return Math.max(
      1,
      current.fingerprint?.pageCount ?? 1,
      ...Object.values(current.sourcePositions || {}).map((position) => sourcePageNumber(position.page))
    );
  }, [current]);
  const sourcePositionEntriesOnPage = sourcePositionEntries
    .filter(([, position]) => sourcePageNumber(position.page) === currentPage);
  const previewCacheKey = currentItemId ? `${currentItemId}:${currentPage}` : "";
  const directPreviewUrl =
    currentPreviewDataUrl &&
    (currentFileType === "image" || currentPreviewDataUrl.startsWith("data:image/"))
      ? currentPreviewDataUrl
      : undefined;
  const cachedPreviewUrl = previewCacheKey
    ? pagePreviewCacheRef.current.get(previewCacheKey)
    : undefined;
  const matchingPagePreview = pagePreview?.itemId === currentItemId && pagePreview.page === currentPage
    ? pagePreview
    : null;
  const previewUrl = directPreviewUrl || cachedPreviewUrl || matchingPagePreview?.url;
  const documentFallbackUrl =
    !previewUrl && currentFileType === "pdf" && currentPreviewDataUrl?.startsWith("blob:")
      ? currentPreviewDataUrl
      : undefined;
  const previewLoading = !previewUrl && !documentFallbackUrl && Boolean(matchingPagePreview?.loading);
  const previewError = !previewUrl && !documentFallbackUrl && Boolean(matchingPagePreview?.error);
  const hasBitmapPreview = Boolean(previewUrl);
  const visibleItems = statusFilter === "all" ? items : items.filter((item) => item.status === statusFilter);
  const currentDuplicates = current ? duplicates[current.id] || [] : [];
  const duplicateFieldLabels = (fields: InvoiceFieldKey[]) => fields
    .map((key) => {
      const label = FIELD_LABELS[key];
      return label ? t(label) : key;
    })
    .join(" / ");
  const itemAmountLabel = (item: InvoiceItem) => {
    const value = item.fields.total || item.fields.amount || item.fields.subtotal || "";
    const amount = Number(String(value).replace(/,/g, ""));
    return value && Number.isFinite(amount) ? `${amount.toLocaleString("ja-JP")}円` : value || "—";
  };

  useEffect(() => {
    setCurrentPage(1);
    setPagePreview(null);
    pagePreviewCacheRef.current.clear();
  }, [currentItemId, currentPreviewDataUrl]);

  useEffect(() => {
    if (currentPage <= pageCount) return;
    setCurrentPage(pageCount);
  }, [currentPage, pageCount]);

  useEffect(() => {
    if (!currentItemId || currentFileType !== "pdf") return;
    const cacheKey = `${currentItemId}:${currentPage}`;
    const cached = pagePreviewCacheRef.current.get(cacheKey);
    if (cached) {
      setPagePreview({ itemId: currentItemId, page: currentPage, url: cached, loading: false, error: false });
      return;
    }

    let cancelled = false;
    setPagePreview({ itemId: currentItemId, page: currentPage, loading: true, error: false });
    void onRenderPagePreview(currentItemId, currentPage)
      .then((url) => {
        if (cancelled) return;
        if (!url) {
          setPagePreview({ itemId: currentItemId, page: currentPage, loading: false, error: true });
          return;
        }
        const cache = pagePreviewCacheRef.current;
        if (cache.size >= 6) {
          const oldestKey = cache.keys().next().value as string | undefined;
          if (oldestKey) cache.delete(oldestKey);
        }
        cache.set(cacheKey, url);
        setPagePreview({ itemId: currentItemId, page: currentPage, url, loading: false, error: false });
      })
      .catch(() => {
        if (!cancelled) {
          setPagePreview({ itemId: currentItemId, page: currentPage, loading: false, error: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentFileType, currentItemId, currentPage, onRenderPagePreview]);

  const handleKey = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, textarea, a")) return;
    if (e.key === "Enter" && current) {
      e.preventDefault();
      onConfirm(current.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSelect(Math.max(0, activeIndex - 1));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onSelect(Math.min(items.length - 1, activeIndex + 1));
    }
  };

  const focusSourceField = (field: InvoiceFieldKey) => {
    const holder = document.querySelector<HTMLElement>(`[data-invoice-field="${field}"]`);
    holder?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
  };

  const selectSourceField = (field: InvoiceFieldKey) => {
    if (!current) return;
    const position = current.sourcePositions?.[field];
    if (position) setCurrentPage(sourcePageNumber(position.page));
    setActiveSource({ itemId: current.id, field });
  };

  const handleSourceMapClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!current?.sourcePositions) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const field = findFieldAtPosition(
      current.sourcePositions,
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
      currentPage
    );
    if (!field) return;
    selectSourceField(field);
    focusSourceField(field);
  };

  return (
    <section className="invoice-review" onKeyDown={handleKey}>
      <div className="invoice-review-toolbar">
        <label>
          <span>{t("threshold")}: {threshold}</span>
          <input type="range" min="50" max="100" step="1" value={threshold} onChange={(e) => onThresholdChange(+e.target.value)} />
        </label>
        <label className="invoice-check">
          <input type="checkbox" checked={lowOnly} onChange={(e) => onLowOnlyChange(e.target.checked)} />
          {t("lowConfidenceOnly")}
        </label>
        <button className="btn-secondary" onClick={onConfirmAll} disabled={!items.some((item) => item.status === "review")}>
          <CheckCheck size={14} /> {t("confirmAll")}
        </button>
        {selected.size > 0 && (
          <div className="invoice-bulk-bar">
            <span>{t("bulkSelected", { count: selected.size })}</span>
            <button
              className="btn-primary"
              onClick={() => {
                onConfirmMany(Array.from(selected));
                setSelected(new Set());
              }}
            >
              <CheckCheck size={14} /> {t("bulkConfirm")}
            </button>
            <button
              className="btn-secondary"
              onClick={() => {
                onDeleteMany(Array.from(selected));
                setSelected(new Set());
              }}
            >
              <Trash2 size={14} /> {t("bulkDelete")}
            </button>
            <button className="btn-secondary" onClick={() => setSelected(new Set())}>{t("bulkClear")}</button>
          </div>
        )}
        <span className="invoice-keyboard-hint">{t("keyboardHint")}</span>
      </div>

      <div className="invoice-review-grid">
        {items.length > 0 && (
          <button
            type="button"
            className="invoice-mobile-queue-toggle"
            aria-expanded={mobileQueueOpen}
            aria-controls="invoice-item-list"
            onClick={() => setMobileQueueOpen((open) => !open)}
          >
            <span>{mobileQueueOpen ? t("reviewListHide") : t("reviewListShow")}</span>
            <span className="invoice-mobile-queue-count">{items.length}</span>
            <ChevronDown size={14} className={mobileQueueOpen ? "is-open" : ""} />
          </button>
        )}
        <div
          id="invoice-item-list"
          className={"invoice-item-list" + (items.length === 0 ? "" : mobileQueueOpen ? " is-open" : " is-collapsed")}
        >
          {items.length === 0 && (
            <div className="invoice-empty-state">
              <span className="invoice-empty-icon"><FileUp size={30} /></span>
              <strong>{t("noItems")}</strong>
              <p>{t("noItemsGuide")}</p>
              <div className="invoice-empty-steps">
                <span>{t("guideUpload")}</span>
                <i aria-hidden="true">→</i>
                <span>{t("guideProcess")}</span>
                <i aria-hidden="true">→</i>
                <span>{t("guideExport")}</span>
              </div>
              <button
                className="btn-primary"
                type="button"
                onClick={() => document.querySelector(".invoice-upload")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              >
                <FileUp size={14} /> {t("backToUpload")}
              </button>
            </div>
          )}
          {items.length > 0 && (
            <div className="invoice-status-filter">
              {(["all", "queued", "ocr", "review", "confirmed", "error"] as const).map((status) => (
                <button
                  key={status}
                  className={statusFilter === status ? "active" : ""}
                  onClick={() => setStatusFilter(status)}
                >
                  {status === "all" ? t("allStatus") : t(STATUS_KEYS[status])}
                  <small>{status === "all" ? items.length : items.filter((item) => item.status === status).length}</small>
                </button>
              ))}
            </div>
          )}
          {items.length > 0 && visibleItems.length === 0 && (
            <p className="invoice-empty">{t("noFilteredItems")}</p>
          )}
          {visibleItems.slice(0, visibleCount).map((item) => {
            const index = items.indexOf(item);
            const itemQuality = itemQualityStats(item.confidence);
            const qualityNotice = resolveItemQualityNotice(item, itemQuality.avg, {
              lowQuality: t("lowQuality"),
              lowConfidence: t("lowConfidenceShort"),
              lowConfidenceHint: t("qualityHintLowConfidence"),
            });
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                className={"invoice-item-row " + (index === activeIndex ? "active" : "") + (item.status === "error" ? " error" : "")}
                onClick={() => { onSelect(index); setMobileQueueOpen(false); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(index);
                    setMobileQueueOpen(false);
                  }
                }}
              >
                <span className="invoice-item-name" title={item.fileName}>
                  <input
                    type="checkbox"
                    className="invoice-item-check"
                    checked={selected.has(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      e.stopPropagation();
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(item.id)) next.delete(item.id);
                        else next.add(item.id);
                        return next;
                      });
                    }}
                    aria-label={item.fileName}
                  />
                  {item.fileName}
                </span>
                <span className={"invoice-item-status status-" + item.status}>{t(STATUS_KEYS[item.status])}</span>
                {item.status === "review" && matchScores[item.id] != null && (
                  <span className="invoice-item-match">{Math.round(matchScores[item.id] * 100)}%</span>
                )}
                {duplicates[item.id]?.length ? (
                  <span
                    className="invoice-duplicate-badge"
                    title={duplicates[item.id]
                      .map((match) => (match.reason === "number" ? t("duplicateNumber") : t("duplicateAmount")))
                      .join(" / ")}
                  >
                    {t("duplicate")}
                  </span>
                ) : null}
                {qualityNotice.label && (
                  <span className="invoice-quality-badge" title={qualityNotice.hint}>
                    {qualityNotice.label}
                  </span>
                )}
                {item.status === "error" && (
                  <button className="invoice-retry" onClick={(e) => { e.stopPropagation(); onRetry(item.id); }}>
                    <RotateCw size={12} /> {t("retry")}
                  </button>
                )}
              </div>
            );
          })}
          {visibleItems.length > visibleCount && (
            <div className="invoice-ledger-more">
              <span>{t("ledgerShowing", { shown: visibleCount, total: visibleItems.length })}</span>
              <button className="btn-secondary" type="button" onClick={() => setVisibleCount((n) => n + 200)}>
                {t("ledgerShowMore")}
              </button>
            </div>
          )}
        </div>

        <div className="invoice-detail">
          {current ? (
            <>
              <div className="invoice-detail-head">
                <div>
                  <h3>{current.fileName}</h3>
                  <span className="invoice-template-state">
                    {current.templateId ? t("matched") : t("noMatch")}
                    {current.templateId && matchScores[current.id] != null ? ` (${Math.round(matchScores[current.id] * 100)}%)` : ""}
                  </span>
                  {sourceAudit && sourceAudit.total > 0 && sourcePositionEntries.length > 0 && (
                    <span
                      className={"invoice-source-coverage " + (sourceAudit.percentage === 100 ? "complete" : "partial")}
                      title={t("sourceCoverageHint", { covered: sourceAudit.covered, total: sourceAudit.total })}
                    >
                      {t("sourceCoverage", { percentage: sourceAudit.percentage })}
                    </span>
                  )}
                  {current.issuerMasterApplied?.length ? (
                    <span className="invoice-master-note">
                      {t("issuerMasterApplied", {
                        fields: current.issuerMasterApplied
                          .map((key) => {
                            const labelKey = FIELD_LABELS[key];
                            return labelKey ? t(labelKey) : key;
                          })
                          .join(" / "),
                      })}
                    </span>
                  ) : null}
                  {currentQualityNotice.hint && (
                    <span className="invoice-quality-note">{currentQualityNotice.hint}</span>
                  )}
                </div>
                <div className="invoice-detail-actions">
                  <button className="btn-secondary" onClick={() => onSelect(Math.max(0, activeIndex - 1))} disabled={activeIndex === 0}>
                    <ChevronLeft size={14} /> {t("previous")}
                  </button>
                  <button className="btn-secondary" onClick={() => onSelect(Math.min(items.length - 1, activeIndex + 1))} disabled={activeIndex >= items.length - 1}>
                    {t("next")} <ChevronRight size={14} />
                  </button>
                  {currentNeedsAccurateRetry && (
                    <button
                      className="btn-secondary invoice-accurate-retry"
                      onClick={() => onRetryAccurate(current.id)}
                      title={t("ocrAccurateRetryHint")}
                    >
                      <ScanLine size={14} /> {t("ocrAccurateRetry")}
                    </button>
                  )}
                  <button className="btn-primary" onClick={() => onConfirm(current.id)} disabled={current.status === "confirmed"}>
                    <Check size={14} /> {current.status === "confirmed" ? t("confirmed") : t("confirm")}
                  </button>
                  {current.status === "confirmed" && (
                    <button className="btn-secondary" onClick={() => onRevert(current.id)} title={t("revertHint")}>
                      <RotateCcw size={14} /> {t("revert")}
                    </button>
                  )}
                  <button className="btn-secondary" onClick={() => onPrint(current.id)} title={t("printHint")}>
                    <Printer size={14} /> {t("print")}
                  </button>
                  <button className="btn-secondary invoice-delete-action" onClick={() => onDeleteItem(current.id)} title={t("deleteHint")}>
                    <Trash2 size={14} /> {t("deleteItem")}
                  </button>
                </div>
              </div>

              {currentDuplicates.length > 0 && (
                <section className="invoice-duplicate-review" aria-label={t("duplicate")}>
                  <div className="invoice-duplicate-review-head">
                    <span className="invoice-duplicate-review-title">
                      <AlertTriangle size={14} /> {t("duplicate")}
                      <span className="invoice-duplicate-count">{currentDuplicates.length}</span>
                    </span>
                    <span className="invoice-duplicate-review-hint">{t("duplicateMergeHint")}</span>
                  </div>
                  <div className="invoice-duplicate-candidates">
                    {currentDuplicates.map((match) => {
                      const matched = allItems.find((item) => item.id === match.itemId);
                      const preview = matched ? previewDuplicateMerge(current, matched) : null;
                      return (
                        <article className="invoice-duplicate-candidate" key={`${match.itemId}-${match.reason}`}>
                          <div className="invoice-duplicate-candidate-top">
                            <span className="invoice-duplicate-reason">
                              {match.reason === "number" ? t("duplicateNumber") : t("duplicateAmount")}
                            </span>
                            <span className="invoice-duplicate-match-label">{t("duplicateMatchedDocument")}</span>
                            {matched ? (
                              <strong className="invoice-duplicate-file" title={matched.fileName}>{matched.fileName}</strong>
                            ) : (
                              <span className="invoice-duplicate-missing">{t("duplicateTargetUnavailable")}</span>
                            )}
                          </div>
                          {matched && (
                            <>
                              <div className="invoice-duplicate-meta">
                                <span>{matched.fields.issueDate || "—"}</span>
                                <span>{itemAmountLabel(matched)}</span>
                                {matched.fields.issuer && <span>{matched.fields.issuer}</span>}
                              </div>
                              {preview && (preview.filledFields.length > 0 || preview.conflictingFields.length > 0) && (
                                <div className="invoice-duplicate-field-notes">
                                  {preview.filledFields.length > 0 && (
                                    <span className="filled">
                                      {t("duplicateFillFields", { fields: duplicateFieldLabels(preview.filledFields) })}
                                    </span>
                                  )}
                                  {preview.conflictingFields.length > 0 && (
                                    <span className="conflict">
                                      {t("duplicateConflictFields", { fields: duplicateFieldLabels(preview.conflictingFields) })}
                                    </span>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                          <div className="invoice-duplicate-actions">
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={!matched}
                              onClick={() => matched && onMergeDuplicate(current.id, matched.id, match.reason)}
                            >
                              <GitMerge size={14} /> {t("duplicateMerge")}
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={!matched}
                              onClick={() => matched && onMarkDistinct(current.id, matched.id, match.reason)}
                            >
                              <CopyCheck size={14} /> {t("duplicateMarkDistinct")}
                            </button>
                            <button
                              type="button"
                              className="invoice-duplicate-ignore"
                              disabled={!matched}
                              onClick={() => matched && onIgnoreDuplicate(current.id, matched.id, match.reason)}
                            >
                              <EyeOff size={14} /> {t("duplicateIgnore")}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {currentValidation && (
                <div className={"invoice-validation" + (currentValidation.ok ? (currentValidation.warns ? " warn" : " ok") : " ng")}>
                  {currentValidation.issues.length === 0 ? (
                    <span className="invoice-validation-ok"><CheckCircle2 size={14} /> {t("validationPassed")}</span>
                  ) : (
                    <>
                      {currentValidation.ok && (
                        <span className="invoice-validation-warn">
                          <AlertTriangle size={14} /> {t("validationWarnings", { count: currentValidation.warns })}
                        </span>
                      )}
                      <ul>
                        {currentValidation.issues.slice(0, 4).map((issue, idx) => (
                          <li key={idx} className={issue.level}>
                            {issue.level === "error" ? <AlertCircle size={12} /> : <AlertTriangle size={12} />} {issue.message}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
              <div className="invoice-detail-grid">
                <div className="invoice-preview">
                  <div className="invoice-preview-head">
                    <span>{t("originalDocument")}</span>
                    <div className="invoice-preview-actions">
                      {pageCount > 1 && (
                        <div className="invoice-page-nav" role="group" aria-label={t("pageIndicator", { page: currentPage, pages: pageCount })}>
                          <button
                            type="button"
                            onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                            onKeyDown={(event) => event.stopPropagation()}
                            disabled={currentPage <= 1}
                            aria-label={t("pagePrevious")}
                            title={t("pagePrevious")}
                          >
                            <ChevronLeft size={14} />
                          </button>
                          <span className="invoice-page-indicator">
                            {t("pageIndicator", { page: currentPage, pages: pageCount })}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
                            onKeyDown={(event) => event.stopPropagation()}
                            disabled={currentPage >= pageCount}
                            aria-label={t("pageNext")}
                            title={t("pageNext")}
                          >
                            <ChevronRight size={14} />
                          </button>
                        </div>
                      )}
                      {hasBitmapPreview && sourcePositionEntriesOnPage.length > 0 && (
                        <button
                          type="button"
                          className={"invoice-source-toggle" + (showSourceMap ? " active" : "")}
                          onClick={() => setShowSourceMap((visible) => !visible)}
                          aria-pressed={showSourceMap}
                        >
                          <ScanLine size={13} />
                          {t("sourceOverlay")}
                        </button>
                      )}
                    </div>
                  </div>
                  {previewUrl ? (
                    <div className="invoice-preview-image-wrap">
                      <img src={previewUrl} alt={current.fileName} draggable={false} />
                      {showSourceMap && sourcePositionEntriesOnPage.length > 0 && (
                        <button
                          type="button"
                          className="invoice-source-map"
                          onClick={handleSourceMapClick}
                          aria-label={t("sourceMapHint")}
                        >
                          {sourcePositionEntriesOnPage.map(([field, position]) => (
                            <span
                              key={field}
                              className={
                                "invoice-source-box" +
                                (activeSourceField === field ? " active" : "") +
                                (validationErrorFields.has(field)
                                  ? " error"
                                  : validationWarnFields.has(field)
                                    ? " warn"
                                  : (current.confidence[field] ?? 0) < threshold
                                    ? " low"
                                    : "")
                              }
                              data-source-field={field}
                              style={{
                                left: `${position.x * 100}%`,
                                top: `${position.y * 100}%`,
                                width: `${position.w * 100}%`,
                                height: `${position.h * 100}%`,
                              }}
                            />
                          ))}
                        </button>
                      )}
                    </div>
                  ) : documentFallbackUrl ? (
                    <object data={documentFallbackUrl} type="application/pdf" aria-label={current.fileName}>
                      <p>{current.fileName}</p>
                    </object>
                  ) : previewLoading ? (
                    <div className="invoice-page-preview-state" role="status">
                      <ScanLine size={18} />
                      <span>{t("pagePreviewLoading")}</span>
                    </div>
                  ) : previewError ? (
                    <div className="invoice-page-preview-state error" role="alert">
                      <AlertCircle size={18} />
                      <span>{t("pagePreviewFailed")}</span>
                    </div>
                  ) : (
                    <div className="invoice-preview-unavailable" role="status">
                      <FileUp size={22} aria-hidden="true" />
                      <strong>{t("previewUnavailable")}</strong>
                      <span title={current.fileName}>{current.fileName}</span>
                    </div>
                  )}
                  {hasBitmapPreview && showSourceMap && sourcePositionEntriesOnPage.length > 0 && (
                    <div className="invoice-source-legend">
                      <span className="active">{t("sourceLegendActive")}</span>
                      <span className="low">{t("sourceLegendLow")}</span>
                      <span className="warn">{t("sourceLegendWarn")}</span>
                      <span className="error">{t("sourceLegendError")}</span>
                    </div>
                  )}
                  {current.ocrText && (
                    <details>
                      <summary>{t("ocrText")}</summary>
                      <pre>{current.ocrText.slice(0, 4000)}</pre>
                    </details>
                  )}
                  {!current.sourceFileHash && (
                    <label className="invoice-attach-source">
                      <FileUp size={14} />
                      {t("attachSource")}
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onAttachSource(current.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  {current.status === "error" && (
                    <label className="invoice-replace-file">
                      <FileUp size={14} />
                      {t("replaceFile")}
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onReplaceFile(current.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="invoice-fields">
                  {visibleFields.map((def) => {
                    const value = current.fields[def.key] || "";
                    const conf = current.confidence[def.key] ?? 0;
                    const isRequired = required.includes(def.key);
                    const missing = isRequired && !value;
                    const registration = def.key === "registrationNumber" ? validateRegistrationNumber(value) : null;
                    return (
                      <label
                        key={def.key}
                        className={
                          "invoice-field " +
                          confidenceClass(conf, threshold) +
                          (missing ? " missing" : "") +
                          (validationErrorFields.has(def.key) ? " invalid" : "") +
                          (validationWarnFields.has(def.key) ? " suspicious" : "") +
                          (activeSourceField === def.key ? " source-active" : "")
                        }
                        data-invoice-field={def.key}
                        onMouseEnter={() => selectSourceField(def.key)}
                        onFocus={() => selectSourceField(def.key)}
                      >
                        <span className="invoice-field-label">
                          {t(def.label)}
                          {isRequired && <em>{t("required")}</em>}
                          {conf > 0 && (
                            <small
                              className="invoice-field-confidence"
                              aria-label={`${t("confidence")} ${Math.round(conf)}%`}
                              title={`${t("confidence")}: ${Math.round(conf)}%`}
                            >
                              {Math.round(conf)}%
                            </small>
                          )}
                        </span>
                        {def.key === "docType" ? (
                          <select value={value || "unknown"} onChange={(e) => onFieldChange(current.id, def.key, e.target.value)}>
                            <option value="invoice">{t("invoice")}</option>
                            <option value="receipt">{t("receipt")}</option>
                            <option value="unknown">{t("unknown")}</option>
                          </select>
                        ) : def.key === "direction" ? (
                          <select value={value || "unset"} onChange={(e) => onFieldChange(current.id, def.key, e.target.value)}>
                            <option value="unset">{t("unsetDirection")}</option>
                            <option value="income">{t("income")}</option>
                            <option value="expense">{t("expense")}</option>
                          </select>
                        ) : def.key === "taxRate" ? (
                          <select value={value || "10%"} onChange={(e) => onFieldChange(current.id, def.key, e.target.value)}>
                            <option value="10%">10%</option>
                            <option value="8%">8%</option>
                            <option value="0%">0%</option>
                            <option value="非課税">非課税</option>
                          </select>
                        ) : def.key === "category" ? (
                          <>
                            <input
                              list="invoice-category-options"
                              value={value}
                              onChange={(e) => onFieldChange(current.id, def.key, e.target.value)}
                            />
                            <datalist id="invoice-category-options">
                              {categoryOptions.map((option) => <option key={option} value={option} />)}
                            </datalist>
                          </>
                        ) : (
                          <input value={value} onChange={(e) => onFieldChange(current.id, def.key, e.target.value)} />
                        )}
                        {def.key === "taxRate" && current.taxBreakdown && current.taxBreakdown.length >= 2 && (
                          <span className="invoice-tax-breakdown">
                            {t("taxBreakdownNote", {
                              rates: current.taxBreakdown.map((entry) => `${entry.rate} ¥${entry.amount}`).join(" / "),
                            })}
                          </span>
                        )}
                        {def.key === "registrationNumber" && (
                          <>
                            <span className={"invoice-reg-badge reg-" + (registration?.status || "empty")}>
                              {registration?.status === "valid"
                                ? t("registrationValid")
                                : registration?.status === "invalid"
                                  ? t("registrationInvalid")
                                  : t("registrationEmpty")}
                            </span>
                            <span className="invoice-reg-note">{t("registrationNtaNote")}</span>
                          </>
                        )}
                        <span className="invoice-field-conf"></span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="invoice-detail-rows">
                <div className="invoice-detail-rows-head">
                  <h4><Table2 size={14} /> {t("detailRows")}</h4>
                  <button className="btn-secondary" onClick={() => onDetailRowAdd(current.id)}>
                    <Plus size={14} /> {t("detailAddRow")}
                  </button>
                </div>
                {current.detailRows && current.detailRows.length > 0 ? (
                  <>
                    <div className="invoice-detail-rows-table">
                    <div className="invoice-detail-rows-row head">
                      <span>{t("detailItemName")}</span>
                      <span>{t("detailQuantity")}</span>
                      <span>{t("detailUnitPrice")}</span>
                      <span>{t("detailAmount")}</span>
                      <span>{t("taxRate")}</span>
                      <span></span>
                    </div>
                    {current.detailRows.map((row, index) => (
                      <div key={index} className="invoice-detail-rows-row">
                        <input
                          value={row.itemName}
                          onChange={(e) => onDetailRowChange(current.id, index, "itemName", e.target.value)}
                          aria-label={t("detailItemName")}
                        />
                        <input
                          value={row.quantity}
                          onChange={(e) => onDetailRowChange(current.id, index, "quantity", e.target.value)}
                          aria-label={t("detailQuantity")}
                          inputMode="numeric"
                        />
                        <input
                          value={row.unitPrice}
                          onChange={(e) => onDetailRowChange(current.id, index, "unitPrice", e.target.value)}
                          aria-label={t("detailUnitPrice")}
                          inputMode="decimal"
                        />
                        <input
                          value={row.amount}
                          onChange={(e) => onDetailRowChange(current.id, index, "amount", e.target.value)}
                          aria-label={t("detailAmount")}
                          inputMode="decimal"
                        />
                        <select
                          value={row.taxRate || "10%"}
                          onChange={(e) => onDetailRowChange(current.id, index, "taxRate", e.target.value)}
                          aria-label={t("taxRate")}
                        >
                          <option value="10%">10%</option>
                          <option value="8%">8%</option>
                          <option value="0%">0%</option>
                          <option value="非課税">非課税</option>
                        </select>
                        <button
                          className="invoice-detail-rows-remove"
                          onClick={() => onDetailRowRemove(current.id, index)}
                          aria-label={t("detailRemoveRow")}
                          title={t("detailRemoveRow")}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="invoice-export-note">{t("detailRowsNote")}</p>
                  {(() => {
                    const sum = current.detailRows.reduce((acc, row) => acc + (Number(String(row.amount || "").replace(/,/g, "")) || 0), 0);
                    const total = Number(String(current.fields.total || current.fields.amount || "").replace(/,/g, "")) || 0;
                    if (!sum || !total || Math.abs(sum - total) <= 1 || Math.abs(sum - total) / total <= 0.01) return null;
                    return (
                      <p className="invoice-detail-sum-mismatch">
                        <AlertTriangle size={14} />
                        {t("detailSumMismatch", { sum: sum.toLocaleString("ja-JP"), total: total.toLocaleString("ja-JP") })}
                      </p>
                    );
                  })()}
                  </>
                ) : (
                  <p className="invoice-empty">{t("detailEmpty")}</p>
                )}
              </div>

              <details className="invoice-batch-apply">
                <summary>{t("batchApplyTitle")}</summary>
                <div className="invoice-batch-apply-row">
                  <label>
                    <span>{t("batchApplyField")}</span>
                    <select value={batchField} onChange={(e) => { setBatchField(e.target.value as InvoiceFieldKey | ""); setBatchValue(""); }}>
                      <option value="">{t("batchApplySelect")}</option>
                      {visibleFields
                        .filter((def) => def.key !== "docType" && def.key !== "direction")
                        .map((def) => (
                          <option key={def.key} value={def.key}>{t(def.label)}</option>
                        ))}
                    </select>
                  </label>
                  <label>
                    <span>{t("batchApplyValue")}</span>
                    <input
                      value={batchValue}
                      onChange={(e) => setBatchValue(e.target.value)}
                      placeholder={t("batchApplyValuePlaceholder")}
                      list={batchField === "category" ? "invoice-category-options" : undefined}
                    />
                  </label>
                  <button
                    className="btn-secondary"
                    disabled={!batchField || !batchValue.trim() || !items.some((item) => item.status === "review")}
                    onClick={() => {
                      if (!batchField) return;
                      onBatchApply(batchField, batchValue.trim());
                    }}
                  >
                    {t("batchApplyRun")}
                  </button>
                </div>
                <p className="invoice-export-note">{t("batchApplyNote")}</p>
              </details>
            </>
          ) : (
            <p className="invoice-empty">{t("noItems")}</p>
          )}
        </div>
      </div>
    </section>
  );
}


export default memo(ReviewPanel);
