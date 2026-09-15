import { memo, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, Check, CheckCheck, CheckCircle2, ChevronLeft, ChevronRight, FileUp, Plus, RotateCcw, RotateCw, Table2, Trash2 } from "lucide-react";
import { requiredFieldKeys } from "../../lib/invoice/extractors";
import { validateRegistrationNumber } from "../../lib/invoice/validators";
import { validateInvoice } from "../../lib/invoice/fieldValidation";
import { itemQualityStats } from "../../lib/invoice/ledger";
import type { DuplicateMatch } from "../../lib/invoice/ledger";
import { FIELD_LABELS } from "../../lib/invoice/fieldLabels";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import type { InvoiceDetailRow, InvoiceDocType, InvoiceFieldKey, InvoiceItem, InvoiceItemStatus } from "../../lib/invoice/types";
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
  if (value >= threshold) return "high";
  if (value >= threshold - 25) return "medium";
  return "low";
}

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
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
  onRevert: (itemId: string) => void;
  onConfirmAll: () => void;
  onRetry: (itemId: string) => void;
  onReplaceFile: (itemId: string, file: File) => void;
}

function ReviewPanel({
  t,
  items,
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
  onRevert,
  onConfirmAll,
  onRetry,
  onReplaceFile,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<"all" | InvoiceItemStatus>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(200);
  const [batchField, setBatchField] = useState<InvoiceFieldKey | "">("");
  const [batchValue, setBatchValue] = useState("");
  const current = items[activeIndex] || null;
  const currentQuality = current ? itemQualityStats(current.confidence) : { avg: 0, lowCount: 0 };
  const currentLowQuality = currentQuality.avg > 0 && currentQuality.avg < 75;
  const currentValidation = useMemo(
    () => (current ? validateInvoice(current.fields, current.confidence) : null),
    [current]
  );
  const required = current ? requiredFieldKeys(current.fields.docType) : [];
  const visibleFields = current
    ? fieldsFor(current.fields.docType).filter((def) => !lowOnly || (current.confidence[def.key] ?? 0) < threshold)
    : [];
  const visibleItems = statusFilter === "all" ? items : items.filter((item) => item.status === statusFilter);

  const handleKey = (e: React.KeyboardEvent) => {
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
                selected.forEach((id) => onConfirm(id));
                setSelected(new Set());
              }}
            >
              <CheckCheck size={14} /> {t("bulkConfirm")}
            </button>
            <button className="btn-secondary" onClick={() => setSelected(new Set())}>{t("bulkClear")}</button>
          </div>
        )}
        <span className="invoice-keyboard-hint">{t("keyboardHint")}</span>
      </div>

      <div className="invoice-review-grid">
        <div className="invoice-item-list">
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
            const lowQuality = itemQuality.avg > 0 && itemQuality.avg < 75;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                className={"invoice-item-row " + (index === activeIndex ? "active" : "") + (item.status === "error" ? " error" : "")}
                onClick={() => onSelect(index)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(index);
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
                {lowQuality && (
                  <span className="invoice-quality-badge" title={t("lowQualityHint")}>
                    {t("lowQuality")}
                  </span>
                )}
                {item.qualityHint && (
                  <span className="invoice-quality-badge" title={item.qualityHint}>
                    {t("lowQuality")}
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
                  {duplicates[current.id]?.length ? (
                    <span className="invoice-duplicate-note">
                      {t("duplicate")}:{" "}
                      {duplicates[current.id]
                        .map((match) => (match.reason === "number" ? t("duplicateNumber") : t("duplicateAmount")))
                        .join(" / ")}
                    </span>
                  ) : null}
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
                  {currentLowQuality && (
                    <span className="invoice-quality-note">{t("lowQualityHint")}</span>
                  )}
                </div>
                <div className="invoice-detail-actions">
                  <button className="btn-secondary" onClick={() => onSelect(Math.max(0, activeIndex - 1))} disabled={activeIndex === 0}>
                    <ChevronLeft size={14} /> {t("previous")}
                  </button>
                  <button className="btn-secondary" onClick={() => onSelect(Math.min(items.length - 1, activeIndex + 1))} disabled={activeIndex >= items.length - 1}>
                    {t("next")} <ChevronRight size={14} />
                  </button>
                  <button onClick={() => onConfirm(current.id)} disabled={current.status === "confirmed"}>
                    <Check size={14} /> {current.status === "confirmed" ? t("confirmed") : t("confirm")}
                  </button>
                  {current.status === "confirmed" && (
                    <button className="btn-secondary" onClick={() => onRevert(current.id)} title={t("revertHint")}>
                      <RotateCcw size={14} /> {t("revert")}
                    </button>
                  )}
                </div>
              </div>

              {currentValidation && (
                <div className={"invoice-validation" + (currentValidation.ok ? " ok" : " ng")}>
                  {currentValidation.ok ? (
                    <span className="invoice-validation-ok"><CheckCircle2 size={13} /> {t("validationPassed")}</span>
                  ) : (
                    <ul>
                      {currentValidation.issues.slice(0, 4).map((issue, idx) => (
                        <li key={idx} className={issue.level}>
                          {issue.level === "error" ? <AlertCircle size={11} /> : <AlertTriangle size={11} />} {issue.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="invoice-detail-grid">
                <div className="invoice-preview">
                  {current.fileType === "pdf" && current.previewDataUrl ? (
                    <object data={current.previewDataUrl} type="application/pdf" aria-label={current.fileName}>
                      <p>{current.fileName}</p>
                    </object>
                  ) : current.previewDataUrl ? (
                    <img src={current.previewDataUrl} alt={current.fileName} />
                  ) : (
                    <p className="invoice-empty">{current.fileName}</p>
                  )}
                  {current.ocrText && (
                    <details>
                      <summary>{t("ocrText")}</summary>
                      <pre>{current.ocrText.slice(0, 4000)}</pre>
                    </details>
                  )}
                  {current.status === "error" && (
                    <label className="invoice-replace-file">
                      <FileUp size={13} />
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
                      <label key={def.key} className={"invoice-field " + confidenceClass(conf, threshold) + (missing ? " missing" : "")}>
                        <span className="invoice-field-label">
                          {t(def.label)}
                          {isRequired && <em>{t("required")}</em>}
                          <small>{t("confidence")}: {Math.round(conf)}</small>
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
                    <Plus size={13} /> {t("detailAddRow")}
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
                          <Trash2 size={13} />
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
                        <AlertTriangle size={13} />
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
