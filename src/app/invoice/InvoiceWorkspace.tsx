import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bell, BookOpen, Building2, Check, CheckCheck, CheckCircle2, CircleDollarSign, Clock, CloudUpload, Cpu, DatabaseBackup, Download, FileUp, HelpCircle, PackageCheck, ScanLine, Server, ShieldCheck, Sparkles, Table2, Tags, Upload, UserRound, Wand2, Wrench, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useBilling } from "../../components/BillingContext";
import { useToast } from "../../components/useToast";
import { DEMO_PRO_ENABLED } from "../../config/billing";
import { htmlToPdfBlob, ocrFileDetailed, pdfPageToImageDataUrl } from "../../utils/converters";
import { translate } from "../../lib/invoice/i18n";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import { confirmGate } from "../../lib/invoice/fieldValidation";
import {
  buildFingerprint,
  EMPTY_INVOICE_FIELDS,
  extractDetailRows,
  extractFields,
  extractTaxBreakdown,
  matchTemplate,
  reconcileAmounts,
  requiredFieldKeys,
  type TemplateMatchReason,
} from "../../lib/invoice/extractors";
import {
  clearMetadataQueue,
  consumeInvoiceUsage,
  DEFAULT_CLIENT_ID,
  getMetadataConsent,
  getMetadataSentCount,
  INVOICE_FREE_MONTHLY_LIMIT,
  isMonthLocked,
  loadInvoiceUsage,
  loadLockedMonths,
  saveLockedMonths,
  setMetadataConsent as storeMetadataConsent,
  setMetadataSentCount as storeMetadataSentCount,
  uid,
} from "../../lib/invoice/localDb";
import type { CorrectionLogEntry } from "../../lib/invoice/localDb";

// Debounce IndexedDB persistence so burst updates (e.g. batch OCR) coalesce
// into a single write; flushes the latest value on unmount.
function useDebouncedPersist<T>(dataReady: boolean, value: T, persist: (value: T) => void, delay = 400): void {
  const valueRef = useRef(value);
  valueRef.current = value;
  const dataReadyRef = useRef(dataReady);
  dataReadyRef.current = dataReady;
  useEffect(() => {
    if (!dataReady) return;
    const timer = window.setTimeout(() => persist(valueRef.current), delay);
    return () => window.clearTimeout(timer);
  }, [dataReady, value, persist, delay]);
  useEffect(() => () => {
    if (dataReadyRef.current) persist(valueRef.current);
  }, [persist]);
}
import {
  clearInvoiceDatabase,
  loadCorrectionsAsync,
  loadInvoiceBatchesAsync,
  loadInvoiceClientsAsync,
  loadInvoiceItemsAsync,
  loadInvoiceTemplatesAsync,
  loadIssuerMasterAsync,
  loadCustomCategoryMapAsync,
  saveCorrectionsAsync,
  saveInvoiceBatchesAsync,
  saveInvoiceClientsAsync,
  saveInvoiceItemsAsync,
  saveInvoiceTemplatesAsync,
  saveIssuerMasterAsync,
  saveCustomCategoryMapAsync,
} from "../../lib/invoice/localDbAsync";
import type {
  InvoiceBatch,
  InvoiceClient,
  InvoiceDetailRow,
  InvoiceDocType,
  InvoiceDuplicateReason,
  InvoiceFieldKey,
  InvoiceItem,
  InvoiceOcrEngine,
  InvoiceTemplate,
} from "../../lib/invoice/types";
import {
  exportInvoiceCsv,
  exportInvoiceExcel,
  exportInvoiceFreeeCsv,
  exportInvoiceKintoneCsv,
  exportInvoiceMoneyForwardCsv,
  exportInvoiceYayoiCsv,
} from "../../lib/invoice/exporters";
import { exportEbunshoPackage, exportMonthlyClosePdf } from "../../lib/invoice/ebunsho";
import { buildInvoiceSummary, invoiceSummaryCsv } from "../../lib/invoice/summary";
import {
  buildDuplicateMap,
  buildLedgerRows,
  ledgerCsv,
  ledgerCsvWithClient,
  mergeDuplicateItems,
  monthlyCloseCsv,
  resolveDuplicateDecision,
  TEMPLATE_HINT_FIELDS,
  unpaidScheduleCsv,
} from "../../lib/invoice/ledger.ts";
import type { LedgerRow, LedgerRowWithClient, UnpaidScheduleRow } from "../../lib/invoice/ledger";
import {
  applyIssuerProfile,
  deleteIssuerProfile,
  findIssuerProfile,
  upsertIssuerProfile,
} from "../../lib/invoice/issuerMaster.ts";
import type { IssuerProfile } from "../../lib/invoice/issuerMaster";
import {
  addCategoryForClient,
  mergeCategoryOptions,
  removeCategoryForClient,
} from "../../lib/invoice/categoryMaster.ts";
import type { CustomCategoryMap } from "../../lib/invoice/categoryMaster";
import {
  downloadBackupFile,
  parseBackup,
  sanitizeBackup,
  serializeBackup,
  type InvoiceBackup,
} from "../../lib/invoice/backup";
import {
  collectSourceDocumentBackups,
  sourceDocumentBackupToFile,
} from "../../lib/invoice/sourceFileArchive";
import { retentionStatus } from "../../lib/invoice/retention";
import {
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackup,
} from "../../lib/invoice/backupCrypto";
import {
  deleteSharedMetadata,
  flushMetadataQueue,
  queueMetadata,
} from "../../lib/invoice/metadata";
import {
  matchRegistrationNumbers,
  parseRegistrationList,
  type RegistrationLookupResult,
} from "../../lib/invoice/registrationLookup";
import { invoiceQuotaBlocked, invoiceQuotaMode } from "../../lib/invoice/quota";
import {
  invoiceBatchSizeLimit,
  isInvoiceFileSupported,
  isInvoiceFileWithinLimit,
} from "../../lib/invoice/upload";
import { DEFAULT_OCR_LANGS } from "../../lib/ocr";
import { getStoredInvoiceTokenBalance } from "../../lib/license";
import { saveAs } from "file-saver";
import { trackEvent } from "../../lib/analytics";
import InvoiceHeader from "../../components/invoice/InvoiceHeader";
import type { InvoiceT } from "../../components/invoice/InvoiceHeader";
import UploadPanel from "../../components/invoice/UploadPanel";
import ReviewPanel from "../../components/invoice/ReviewPanel";
import InvoicePrintSheet from "../../components/invoice/InvoicePrintSheet";
import TemplatePanel from "../../components/invoice/TemplatePanel";
import ExportPanel from "../../components/invoice/ExportPanel";
import LedgerPanel from "../../components/invoice/LedgerPanel";
import PaymentReconcile from "../../components/invoice/PaymentReconcile";
import { useDataSafety } from "../../components/DataSafetyContext";
import SyncModal from "../../components/SyncModal";
import ApiSyncModal from "../../components/ApiSyncModal";
import AiSettingsModal from "../../components/AiSettingsModal";
import AccountMasterModal from "../../components/AccountMasterModal";
import JournalPreviewModal from "../../components/JournalPreviewModal";
import AiReportModal from "../../components/AiReportModal";
import { syncCustomerFromIssuer } from "../../lib/customers";
import CustomerMasterModal from "../../components/CustomerMasterModal";
import OcrSettingsModal from "../../components/OcrSettingsModal";
import DocumentValidationModal from "../../components/DocumentValidationModal";
import AiJournalAssistant from "../../components/AiJournalAssistant";
import { cloudAiExtract, loadAiConfig, type AiConfig } from "../../lib/cloudAi";
import { backupDue } from "../../lib/backupAll";
import {
  stampItems,
  exportAuditCsv,
  verifyAuditIntegrity,
  auditRecordOf,
  hydrateAuditRecord,
  applyAuditRecord,
  prepareLoadedAuditItem,
  type AuditRecordMap,
} from "../../lib/invoice/auditTrail";
import { getLearnedFields, LEARNABLE_FIELDS, recordFieldValue } from "../../lib/invoice/fieldLearning";
import { hashFileSha256 } from "../../lib/invoice/fileHash";
import {
  clearSourceFilesAsync,
  deleteSourceFilesAsync,
  loadSourceFilesAsync,
  saveSourceFileAsync,
} from "../../lib/invoice/sourceFileStore";
import { liveItems, markDeleted, markRestored, trashedItems } from "../../lib/invoice/lifecycle";
import { buildAuditReportHtml } from "../../lib/invoice/auditReport";
import {
  correctionRate,
  correctionsPerDocument,
  currentMonthStats,
  estimateHoursSaved,
  importSuccessRate,
  loadUsageStats,
  recordImportUsage,
  recordUsage,
  reverseImportUsage,
} from "../../lib/invoice/usageStats";
import { markNotified, notificationsEnabled, notify, requestNotifications, shouldNotify } from "../../lib/notifier";
import ClientPanel from "../../components/invoice/ClientPanel";
import type { ClientDraft } from "../../components/invoice/ClientPanel";
import RecycleBin from "../../components/RecycleBin";
import CompliancePanel from "../../components/invoice/CompliancePanel";
import ImportPanel from "../../components/invoice/ImportPanel";
import { inspectImportUndo } from "../../lib/invoice/importers";
import type {
  ImportApplySummary,
  ImportUndoHandle,
  ImportUndoResult,
  ImportedItem,
} from "../../lib/invoice/importers";
import OperatorSettingsModal from "../../components/invoice/OperatorSettingsModal";
import AuditTimelineModal from "../../components/invoice/AuditTimelineModal";
import AuditEvidenceModal from "../../components/invoice/AuditEvidenceModal";
import {
  OPERATOR_ROLE_LABELS,
  canPerformAction,
  loadOperatorProfile,
  operatorLabel,
  type OperatorProfile,
} from "../../lib/invoice/operator";
import { isPaddleModelReady } from "../../lib/ocrSettings";
import {
  createAuditEvidencePackage,
  selectAuditEvidenceCorrections,
  selectAuditEvidenceItems,
} from "../../lib/invoice/auditEvidencePackage";

interface ProcessOneOptions {
  engine?: InvoiceOcrEngine;
  preserveOnFailure?: boolean;
}

type RetryResult = "ok" | "blocked" | "failed";

function emptyConfidence(): Record<InvoiceFieldKey, number> {
  return Object.fromEntries(
    Object.keys(EMPTY_INVOICE_FIELDS).map((key) => [key, 0])
  ) as Record<InvoiceFieldKey, number>;
}

function rememberConfirmedItemFields(item: InvoiceItem): void {
  const issuer = item.fields.issuer.trim();
  if (!issuer) return;
  for (const field of LEARNABLE_FIELDS) {
    recordFieldValue(item.clientId || "", issuer, field, item.fields[field]);
  }
}

export default function InvoiceWorkspace() {
  const { openDataSafety } = useDataSafety();
  const { isPro, isTrial, invoicePlan, invoiceTokenBalance, consumeInvoiceToken, openUpgrade, activatePro, fileSizeMB } = useBilling();
  const { toast } = useToast();
  const t: InvoiceT = useCallback((key: InvoiceI18nKey, vars?: Record<string, string | number>) => {
    return translate("ja", key, vars);
  }, []);

  const [clients, setClients] = useState<InvoiceClient[]>([]);
  const [activeClientId, setActiveClientId] = useState(DEFAULT_CLIENT_ID);
  const [batches, setBatches] = useState<InvoiceBatch[]>([]);
  const [activeBatchId, setActiveBatchId] = useState("");
  const [batchName, setBatchName] = useState("");
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [templates, setTemplates] = useState<InvoiceTemplate[]>([]);
  const [corrections, setCorrections] = useState<CorrectionLogEntry[]>([]);
  const [issuerMaster, setIssuerMaster] = useState<IssuerProfile[]>([]);
  const [customCategoryMap, setCustomCategoryMap] = useState<CustomCategoryMap>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [dataReady, setDataReady] = useState(false);

  // 撮影からのショートカット: ホームの「領収書を撮影」から来た場合、
  // 準備ができたらカメラ入力を自動で開く。
  useEffect(() => {
    if (!dataReady) return;
    let openCamera = false;
    try {
      openCamera = sessionStorage.getItem("ft-open-camera") === "1";
      if (openCamera) sessionStorage.removeItem("ft-open-camera");
    } catch {}
    if (!openCamera) return;
    const timer = window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(".invoice-camera input");
      input?.click();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [dataReady]);
  const [processing, setProcessing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [threshold, setThreshold] = useState(85);
  const [lowOnly, setLowOnly] = useState(false);
  const [matchScores, setMatchScores] = useState<Record<string, number>>({});
  const [lockedMonths, setLockedMonths] = useState<Record<string, string[]>>(() => loadLockedMonths());
  const [metadataConsent, setMetadataConsent] = useState(() => getMetadataConsent());
  const [metadataSentCount, setMetadataSentCount] = useState(() => getMetadataSentCount());
  const [exporting, setExporting] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [recycleOpen, setRecycleOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [apiSyncOpen, setApiSyncOpen] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [accountMasterOpen, setAccountMasterOpen] = useState(false);
  const [customerMasterOpen, setCustomerMasterOpen] = useState(false);
  const [ocrSettingsOpen, setOcrSettingsOpen] = useState(false);
  const [operatorSettingsOpen, setOperatorSettingsOpen] = useState(false);
  const [auditTimelineOpen, setAuditTimelineOpen] = useState(false);
  const [auditEvidenceOpen, setAuditEvidenceOpen] = useState(false);
  const [validationOpen, setValidationOpen] = useState(false);
  const [journalPreviewOpen, setJournalPreviewOpen] = useState(false);
  const [aiReportOpen, setAiReportOpen] = useState(false);
  const [aiReportPrompt, setAiReportPrompt] = useState("");
  const [aiJournalOpen, setAiJournalOpen] = useState(false);
  const aiConfigRef = useRef<AiConfig | null>(loadAiConfig());
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(aiConfigRef.current);
  const [backupRemindDismissed, setBackupRemindDismissed] = useState(false);
  const [registrationMatches, setRegistrationMatches] = useState<RegistrationLookupResult | null>(null);
  const [registrationLookupBusy, setRegistrationLookupBusy] = useState(false);
  const [matchReasons, setMatchReasons] = useState<Record<string, TemplateMatchReason[]>>({});
  const [closestScores, setClosestScores] = useState<Record<string, number>>({});
  const [printJob, setPrintJob] = useState<{ item: InvoiceItem; printedAt: string } | null>(null);

  const fileMapRef = useRef(new Map<string, File>());
  const lastImportRef = useRef<{
    handle: ImportUndoHandle;
    baseline: InvoiceItem[];
    summary: ImportApplySummary;
  } | null>(null);
  const pausedRef = useRef(false);
  const templatesRef = useRef(templates);
  const issuerMasterRef = useRef(issuerMaster);
  // ストレージへ書き出した監査メタデータの控え（state への書き戻しとチェーン継続に使う）。
  const auditRecordsRef = useRef<AuditRecordMap>(new Map());
  // 確定・差し戻し・入金などの意味付け。次の永続化で監査イベントの op として記録する。
  const pendingAuditOpsRef = useRef(new Map<string, string>());
  // 内容が変わらない操作（出力・印刷など）も、明示された場合だけ強制追記する。
  const forcedAuditOpsRef = useRef(new Set<string>());
  // 操作者（入力者）。監査イベントの operator として記録する。
  const [operatorProfile, setOperatorProfile] = useState<OperatorProfile | null>(() => loadOperatorProfile());
  const operatorRef = useRef<OperatorProfile | null>(operatorProfile);

  const applyOperatorProfile = useCallback((profile: OperatorProfile | null) => {
    operatorRef.current = profile;
    setOperatorProfile(profile);
  }, []);

  // 破壊的・不可逆な操作の権限チェック（端末内の運用ルール。認証ではない）。
  const requireAdmin = useCallback(
    (action: "purge" | "clear-all" | "backup-restore"): boolean => {
      const current = operatorRef.current;
      if (canPerformAction(current, action)) return true;
      toast(
        "error",
        t("operatorRequireAdmin", { role: OPERATOR_ROLE_LABELS[current?.role || "staff"] })
      );
      return false;
    },
    [t, toast]
  );

  const scheduleMetadataCountRefresh = useCallback(() => {
    window.setTimeout(() => {
      const count = getMetadataSentCount();
      storeMetadataSentCount(count);
      setMetadataSentCount(count);
    }, 800);
  }, []);

  const activeClient = clients.find((client) => client.id === activeClientId);
  const multiClientAllowed = isPro || isTrial || invoicePlan === "invoice_pro";
  const activeBatch = batches.find((batch) => batch.id === activeBatchId);
  const clientBatches = useMemo(
    () => batches.filter((batch) => batch.clientId === activeClientId),
    [batches, activeClientId]
  );
  const clientItems = useMemo(
    () => liveItems(items).filter((item) =>
      item.clientId === activeClientId && (!activeBatchId || item.batchId === activeBatchId)
    ),
    [activeBatchId, activeClientId, items]
  );
  const clientAllItems = useMemo(
    () => liveItems(items).filter((item) => item.clientId === activeClientId),
    [activeClientId, items]
  );
  const trashEntries = useMemo(
    () => trashedItems(items)
      .filter((item) => item.clientId === activeClientId)
      .map((item) => ({
        id: item.id,
        label: item.fileName,
        sub: `${item.fields.issuer || "-"} / ${item.fields.issueDate || "-"} / ${(item.deletedAt || "").slice(0, 10)}`,
      })),
    [activeClientId, items]
  );
  const duplicateMap = useMemo(
    () => buildDuplicateMap(clientAllItems),
    [clientAllItems]
  );
  const clientTemplates = useMemo(
    () => templates.filter((template) => template.clientId === activeClientId),
    [activeClientId, templates]
  );
  const clientCorrections = useMemo(
    () => corrections.filter((entry) => entry.clientId === activeClientId),
    [activeClientId, corrections]
  );
  const clientIssuerMaster = useMemo(
    () => issuerMaster.filter((profile) => profile.clientId === activeClientId),
    [activeClientId, issuerMaster]
  );
  const clientCustomCategories = useMemo(
    () => customCategoryMap[activeClientId] || [],
    [activeClientId, customCategoryMap]
  );
  const categoryOptions = useMemo(() => {
    const options = new Set<string>(mergeCategoryOptions(clientCustomCategories));
    for (const profile of clientIssuerMaster) {
      if (profile.category) options.add(profile.category);
    }
    for (const item of clientAllItems) {
      if (item.fields.category) options.add(item.fields.category);
    }
    return Array.from(options).sort((a, b) => a.localeCompare(b, "ja"));
  }, [clientAllItems, clientCustomCategories, clientIssuerMaster]);
  const batchCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      if (item.deletedAt) continue;
      if (item.batchId) counts[item.batchId] = (counts[item.batchId] || 0) + 1;
    }
    return counts;
  }, [items]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      loadInvoiceItemsAsync(),
      loadInvoiceBatchesAsync(),
      loadInvoiceTemplatesAsync(),
      loadInvoiceClientsAsync(),
      loadCorrectionsAsync(),
      loadIssuerMasterAsync(),
      loadCustomCategoryMapAsync(),
    ]).then(async ([loadedItems, loadedBatches, loadedTemplates, loadedClients, loadedCorrections, loadedIssuerMaster, loadedCustomCategories]) => {
      if (cancelled) return;
      const sourceFiles = await loadSourceFilesAsync(
        loadedItems.map((item) => item.id)
      ).catch((err) => {
        console.error("source file load failed", err);
        return new Map<string, File>();
      });
      if (cancelled) return;
      fileMapRef.current.clear();
      for (const [itemId, file] of sourceFiles) fileMapRef.current.set(itemId, file);
      const restoredItems = await Promise.all(loadedItems.map(async (item) => {
        const file = sourceFiles.get(item.id);
        const restored = file && !item.deletedAt
          ? {
              ...item,
              previewDataUrl: URL.createObjectURL(file),
              sourceFileSize: file.size,
              sourceFileMime: file.type || item.sourceFileMime,
            }
          : item.previewDataUrl?.startsWith("blob:")
            ? { ...item, previewDataUrl: undefined }
            : item;
        return prepareLoadedAuditItem(restored);
      }));
      setItems(restoredItems);
      setBatches(loadedBatches);
      setTemplates(loadedTemplates);
      setClients(loadedClients);
      setCorrections(loadedCorrections);
      setIssuerMaster(loadedIssuerMaster);
      setCustomCategoryMap(loadedCustomCategories);
      setActiveClientId(loadedClients[0]?.id || DEFAULT_CLIENT_ID);
      setDataReady(true);
    }).catch((err) => {
      console.error("invoice data load failed", err);
      if (cancelled) return;
      setDataReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useDebouncedPersist(dataReady, templates, (next) => void saveInvoiceTemplatesAsync(next));
  useDebouncedPersist(dataReady, issuerMaster, (next) => void saveIssuerMasterAsync(next));
  useDebouncedPersist(dataReady, customCategoryMap, (next) => void saveCustomCategoryMapAsync(next));

  useEffect(() => {
    templatesRef.current = templates;
    issuerMasterRef.current = issuerMaster;
  }, [templates, issuerMaster]);

  const loadSampleData = useCallback(() => {
    const now = new Date().toISOString();
    const clientId = "sample";
    const client: InvoiceClient = {
      id: clientId,
      name: "サンプル商事",
      industry: "小売業",
      accountingSoftware: "freee",
      defaultExportFormat: "freee",
      createdAt: now,
      updatedAt: now,
    };
    const batchId = "sample-batch";
    const batch: InvoiceBatch = {
      id: batchId,
      clientId,
      name: "サンプル：8月分",
      status: "done",
      createdAt: now,
      updatedAt: now,
      itemIds: ["sample-1", "sample-2", "sample-3"],
    };
    const mk = (id: string, issuer: string, docType: InvoiceDocType, issueDate: string, total: string, category: string): InvoiceItem => ({
      id,
      batchId,
      clientId,
      fileName: `${issuer} ${issueDate}.png`,
      fileType: "image",
      status: "confirmed",
      ocrText: `${issuer}\n${issueDate}\n合計 ${total}`,
      fields: {
        ...EMPTY_INVOICE_FIELDS,
        docType,
        issuer,
        issueDate,
        total,
        category,
      },
      confidence: {} as Record<InvoiceFieldKey, number>,
      paymentStatus: "unpaid",
    });
    const sampleItems: InvoiceItem[] = [
      mk("sample-1", "株式会社青山商店", "invoice", "2026-08-01", "55000", "売上高"),
      mk("sample-2", "株式会社青山商店", "receipt", "2026-08-05", "1280", "消耗品費"),
      mk("sample-3", "株式会社白川運輸", "invoice", "2026-08-12", "33000", "外注費"),
    ];
    setClients([client]);
    setBatches([batch]);
    setItems(sampleItems);
    setActiveClientId(clientId);
    setActiveBatchId(batchId);
    void saveInvoiceClientsAsync([client]);
    void saveInvoiceBatchesAsync([batch]);
    void saveInvoiceItemsAsync(sampleItems);
    toast("success", t("sampleLoaded"));
    trackEvent("invoice_sample_loaded");
  }, [t, toast]);

  const removeSampleData = useCallback(() => {
    setClients([]);
    setBatches([]);
    setItems([]);
    setActiveClientId(DEFAULT_CLIENT_ID);
    setActiveBatchId("");
    void saveInvoiceClientsAsync([]);
    void saveInvoiceBatchesAsync([]);
    void saveInvoiceItemsAsync([]);
    toast("success", t("sampleRemoved"));
  }, [t, toast]);

  // 意味付けしたい操作の直前に呼ぶ。次の永続化で該当アイテムの監査イベントに op が入る。
  const markAuditOp = useCallback((ids: string | string[], op: string, force = false) => {
    const list = Array.isArray(ids) ? ids : [ids];
    for (const id of list) {
      pendingAuditOpsRef.current.set(id, op);
      if (force) forcedAuditOpsRef.current.add(id);
      else forcedAuditOpsRef.current.delete(id);
    }
  }, []);

  // 出力に成功した文書へ、内容変更なしの監査イベントを追記する。
  // state を一度だけ差し替えて既存の debounce / バックアップ処理に載せる。
  const queueForcedAudit = useCallback((ids: string[], op: string) => {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return;
    markAuditOp(list, op, true);
    const target = new Set(list);
    setItems((prev) => prev.map((item) => (target.has(item.id) ? { ...item } : item)));
  }, [markAuditOp]);

  const printItem = useCallback((itemId: string) => {
    const item = clientItems.find((candidate) => candidate.id === itemId);
    if (!item) return;
    setPrintJob({ item, printedAt: new Date().toISOString() });
  }, [clientItems]);

  useEffect(() => {
    if (!printJob) return;
    const frame = window.requestAnimationFrame(() => {
      try {
        window.print();
        queueForcedAudit([printJob.item.id], "print");
        toast("success", t("printed"));
        trackEvent("invoice_print", { docType: printJob.item.fields.docType });
      } finally {
        setPrintJob(null);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printJob, queueForcedAudit, t, toast]);

  const persistItems = useCallback((next: InvoiceItem[]) => {
    // 1) 前回の監査チェーンを state 側へ引き継ぐ（未同期でも履歴を分断しない）。
    const hydrated = next.map((item) => hydrateAuditRecord(item, auditRecordsRef.current));
    const usedOps = new Map<string, string>();
    // ハッシュ計算が使えない環境（secure context 外など）でも保存自体は継続する。
    const stampedPromise = stampItems(hydrated, (item) => {
      const op = pendingAuditOpsRef.current.get(item.id);
      if (op) usedOps.set(item.id, op);
      return op;
    }, (item) => forcedAuditOpsRef.current.has(item.id), {
      operator: operatorLabel(operatorRef.current),
      operatorRole: operatorRef.current?.role,
    }).catch((err) => {
      console.error("audit stamp failed; saving without audit stamp", err);
      return null;
    });
    void stampedPromise
      .then(async (stampedResult) => {
        // スタンプに失敗した場合は監査情報を付けられないので、内容の差分にかかわらず保存する。
        const stampFailed = stampedResult === null;
        const stamped = stampedResult ?? hydrated;
        // 2) 生成された監査イベントを控えとして保持する。
        stamped.forEach((item) => {
          const record = auditRecordOf(item);
          if (record) auditRecordsRef.current.set(item.id, record);
        });
        // 削除済みアイテムの控えは破棄する。
        const liveIds = new Set(next.map((item) => item.id));
        for (const id of [...auditRecordsRef.current.keys()]) {
          if (!liveIds.has(id)) auditRecordsRef.current.delete(id);
        }
        // 3) 内容が変化した場合のみ書き込む（変更なしの再保存で履歴を増やさない）。
        const dirty = stampFailed || stamped.some((item, index) => item !== next[index]);
        if (dirty) await saveInvoiceItemsAsync(stamped);
        // 4) 監査メタデータを React 状態へ戻す。同期中に編集された行は内容不一致で除外される。
        setItems((prev) => {
          let changed = false;
          const merged = prev.map((item) => {
            const withAudit = applyAuditRecord(item, auditRecordsRef.current);
            if (withAudit !== item) changed = true;
            return withAudit;
          });
          return changed ? merged : prev;
        });
        // 5) 使用済みの意味付けを片付ける（処理中に上書きされた新しい op は残す）。
        for (const [id, op] of usedOps) {
          if (pendingAuditOpsRef.current.get(id) === op) pendingAuditOpsRef.current.delete(id);
          forcedAuditOpsRef.current.delete(id);
        }
      })
      .catch((err) => console.error("audit persist failed", err));
  }, []);

  useDebouncedPersist(dataReady, items, persistItems);
  useDebouncedPersist(dataReady, batches, (next) => void saveInvoiceBatchesAsync(next));
  useDebouncedPersist(dataReady, clients, (next) => void saveInvoiceClientsAsync(next));

  useEffect(() => {
    if (activeIndex >= clientItems.length) setActiveIndex(Math.max(0, clientItems.length - 1));
  }, [activeIndex, clientItems.length]);

  const createBatch = useCallback((name?: string, clientId = activeClientId): string => {
    const now = new Date().toISOString();
    const batch: InvoiceBatch = {
      id: uid("batch"),
      name: name?.trim() || `${now.slice(0, 10)} ${translate("ja", "batch")}`,
      clientId,
      status: "processing",
      createdAt: now,
      updatedAt: now,
      itemIds: [],
    };
    setBatches((prev) => [...prev, batch]);
    setActiveBatchId(batch.id);
    return batch.id;
  }, [activeClientId]);

  const selectClient = useCallback((id: string) => {
    setActiveClientId(id);
    setActiveBatchId("");
    setActiveIndex(0);
    setMatchScores({});
    setMatchReasons({});
    setClosestScores({});
  }, []);

  const selectBatch = useCallback((id: string) => {
    setActiveBatchId(id);
    setActiveIndex(0);
    setMatchScores({});
    setMatchReasons({});
    setClosestScores({});
  }, []);

  const createClient = useCallback((draft: ClientDraft) => {
    if (!multiClientAllowed && clients.length >= 1) {
      toast("error", t("multiClientPro"));
      openUpgrade();
      return;
    }
    const now = new Date().toISOString();
    const client: InvoiceClient = {
      id: uid("cli"),
      name: draft.name,
      industry: draft.industry,
      accountingSoftware: draft.accountingSoftware,
      defaultExportFormat: draft.defaultExportFormat,
      createdAt: now,
      updatedAt: now,
    };
    setClients((prev) => [...prev, client]);
    setActiveClientId(client.id);
    setActiveBatchId("");
    setActiveIndex(0);
    setMatchScores({});
    setMatchReasons({});
    setClosestScores({});
    toast("success", t("clientSaved"));
  }, [clients.length, multiClientAllowed, openUpgrade, t, toast]);

  const updateClient = useCallback((client: InvoiceClient, draft: ClientDraft) => {
    setClients((prev) => prev.map((entry) =>
      entry.id === client.id
        ? { ...entry, ...draft, updatedAt: new Date().toISOString() }
        : entry
    ));
    toast("success", t("clientSaved"));
  }, [t, toast]);

  const deleteClient = useCallback((id: string) => {
    if (clients.length <= 1) {
      toast("error", t("clientDeleteLast"));
      return;
    }
    setClients((prev) => prev.filter((client) => client.id !== id));
    // 顧客を削除しても取引記録は残す（監査チェーンを切らない）。ゴミ箱として保持する。
    const deletedIds = items.filter((item) => item.clientId === id && !item.deletedAt).map((item) => item.id);
    if (deletedIds.length) markAuditOp(deletedIds, "delete");
    setItems((prev) => markDeleted(prev, deletedIds, new Date().toISOString()));
    setBatches((prev) => prev.filter((batch) => batch.clientId !== id));
    setTemplates((prev) => prev.filter((template) => template.clientId !== id));
    const nextCorrections = corrections.filter((entry) => entry.clientId !== id);
    setCorrections(nextCorrections);
    void saveCorrectionsAsync(nextCorrections);
    const nextMaster = issuerMaster.filter((profile) => profile.clientId !== id);
    setIssuerMaster(nextMaster);
    void saveIssuerMasterAsync(nextMaster);
    setCustomCategoryMap((prev) => {
      const next = { ...prev };
      delete next[id];
      void saveCustomCategoryMapAsync(next);
      return next;
    });
    if (activeClientId === id) {
      const fallback = clients.find((client) => client.id !== id);
      setActiveClientId(fallback?.id || DEFAULT_CLIENT_ID);
    }
    setActiveBatchId("");
    setActiveIndex(0);
    setMatchScores({});
    setMatchReasons({});
    setClosestScores({});
    toast("success", t("clientDeleted"));
  }, [activeClientId, clients, corrections, issuerMaster, items, markAuditOp, t, toast]);

  const addFiles = useCallback(async (files: File[]) => {
    const supported = files.filter(isInvoiceFileSupported);
    if (!supported.length) {
      toast("error", t("invalidFileType"));
      return;
    }
    const limitBytes = fileSizeMB * 1024 * 1024;
    const tooLarge = supported.filter((file) => !isInvoiceFileWithinLimit(file, limitBytes));
    const acceptedFiles = supported.filter((file) => isInvoiceFileWithinLimit(file, limitBytes));
    if (tooLarge.length) {
      toast("error", t("fileTooLarge", { count: tooLarge.length, limit: fileSizeMB }));
    }
    if (!acceptedFiles.length) return;
    const invoiceUnlimited = isPro || isTrial || invoicePlan === "invoice_pro" || (invoicePlan === "invoice_tokens" && invoiceTokenBalance > 0);
    const maxBatch = invoiceBatchSizeLimit(invoiceUnlimited);
    const batchItemCount = activeBatchId && batches.some((batch) => batch.id === activeBatchId)
      ? items.filter((item) => item.batchId === activeBatchId && !item.deletedAt).length
      : 0;
    const room = Math.max(0, maxBatch - batchItemCount);
    const accepted = acceptedFiles.slice(0, room);
    if (!accepted.length) {
      toast("error", t("batchLimit", { count: maxBatch }));
      return;
    }
    if (accepted.length < supported.length) {
      toast("error", t("batchLimit", { count: maxBatch }));
    }
    const now = new Date().toISOString();
    const batchId = activeBatchId && batches.some((batch) => batch.id === activeBatchId)
      ? activeBatchId
      : createBatch(batchName, activeClientId);
    // 原票の同一性を後から検証できるよう、読み込み時に SHA-256 を算出して保持する。
    const hashes = await Promise.all(accepted.map((file) => hashFileSha256(file)));
    const created: InvoiceItem[] = accepted.map((file, index) => {
      const id = uid("inv");
      fileMapRef.current.set(id, file);
      return {
        id,
        batchId,
        clientId: activeClientId,
        fileName: file.name,
        fileType: file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? "pdf" : "image",
        status: "queued",
        ocrText: "",
        fields: { ...EMPTY_INVOICE_FIELDS },
        confidence: emptyConfidence(),
        previewDataUrl: URL.createObjectURL(file),
        sourceFileHash: hashes[index] || undefined,
        sourceFileSize: file.size,
        sourceFileMime: file.type || undefined,
      };
    });
    for (const item of created) {
      const file = fileMapRef.current.get(item.id);
      if (file) {
        void saveSourceFileAsync(item.id, file).catch((err) => {
          console.error("source file save failed", err);
        });
      }
    }
    setItems((prev) => [...prev, ...created]);
    setBatches((prev) => prev.map((batch) =>
      batch.id === batchId
        ? { ...batch, itemIds: [...batch.itemIds, ...created.map((item) => item.id)], status: "processing", updatedAt: now }
        : batch
    ));
    toast("success", t("fileCount", { count: created.length }));
  }, [activeBatchId, activeClientId, batchName, batches, createBatch, fileSizeMB, invoicePlan, invoiceTokenBalance, isPro, isTrial, items, t, toast]);

  const importCsvItems = useCallback((imported: ImportedItem[], summary: ImportApplySummary): ImportUndoHandle | null => {
    if (!imported.length || !activeClientId) return null;
    const now = new Date().toISOString();
    const reuseBatch = Boolean(activeBatchId && batches.some((batch) => batch.id === activeBatchId));
    const batchId = reuseBatch
      ? activeBatchId
      : createBatch(batchName, activeClientId);
    const created: InvoiceItem[] = imported.map((row) => ({
      id: uid("inv"),
      batchId,
      clientId: activeClientId,
      fileName: row.notes ? `CSV: ${row.issuer || "取引"} (${row.issueDate || ""})` : `CSV: ${row.issuer || "取引"}`,
      fileType: "image",
      status: "confirmed",
      ocrText: "",
      fields: {
        ...EMPTY_INVOICE_FIELDS,
        docType: row.docType,
        issuer: row.issuer,
        issueDate: row.issueDate,
        category: row.category,
        total: row.total,
        registrationNumber: row.registrationNumber || "",
        notes: row.notes || "",
      },
      confidence: emptyConfidence(),
      paymentStatus: "unpaid",
      createdAt: now,
    } as InvoiceItem));
    setItems((prev) => [...prev, ...created]);
    setBatches((prev) => prev.map((batch) =>
      batch.id === batchId
        ? { ...batch, itemIds: [...batch.itemIds, ...created.map((item) => item.id)], status: "done", updatedAt: now }
        : batch
    ));
    recordImportUsage(created.length, summary.skipped, summary.failed);
    recordUsage("processed", created.length);
    const handle: ImportUndoHandle = {
      token: uid("undo"),
      itemIds: created.map((item) => item.id),
      batchId,
      createdBatch: !reuseBatch,
      importedAt: now,
    };
    lastImportRef.current = { handle, baseline: created, summary };
    toast("success", t("importedCount", { count: created.length }));
    return handle;
  }, [activeBatchId, activeClientId, batchName, batches, createBatch, t, toast]);

  const undoImport = useCallback((handle: ImportUndoHandle): ImportUndoResult => {
    const snapshot = lastImportRef.current;
    if (!snapshot || snapshot.handle.token !== handle.token) {
      toast("error", t("importUndoUnavailable"));
      return { ok: false, reason: "unavailable" };
    }
    const check = inspectImportUndo(handle, snapshot.baseline, items, batches);
    if (!check.ok) {
      toast(
        "error",
        check.reason === "expired"
          ? t("importUndoExpired")
          : check.reason === "protected"
            ? t("importUndoProtected")
            : t("importUndoUnavailable")
      );
      return check;
    }

    const ids = new Set(handle.itemIds);
    const batch = batches.find((candidate) => candidate.id === handle.batchId);
    const remainingBatchIds = (batch?.itemIds || []).filter((id) => !ids.has(id));
    const dropBatch = Boolean(handle.createdBatch && batch && remainingBatchIds.length === 0);
    const remainingBatches = dropBatch
      ? batches.filter((candidate) => candidate.id !== handle.batchId)
      : batches.map((candidate) => candidate.id === handle.batchId
          ? { ...candidate, itemIds: remainingBatchIds, updatedAt: new Date().toISOString() }
          : candidate);

    setItems((prev) => prev.filter((item) => !ids.has(item.id)));
    setBatches(remainingBatches);
    if (dropBatch && activeBatchId === handle.batchId) setActiveBatchId("");
    lastImportRef.current = null;
    reverseImportUsage(
      snapshot.summary.imported,
      snapshot.summary.skipped,
      snapshot.summary.failed,
      snapshot.summary.imported,
      new Date(handle.importedAt)
    );
    toast("success", t("importUndoDone"));
    trackEvent("invoice_import_undo", { count: snapshot.summary.imported });
    return { ok: true };
  }, [activeBatchId, batches, items, t, toast]);

  const processOne = useCallback(async (itemId: string, options: ProcessOneOptions = {}): Promise<boolean> => {
    const file = fileMapRef.current.get(itemId);
    if (!file) {
      if (!options.preserveOnFailure) {
        setItems((prev) => prev.map((item) => item.id === itemId ? { ...item, status: "error", error: t("fileUnavailable") } : item));
      }
      return false;
    }
    setItems((prev) => prev.map((item) => item.id === itemId ? { ...item, status: "ocr", error: undefined } : item));
    try {
      const result = await ocrFileDetailed(file, DEFAULT_OCR_LANGS, (m) => {
        if (m.status === "recognizing text") {
          setProgress((prev) => ({ ...prev }));
        }
      }, { engine: options.engine });
      const qualityHint = result.quality
        ? result.quality.dark
          ? t("qualityHintDark")
          : result.quality.bright
            ? t("qualityHintBright")
            : result.quality.lowDetail
              ? t("qualityHintBlurry")
              : result.quality.lowConfidence
                ? t("qualityHintLowConfidence")
                : ""
        : "";
      const pageWidth = result.pageWidth || 1240;
      const pageHeight = result.pageHeight || 1754;
      const fingerprint = buildFingerprint(result.lines, pageWidth, pageHeight);
      const clientTemplates = templatesRef.current.filter((template) => template.clientId === activeClientId);
      const matchResult = matchTemplate(fingerprint, clientTemplates);
      const matched = matchResult.match;
      const extracted = extractFields(result.lines, pageWidth, pageHeight, matched?.template);
      if (aiConfigRef.current?.enabled) {
        try {
          const ai = await cloudAiExtract(file, aiConfigRef.current);
          if (ai.issuer) extracted.fields.issuer = ai.issuer;
          if (ai.date) extracted.fields.issueDate = ai.date;
          if (ai.amount) {
            extracted.fields.amount = String(ai.amount);
            extracted.fields.total = String(ai.amount);
          }
          if (ai.notes) extracted.fields.notes = ai.notes;
          for (const k of Object.keys(extracted.confidence)) {
            extracted.confidence[k as keyof typeof extracted.confidence] = Math.max(extracted.confidence[k as keyof typeof extracted.confidence], 0.97);
          }
        } catch (err) {
          console.warn("AI extract failed", err);
        }
      }
      const detailRows = extractDetailRows(result.lines);
      const taxBreakdown = extractTaxBreakdown(result.lines);
      if (detailRows.length) {
        const reconciled = reconcileAmounts(extracted.fields, detailRows);
        extracted.fields = reconciled.fields;
        for (const key of reconciled.corrected) {
          extracted.confidence[key] = Math.max(extracted.confidence[key], 95);
        }
      }
      const issuerProfile = findIssuerProfile(issuerMasterRef.current, extracted.fields.issuer, activeClientId);
      const appliedMaster = issuerProfile ? applyIssuerProfile(extracted.fields, issuerProfile) : null;
      const finalFields = appliedMaster?.fields ?? extracted.fields;
      if (finalFields.issuer) {
        syncCustomerFromIssuer(finalFields.issuer);
      }
      const masterConfidence = appliedMaster
        ? {
            ...extracted.confidence,
            ...Object.fromEntries(
              appliedMaster.applied.map((field) => [field, 96])
            ) as Record<InvoiceFieldKey, number>,
          }
        : extracted.confidence;
      setItems((prev) => prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status: "review",
              ocrText: result.text,
              fields: finalFields,
              confidence: masterConfidence,
              issuerMasterApplied: appliedMaster?.applied,
              templateId: matched?.template.id,
              fingerprint,
              previewDataUrl: result.previewDataUrl || item.previewDataUrl,
              sourcePositions: extracted.sourcePositions,
              error: undefined,
              qualityHint,
              ocrEngine: result.engine,
              detailRows: detailRows.length ? detailRows : undefined,
              taxBreakdown: taxBreakdown.length ? taxBreakdown : undefined,
            }
          : item
      ));
      setMatchReasons((prev) => ({ ...prev, [itemId]: matchResult.reasons }));
      setClosestScores((prev) => ({ ...prev, [itemId]: matchResult.closestScore }));
      if (matched) {
        setMatchScores((prev) => ({ ...prev, [itemId]: matched!.score }));
        setTemplates((prev) => prev.map((template) =>
          template.id === matched!.template.id
            ? { ...template, usageCount: (template.usageCount || 0) + 1, updatedAt: new Date().toISOString() }
            : template
        ));
      }
      if (getMetadataConsent()) {
        const industry = clients.find((client) => client.id === activeClientId)?.industry || "";
        queueMetadata({ fingerprint, industry: industry || undefined });
        scheduleMetadataCountRefresh();
      }
      return true;
    } catch (e: any) {
      setItems((prev) => prev.map((item) =>
        item.id === itemId
          ? options.preserveOnFailure
            ? { ...item, status: "review", error: undefined }
            : { ...item, status: "error", error: e.message || "OCR failed" }
          : item
      ));
      return false;
    }
  }, [activeClientId, clients, scheduleMetadataCountRefresh, t]);

  const monthOfItem = (item: InvoiceItem): string => (item.fields.issueDate || "").slice(0, 7);
  const itemLocked = useCallback(
    (item: InvoiceItem | undefined): boolean => !!item && isMonthLocked(lockedMonths, item.clientId, monthOfItem(item)),
    [lockedMonths]
  );

  const stats = useMemo(() => {
    const thisMonth = new Date().toISOString().slice(0, 7);
    const amountOf = (item: InvoiceItem) => Number(String(item.fields.total || item.fields.amount || "").replace(/,/g, "")) || 0;
    let processed = 0;
    let monthAmount = 0;
    let unpaid = 0;
    let pending = 0;
    for (const item of clientAllItems) {
      if (item.status === "confirmed") {
        processed++;
        if (monthOfItem(item) === thisMonth) monthAmount += amountOf(item);
        if (item.paymentStatus !== "paid") unpaid += amountOf(item);
      } else if (item.status === "review") {
        pending++;
      }
    }
    return { processed, monthAmount, unpaid, pending };
  }, [clientAllItems]);

  // マイルストーン: 累計処理件数が区切りを越えたら一度だけ祝う。
  const celebrateMilestone = useCallback((processedCount: number) => {
    const milestones = [10, 50, 100, 500, 1000];
    const reached = milestones.find((m) => processedCount >= m);
    if (!reached) return;
    try {
      const done = new Set<number>(JSON.parse(localStorage.getItem("ft-invoice-milestones") || "[]"));
      if (done.has(reached)) return;
      done.add(reached);
      localStorage.setItem("ft-invoice-milestones", JSON.stringify([...done]));
    } catch {
      return;
    }
    toast("success", t("milestoneToast", { count: reached }));
    trackEvent("invoice_milestone", { count: reached });
  }, [t, toast]);

  const runRetry = useCallback(async (itemId: string, options?: ProcessOneOptions): Promise<RetryResult> => {
    if (itemLocked(items.find((item) => item.id === itemId))) {
      toast("error", t("monthLockedError"));
      return "blocked";
    }
    const unlimited = isPro || isTrial || invoicePlan === "invoice_pro";
    const tokenPackEnabled = invoicePlan === "invoice_tokens";
    if (!unlimited) {
      const mode = invoiceQuotaMode(unlimited, tokenPackEnabled);
      const freeRemaining = INVOICE_FREE_MONTHLY_LIMIT - loadInvoiceUsage().count;
      if (invoiceQuotaBlocked(mode, freeRemaining, getStoredInvoiceTokenBalance())) {
        toast("error", tokenPackEnabled
          ? t("tokenPackUsed")
          : t("monthlyLimit", { count: INVOICE_FREE_MONTHLY_LIMIT }));
        openUpgrade();
        return "blocked";
      }
    }
    const ok = await processOne(itemId, options);
    if (ok && !unlimited) {
      if (tokenPackEnabled) {
        consumeInvoiceToken();
      } else {
        consumeInvoiceUsage();
      }
    }
    return ok ? "ok" : "failed";
  }, [consumeInvoiceToken, invoicePlan, isPro, isTrial, openUpgrade, processOne, t, toast, itemLocked, items]);

  const retryItem = useCallback(async (itemId: string) => {
    await runRetry(itemId);
  }, [runRetry]);

  const retryItemWithAccurateOcr = useCallback(async (itemId: string) => {
    if (!isPaddleModelReady()) {
      toast("info", t("ocrAccurateModelRequired"));
      setOcrSettingsOpen(true);
      return;
    }
    const result = await runRetry(itemId, { engine: "accurate", preserveOnFailure: true });
    if (result === "ok") toast("success", t("ocrAccurateRetryDone"));
    else if (result === "failed") toast("error", t("ocrAccurateRetryFailed"));
  }, [runRetry, t, toast]);

  const replaceItemFile = useCallback(async (itemId: string, file: File) => {
    if (!isInvoiceFileSupported(file)) {
      toast("error", t("invalidFileType"));
      return;
    }
    const limitBytes = fileSizeMB * 1024 * 1024;
    if (!isInvoiceFileWithinLimit(file, limitBytes)) {
      toast("error", t("fileTooLarge", { count: 1, limit: fileSizeMB }));
      return;
    }
    const sourceFileHash = await hashFileSha256(file);
    await saveSourceFileAsync(itemId, file).catch((err) => {
      console.error("source file replace failed", err);
    });
    fileMapRef.current.set(itemId, file);
    setItems((prev) => prev.map((item) => {
      if (item.id !== itemId) return item;
      if (item.previewDataUrl?.startsWith("blob:")) URL.revokeObjectURL(item.previewDataUrl);
      return {
        ...item,
        fileName: file.name,
        fileType: file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? "pdf" : "image",
        previewDataUrl: URL.createObjectURL(file),
        status: "queued",
        error: undefined,
        ocrText: "",
        fields: { ...EMPTY_INVOICE_FIELDS },
        confidence: emptyConfidence(),
        fingerprint: undefined,
        sourcePositions: undefined,
        templateId: undefined,
        sourceFileHash: sourceFileHash || undefined,
        sourceFileSize: file.size,
        sourceFileMime: file.type || undefined,
      };
    }));
    toast("success", t("fileReplaced"));
  }, [fileSizeMB, t, toast]);

  // 原票だけを後から補録する。既存の抽出結果・確認状態は変更しない。
  const attachSourceFile = useCallback(async (itemId: string, file: File) => {
    if (!isInvoiceFileSupported(file)) {
      toast("error", t("invalidFileType"));
      return;
    }
    const limitBytes = fileSizeMB * 1024 * 1024;
    if (!isInvoiceFileWithinLimit(file, limitBytes)) {
      toast("error", t("fileTooLarge", { count: 1, limit: fileSizeMB }));
      return;
    }
    const sourceFileHash = await hashFileSha256(file);
    if (!sourceFileHash) {
      toast("error", t("sourceHashUnavailable"));
      return;
    }
    try {
      await saveSourceFileAsync(itemId, file);
    } catch (err) {
      console.error("source file attach failed", err);
      toast("error", t("sourceFileSaveFailed"));
      return;
    }
    fileMapRef.current.set(itemId, file);
    markAuditOp(itemId, "attach-source", true);
    setItems((prev) => prev.map((item) => {
      if (item.id !== itemId) return item;
      if (item.previewDataUrl?.startsWith("blob:")) URL.revokeObjectURL(item.previewDataUrl);
      return {
        ...item,
        fileName: file.name,
        fileType: file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? "pdf" : "image",
        previewDataUrl: URL.createObjectURL(file),
        sourceFileHash,
        sourceFileSize: file.size,
        sourceFileMime: file.type || undefined,
      };
    }));
    toast("success", t("sourceAttached"));
  }, [fileSizeMB, markAuditOp, t, toast]);

  const renderPagePreview = useCallback(async (itemId: string, page: number): Promise<string | undefined> => {
    const file = fileMapRef.current.get(itemId);
    if (!file) return undefined;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) return undefined;
    return pdfPageToImageDataUrl(file, page);
  }, []);

  const processAll = useCallback(async () => {
    const unlimited = isPro || isTrial || invoicePlan === "invoice_pro";
    const tokenPackEnabled = invoicePlan === "invoice_tokens";
    const mode = invoiceQuotaMode(unlimited, tokenPackEnabled);
    const queue = clientItems.filter((item) => item.status === "queued" || item.status === "error");
    if (!queue.length) {
      setProcessing(false);
      setPaused(false);
      return;
    }

    let freeRemaining = INVOICE_FREE_MONTHLY_LIMIT - loadInvoiceUsage().count;
    let tokenRemaining = tokenPackEnabled ? getStoredInvoiceTokenBalance() : 0;
    if (invoiceQuotaBlocked(mode, freeRemaining, tokenRemaining)) {
      toast("error", tokenPackEnabled
        ? t("tokenPackUsed")
        : t("monthlyLimit", { count: INVOICE_FREE_MONTHLY_LIMIT }));
      openUpgrade();
      return;
    }

    pausedRef.current = false;
    setPaused(false);
    setProcessing(true);
    let done = 0;
    let stoppedForQuota = false;
    for (const item of queue) {
      if (pausedRef.current) break;
      if (invoiceQuotaBlocked(mode, freeRemaining, tokenRemaining)) {
        stoppedForQuota = true;
        toast("error", tokenPackEnabled
          ? t("tokenPackUsed")
          : t("monthlyLimit", { count: INVOICE_FREE_MONTHLY_LIMIT }));
        break;
      }
      const ok = await processOne(item.id);
      if (ok) {
        done++;
        if (mode === "free" && freeRemaining > 0) {
          consumeInvoiceUsage();
          freeRemaining--;
        } else if (mode === "tokens" && tokenRemaining > 0) {
          tokenRemaining = consumeInvoiceToken();
        }
      }
      setProgress({ done, total: queue.length });
    }
    const now = new Date().toISOString();
    if (!pausedRef.current) {
      setBatches((prev) => prev.map((batch) =>
        batch.clientId === activeClientId
          ? { ...batch, status: stoppedForQuota ? "processing" : "review", updatedAt: now }
          : batch
      ));
    }
    setProcessing(pausedRef.current);
    setPaused(pausedRef.current);
  }, [activeClientId, clientItems, consumeInvoiceToken, invoicePlan, isPro, isTrial, openUpgrade, processOne, t, toast]);

  const togglePause = useCallback(() => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }, []);

  const syncBatchStatuses = useCallback((nextItems: InvoiceItem[]) => {
    setBatches((prev) => prev.map((batch) => {
      const batchItems = nextItems.filter((item) => item.batchId === batch.id && !item.deletedAt);
      const allConfirmed = batchItems.length > 0 && batchItems.every((item) => item.status === "confirmed");
      return allConfirmed
        ? { ...batch, status: "done", updatedAt: new Date().toISOString() }
        : batch;
    }));
  }, []);

  const resolveDuplicatePair = useCallback((sourceId: string, matchedItemId: string) => {
    const source = items.find((item) => item.id === sourceId);
    const matched = items.find((item) => item.id === matchedItemId);
    if (!source || !matched || source.deletedAt || matched.deletedAt) {
      toast("error", t("duplicateTargetUnavailable"));
      return null;
    }
    if (itemLocked(source) || itemLocked(matched)) {
      toast("error", t("monthLockedError"));
      return null;
    }
    return { source, matched };
  }, [itemLocked, items, t, toast]);

  const markDuplicateDistinct = useCallback((
    sourceId: string,
    matchedItemId: string,
    reason: InvoiceDuplicateReason
  ) => {
    const pair = resolveDuplicatePair(sourceId, matchedItemId);
    if (!pair) return;
    const nextItems = resolveDuplicateDecision(items, sourceId, matchedItemId, reason, "distinct", {
      resolvedBy: operatorLabel(operatorRef.current),
    });
    markAuditOp([pair.source.id, pair.matched.id], "duplicate-distinct");
    setItems(nextItems);
    toast("success", t("duplicateMarkedDistinct"));
  }, [items, markAuditOp, resolveDuplicatePair, t, toast]);

  const ignoreDuplicate = useCallback((
    sourceId: string,
    matchedItemId: string,
    reason: InvoiceDuplicateReason
  ) => {
    const pair = resolveDuplicatePair(sourceId, matchedItemId);
    if (!pair) return;
    const nextItems = resolveDuplicateDecision(items, sourceId, matchedItemId, reason, "ignored", {
      resolvedBy: operatorLabel(operatorRef.current),
    });
    markAuditOp([pair.source.id, pair.matched.id], "duplicate-ignore");
    setItems(nextItems);
    toast("info", t("duplicateIgnored"));
  }, [items, markAuditOp, resolveDuplicatePair, t, toast]);

  const mergeDuplicate = useCallback((
    sourceId: string,
    matchedItemId: string,
    reason: InvoiceDuplicateReason
  ) => {
    const pair = resolveDuplicatePair(sourceId, matchedItemId);
    if (!pair) return;
    const result = mergeDuplicateItems(items, sourceId, matchedItemId, reason, {
      resolvedBy: operatorLabel(operatorRef.current),
    });
    if (!result) {
      toast("error", t("duplicateTargetUnavailable"));
      return;
    }
    markAuditOp([pair.source.id, pair.matched.id], "merge-duplicate");
    setItems(result.items);
    syncBatchStatuses(result.items);
    toast("success", t("duplicateMerged"));
  }, [items, markAuditOp, resolveDuplicatePair, syncBatchStatuses, t, toast]);

  // Layout self-learning: confirmed items with known field positions are
  // remembered as templates, so the same layout auto-fills next time.
  // Existing templates get merged with new positions (gets smarter); a truly
  // new layout is saved automatically (up to a cap, deletable in the list).
  const learnLayout = useCallback((item: InvoiceItem) => {
    if (!item.fingerprint || !item.sourcePositions) return;
    const clientId = item.clientId || activeClientId;
    const clientTemplates = templatesRef.current.filter((template) => template.clientId === clientId);
    if (clientTemplates.length >= 50) return;
    const now = new Date().toISOString();
    const hints = Object.fromEntries(
      TEMPLATE_HINT_FIELDS.filter((field) => item.fields[field]).map((field) => [field, item.fields[field]])
    ) as Partial<Record<InvoiceFieldKey, string>>;
    const match = matchTemplate(item.fingerprint, clientTemplates);
    if (match.match) {
      const matched = match.match.template;
      setTemplates((prev) => prev.map((template) =>
        template.id === matched.id
          ? {
              ...template,
              updatedAt: now,
              fieldMapping: { ...template.fieldMapping, ...item.sourcePositions },
              fieldHints: { ...template.fieldHints, ...hints },
            }
          : template
      ));
      return;
    }
    const template: InvoiceTemplate = {
      id: uid("tpl"),
      name: `${item.fields.issuer || t("autoTemplateName")} の版式`,
      clientId,
      createdAt: now,
      updatedAt: now,
      fingerprint: item.fingerprint,
      fieldMapping: item.sourcePositions || {},
      fieldHints: hints,
    };
    setTemplates((prev) => [...prev, template]);
    toast("info", t("layoutLearned"));
    trackEvent("template_learned");
  }, [activeClientId, t, toast]);

  const confirmItem = useCallback((itemId: string) => {
    const confirmedTarget = items.find((item) => item.id === itemId);
    if (itemLocked(confirmedTarget)) {
      toast("error", t("monthLockedError"));
      return;
    }
    if (!confirmedTarget) return;
    const gate = confirmGate(confirmedTarget.fields, confirmedTarget.confidence);
    if (gate.blocked) {
      toast("error", t("confirmBlockedByErrors"));
      return;
    }
    if (gate.needsAcknowledgement && !window.confirm(t("confirmWithWarnings", { count: gate.warns }))) {
      return;
    }
    const nextItems: InvoiceItem[] = items.map((item) =>
      item.id === itemId ? { ...item, status: "confirmed", correctedAt: new Date().toISOString() } : item
    );
    markAuditOp(itemId, "confirm");
    setItems(nextItems);
    syncBatchStatuses(nextItems);
    const confirmed = nextItems.find((item) => item.id === itemId);
    if (confirmed?.fields.issuer) {
      setIssuerMaster((prev) => {
        const next = upsertIssuerProfile(prev, confirmed);
        void saveIssuerMasterAsync(next);
        return next;
      });
    }
    if (confirmed) {
      learnLayout(confirmed);
      rememberConfirmedItemFields(confirmed);
    }
    recordUsage("processed");
    celebrateMilestone(nextItems.filter((item) => item.status === "confirmed").length);
  }, [celebrateMilestone, itemLocked, items, learnLayout, markAuditOp, syncBatchStatuses, t, toast]);

  const confirmItems = useCallback((itemIds: string[]) => {
    const targetIds = new Set(itemIds);
    const targets = items.filter((item) => targetIds.has(item.id) && item.status !== "confirmed");
    if (!targets.length) return;
    if (targets.some((item) => itemLocked(item))) {
      toast("error", t("monthLockedError"));
      return;
    }
    const confirmable: InvoiceItem[] = [];
    let warnings = 0;
    for (const item of targets) {
      const gate = confirmGate(item.fields, item.confidence);
      if (gate.blocked) continue;
      if (gate.needsAcknowledgement) warnings += 1;
      confirmable.push(item);
    }
    if (!confirmable.length) {
      toast("error", t("confirmBlockedByErrors"));
      return;
    }
    if (warnings && !window.confirm(t("confirmWithWarnings", { count: warnings }))) return;

    const confirmIds = new Set(confirmable.map((item) => item.id));
    const now = new Date().toISOString();
    const nextItems = items.map((item) =>
      confirmIds.has(item.id) ? { ...item, status: "confirmed" as const, correctedAt: now } : item
    );
    const confirmed = nextItems.filter((item) => confirmIds.has(item.id));
    markAuditOp(confirmed.map((item) => item.id), "confirm");
    setItems(nextItems);
    syncBatchStatuses(nextItems);
    setIssuerMaster((prev) => {
      let next = prev;
      for (const item of confirmed) {
        if (item.fields.issuer) next = upsertIssuerProfile(next, item);
      }
      void saveIssuerMasterAsync(next);
      return next;
    });
    for (const item of confirmed) {
      learnLayout(item);
      rememberConfirmedItemFields(item);
    }
    recordUsage("processed", confirmed.length);
    const held = targets.length - confirmed.length;
    if (held) toast("success", t("confirmAllPartial", { count: confirmed.length, held }));
    else toast("success", t("fileCount", { count: confirmed.length }));
    celebrateMilestone(nextItems.filter((item) => item.status === "confirmed").length);
  }, [celebrateMilestone, itemLocked, items, learnLayout, markAuditOp, syncBatchStatuses, t, toast]);

  // 差し戻し: 確定済みを確認待ちへ戻す（監査可能な状態遷移）。
  const revertItem = useCallback((itemId: string) => {
    const target = items.find((item) => item.id === itemId);
    if (itemLocked(target)) {
      toast("error", t("monthLockedError"));
      return;
    }
    const nextItems: InvoiceItem[] = items.map((item) =>
      item.id === itemId ? { ...item, status: "review" } : item
    );
    markAuditOp(itemId, "revert");
    setItems(nextItems);
    syncBatchStatuses(nextItems);
    toast("info", t("reverted"));
  }, [itemLocked, items, markAuditOp, syncBatchStatuses, t, toast]);

  // 論理削除（ゴミ箱へ移動）。記録は残し、削除した事実を監査イベントに追記する。
  const deleteItems = useCallback((ids: string[]) => {
    const list = ids.filter(Boolean);
    if (!list.length) return;
    const targets = list
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is InvoiceItem => !!item && !item.deletedAt);
    if (!targets.length) return;
    if (targets.some((item) => itemLocked(item))) {
      toast("error", t("monthLockedError"));
      return;
    }
    const targetIds = targets.map((item) => item.id);
    markAuditOp(targetIds, "delete");
    const nextItems = markDeleted(items, targetIds, new Date().toISOString());
    setItems(nextItems);
    syncBatchStatuses(nextItems);
    toast("info", t("movedToTrash"));
    trackEvent("invoice_items_deleted", { count: targetIds.length });
  }, [itemLocked, items, markAuditOp, syncBatchStatuses, t, toast]);

  const restoreTrashedItems = useCallback(async (ids: string[]) => {
    const list = ids.filter(Boolean);
    if (!list.length) return;
    const missingIds = list.filter((id) => !fileMapRef.current.has(id));
    if (missingIds.length) {
      const loaded = await loadSourceFilesAsync(missingIds).catch((err) => {
        console.error("source file restore load failed", err);
        return new Map<string, File>();
      });
      for (const [itemId, file] of loaded) fileMapRef.current.set(itemId, file);
    }
    markAuditOp(list, "restore");
    const targetIds = new Set(list);
    const nextItems = markRestored(items, list).map((item) => {
      if (!targetIds.has(item.id) || item.previewDataUrl) return item;
      const file = fileMapRef.current.get(item.id);
      if (!file) return item;
      return {
        ...item,
        previewDataUrl: URL.createObjectURL(file),
        sourceFileSize: file.size,
        sourceFileMime: file.type || item.sourceFileMime,
      };
    });
    setItems(nextItems);
    syncBatchStatuses(nextItems);
    toast("success", t("restoredFromTrash"));
  }, [items, markAuditOp, syncBatchStatuses, t, toast]);

  // 完全削除: 監査記録ごと破棄するため、確認した上で実行する。
  const purgeTrashedItems = useCallback((ids: string[]) => {
    const list = ids.filter(Boolean);
    if (!list.length) return;
    if (!requireAdmin("purge")) return;
    const itemById = new Map(items.map((item) => [item.id, item]));
    const protectedIds = list.filter((id) => retentionStatus(itemById.get(id)).protectedFromPurge);
    if (protectedIds.length) {
      toast("error", t("purgeRetentionBlocked", { count: String(protectedIds.length) }));
      trackEvent("invoice_items_purge_blocked", { count: protectedIds.length });
      return;
    }
    if (!window.confirm(t("purgeConfirm"))) return;
    const target = new Set(list);
    for (const id of list) {
      auditRecordsRef.current.delete(id);
      fileMapRef.current.delete(id);
      const preview = items.find((item) => item.id === id)?.previewDataUrl;
      if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview);
    }
    void deleteSourceFilesAsync(list).catch((err) => {
      console.error("source file purge failed", err);
    });
    setItems((prev) => prev.filter((item) => !target.has(item.id)));
    toast("info", t("purged"));
  }, [items, requireAdmin, t, toast]);

  const togglePayment = useCallback((itemId: string, paid: boolean) => {
    const target = items.find((item) => item.id === itemId);
    if (itemLocked(target)) {
      toast("error", t("monthLockedError"));
      return;
    }
    setItems((prev) => prev.map((item) =>
      item.id === itemId ? { ...item, paymentStatus: paid ? "paid" : "unpaid", paidDate: paid ? item.paidDate || new Date().toISOString().slice(0, 10) : undefined } : item
    ));
    markAuditOp(itemId, "payment");
    trackEvent("invoice_payment_toggle", { paid });
  }, [itemLocked, items, markAuditOp, t, toast]);

  const applyReconcile = useCallback((matches: { itemId: string; date: string; amount: number; source: string }[]) => {
    const now = new Date().toISOString().slice(0, 10);
    markAuditOp(matches.map((m) => m.itemId), "reconcile");
    setItems((prev) =>
      prev.map((item) => {
        const m = matches.find((x) => x.itemId === item.id);
        return m ? { ...item, paymentStatus: "paid", paidDate: m.date || now, paidSource: m.source || "銀行入金" } : item;
      })
    );
    setReconcileOpen(false);
    toast("success", t("reconcileApplied"));
    trackEvent("invoice_reconcile", { count: matches.length });
  }, [markAuditOp, setReconcileOpen, t, toast]);

  const enableNotifications = useCallback(() => {
    void requestNotifications().then((ok) => {
      if (ok) toast("success", t("notifyEnabled"));
      else toast("info", t("notifyDenied"));
    });
  }, [t, toast]);

  // AI月報: 当月データを要約してAIにレポート生成させる
  const openAiReport = useCallback(() => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const monthItems = items.filter(
      (i) => !i.deletedAt && i.status === "confirmed" && i.clientId === activeClientId && (i.fields?.issueDate || "").startsWith(month)
    );
    const income = monthItems.filter((i) => i.fields?.direction === "income").reduce((s, i) => s + parseInt(i.fields?.amount || "0", 10), 0);
    const expense = monthItems.filter((i) => i.fields?.direction === "expense").reduce((s, i) => s + parseInt(i.fields?.amount || "0", 10), 0);
    const unpaid = monthItems.filter((i) => i.paymentStatus !== "paid").length;
    const prompt =
      `以下の会計データを簡潔な日本語の月次レポート（200字程度）にまとめてください。` +
      `見出しと箇条書きで。\n- 対象月: ${month}\n- 取引件数: ${monthItems.length}\n` +
      `- 売上（収入）: ${income.toLocaleString("ja-JP")}円\n- 支出: ${expense.toLocaleString("ja-JP")}円\n` +
      `- 未収件数: ${unpaid}\n`;
    setAiReportPrompt(prompt);
    setAiReportOpen(true);
  }, [items, activeClientId]);

  // 期限超過の未収を端末内で通知（1日1回）。
  useEffect(() => {
    if (!notificationsEnabled()) return;
    const today = new Date().toISOString().slice(0, 10);
    const overdue = items.filter(
      (i) => !i.deletedAt && i.fields?.direction === "income" && i.paymentStatus !== "paid" && i.fields?.dueDate && i.fields.dueDate < today
    );
    if (overdue.length > 0 && shouldNotify("overdue")) {
      notify("支払期日が過ぎた請求があります", `${overdue.length}件（端末内データ）`);
      markNotified("overdue");
    }
  }, [items]);

  const exportAudit = useCallback(() => {
    const csv = exportAuditCsv(clientAllItems);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `監査証跡-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("success", t("auditExported"));
    trackEvent("invoice_audit_export");
  }, [clientAllItems, t, toast]);

  const verifyAudit = useCallback(() => {
    void verifyAuditIntegrity(clientAllItems)
      .then((r) => {
        if (r.invalid === 0) {
          toast("success", t("auditVerifyOk", { count: r.valid }));
        } else {
          toast("error", t("auditVerifyNg", { count: r.invalid }));
        }
        trackEvent("invoice_audit_verify", { invalid: r.invalid });
      })
      .catch((err) => {
        console.error(err);
        toast("error", t("auditVerifyError"));
      });
  }, [clientAllItems, t, toast]);

  // 月次監査レポート（税理士に渡せるPDF）。監査チェーン検証結果を同梱。
  const exportAuditReport = useCallback(() => {
    void (async () => {
      try {
        const month = new Date().toISOString().slice(0, 7);
        const monthItems = selectAuditEvidenceItems(clientAllItems, month);
        const monthCorrections = selectAuditEvidenceCorrections(clientCorrections, monthItems);
        const audit = await verifyAuditIntegrity(monthItems);
        const html = buildAuditReportHtml({
          clientName: activeClient?.name || "",
          month,
          items: monthItems,
          correctionsCount: monthCorrections.length,
          audit: { valid: audit.valid, invalid: audit.invalid },
          operator: operatorProfile ? operatorLabel(operatorProfile) : "",
        });
        const blob = await htmlToPdfBlob(html);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `月次監査レポート-${month}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        toast("success", t("auditReportDone"));
      } catch (err) {
        console.error(err);
        toast("error", t("auditReportError"));
      }
    })();
  }, [activeClient, clientAllItems, clientCorrections, operatorProfile, t, toast]);

  // 月次監査レポート、帳票、原票、操作・修正履歴を一つの検証可能なZIPにまとめる。
  const exportAuditEvidence = useCallback(async (month: string): Promise<string> => {
    const monthItems = selectAuditEvidenceItems(clientAllItems, month);
    if (!monthItems.length) throw new Error(t("auditPackageEmpty"));
    const monthCorrections = selectAuditEvidenceCorrections(clientCorrections, monthItems);
    const audit = await verifyAuditIntegrity(monthItems);
    const operator = operatorProfile ? operatorLabel(operatorProfile) : "";
    const html = buildAuditReportHtml({
      clientName: activeClient?.name || "",
      month,
      items: monthItems,
      correctionsCount: monthCorrections.length,
      audit: { valid: audit.valid, invalid: audit.invalid },
      operator,
    });
    const reportPdf = await htmlToPdfBlob(html);
    const result = await createAuditEvidencePackage({
      clientName: activeClient?.name || "",
      month,
      items: monthItems,
      corrections: monthCorrections,
      reportPdf,
      audit,
      operator,
      sourceFiles: fileMapRef.current,
    });
    saveAs(result.blob, result.filename);
    queueForcedAudit(monthItems.map((item) => item.id), "export-audit-evidence");
    toast("success", t("auditPackageExported", { filename: result.filename }));
    trackEvent("invoice_audit_evidence_export", {
      month,
      documents: result.manifest.documentCount,
      corrections: result.manifest.correctionCount,
      originalsMissing: result.manifest.sourceDocuments.missing,
      invalid: result.manifest.auditIntegrity.invalid,
    });
    return result.filename;
  }, [activeClient, clientAllItems, clientCorrections, operatorProfile, queueForcedAudit, t, toast]);

  const confirmHighConfidence = useCallback(() => {
    const targetIds = new Set(clientItems.map((item) => item.id));
    let skipped = 0;
    const nextItems: InvoiceItem[] = items.map((item) => {
      if (!targetIds.has(item.id) || item.status !== "review") return item;
      const required = requiredFieldKeys(item.fields.docType);
      const confident = required.every((key) => (item.confidence[key] ?? 0) >= threshold);
      if (!confident) return item;
      const gate = confirmGate(item.fields, item.confidence);
      if (gate.blocked || gate.needsAcknowledgement) {
        skipped += 1;
        return item;
      }
      return { ...item, status: "confirmed", correctedAt: new Date().toISOString() };
    });
    const count = nextItems.filter((item, index) => items[index]?.status === "review" && item.status === "confirmed").length;
    setItems(nextItems);
    syncBatchStatuses(nextItems);
    const learned = nextItems.filter(
      (item, index) =>
        items[index]?.status === "review" && item.status === "confirmed" && !!item.fields.issuer
    );
    if (learned.length) {
      setIssuerMaster((prev) => {
        let next = prev;
        for (const item of learned) next = upsertIssuerProfile(next, item);
        void saveIssuerMasterAsync(next);
        return next;
      });
      for (const item of learned) rememberConfirmedItemFields(item);
    }
    for (const item of nextItems) {
      if (items.find((prev) => prev.id === item.id)?.status === "review" && item.status === "confirmed") {
        learnLayout(item);
      }
    }
    if (count) recordUsage("processed", count);
    if (count && skipped) toast("success", t("confirmAllPartial", { count, held: skipped }));
    else if (count) toast("success", t("fileCount", { count }));
    else if (skipped) toast("info", t("confirmAllHeldBack", { count: skipped }));
    celebrateMilestone(nextItems.filter((item) => item.status === "confirmed").length);
  }, [celebrateMilestone, clientItems, items, learnLayout, syncBatchStatuses, threshold, t, toast]);

  const toggleLockMonth = useCallback((clientId: string, month: string) => {
    setLockedMonths((prev) => {
      const months = prev[clientId] || [];
      const locked = months.includes(month);
      const next = {
        ...prev,
        [clientId]: locked ? months.filter((m) => m !== month) : [...months, month].sort(),
      };
      saveLockedMonths(next);
      toast("success", locked ? t("monthUnlockedToast", { month }) : t("monthLockedToast", { month }));
      return next;
    });
    trackEvent("invoice_month_lock", { month });
  }, [t, toast]);

  const updateField = useCallback((itemId: string, field: InvoiceFieldKey, value: string) => {
    const current = items.find((item) => item.id === itemId);
    if (!current) return;
    if (itemLocked(current)) {
      toast("error", t("monthLockedError"));
      return;
    }
    const old = current.fields[field];
    if (old === value) return;
    const firstForDocument = !corrections.some((entry) => entry.itemId === itemId);
    const entry: CorrectionLogEntry = {
      id: uid("fix"),
      itemId,
      clientId: current.clientId,
      field,
      from: old,
      to: value,
      at: new Date().toISOString(),
    };
    const nextCorrections = [entry, ...corrections].slice(0, 200);
    setCorrections(nextCorrections);
    void saveCorrectionsAsync(nextCorrections);
    let nextFields = { ...current.fields, [field]: value };
    let masterApplied: InvoiceFieldKey[] | undefined;
    if (field === "issuer" && value.trim()) {
      const profile = findIssuerProfile(issuerMasterRef.current, value, current.clientId);
      if (profile) {
        const appliedResult = applyIssuerProfile(nextFields, profile);
        nextFields = appliedResult.fields;
        masterApplied = appliedResult.applied;
      }
    }
    const finalIssuer = (nextFields.issuer || "").trim();
    const learnedApplied: InvoiceFieldKey[] = [];
    if (value.trim() && finalIssuer) {
      for (const learned of getLearnedFields(current.clientId || "", finalIssuer)) {
        const learnedField = learned.field as InvoiceFieldKey;
        if (!(nextFields[learnedField] || "").trim()) {
          nextFields = { ...nextFields, [learnedField]: learned.value };
          learnedApplied.push(learnedField);
        }
      }
    }
    // フィールド学習: 修正後の取引先を基準に記録する。
    if (finalIssuer) {
      recordFieldValue(current.clientId || "", finalIssuer, field, value);
    }
    recordUsage("corrected", { field, firstForDocument });
    if (getMetadataConsent()) {
      const industry = clients.find((client) => client.id === current.clientId)?.industry || "";
      queueMetadata({ correctionFields: [field], industry: industry || undefined });
      scheduleMetadataCountRefresh();
    }
    setItems((prev) => prev.map((item) =>
      item.id === itemId
        ? {
            ...item,
            fields: nextFields,
            confidence: {
              ...item.confidence,
              [field]: 100,
              ...(masterApplied?.length
                ? Object.fromEntries(masterApplied.map((appliedField) => [appliedField, 96])) as Partial<Record<InvoiceFieldKey, number>>
                : {}),
              ...(learnedApplied.length
                ? Object.fromEntries(learnedApplied.map((appliedField) => [appliedField, 90])) as Partial<Record<InvoiceFieldKey, number>>
                : {}),
            },
            issuerMasterApplied: masterApplied?.length ? masterApplied : item.issuerMasterApplied,
            status: item.status === "confirmed" ? "confirmed" : "review",
            correctedAt: new Date().toISOString(),
          }
        : item
    ));
  }, [clients, corrections, itemLocked, items, scheduleMetadataCountRefresh, t, toast]);

  const updateDetailRow = useCallback((itemId: string, index: number, field: keyof InvoiceDetailRow, value: string) => {
    const current = items.find((item) => item.id === itemId);
    if (itemLocked(current)) {
      toast("error", t("monthLockedError"));
      return;
    }
    setItems((prev) => prev.map((item) => {
      if (item.id !== itemId || !item.detailRows) return item;
      const rows = item.detailRows.map((row, i) => (i === index ? { ...row, [field]: value } : row));
      return { ...item, detailRows: rows, status: item.status === "confirmed" ? "confirmed" : "review", correctedAt: new Date().toISOString() };
    }));
  }, [itemLocked, items, t, toast]);

  const addDetailRow = useCallback((itemId: string) => {
    const current = items.find((item) => item.id === itemId);
    if (itemLocked(current)) {
      toast("error", t("monthLockedError"));
      return;
    }
    setItems((prev) => prev.map((item) => {
      if (item.id !== itemId) return item;
      const rows = item.detailRows ? [...item.detailRows] : [];
      rows.push({ itemName: "", quantity: "", unitPrice: "", amount: "", taxRate: item.fields.taxRate || "10%" });
      return { ...item, detailRows: rows, status: item.status === "confirmed" ? "confirmed" : "review", correctedAt: new Date().toISOString() };
    }));
  }, [itemLocked, items, t, toast]);

  const removeDetailRow = useCallback((itemId: string, index: number) => {
    const current = items.find((item) => item.id === itemId);
    if (itemLocked(current)) {
      toast("error", t("monthLockedError"));
      return;
    }
    setItems((prev) => prev.map((item) => {
      if (item.id !== itemId || !item.detailRows) return item;
      const rows = item.detailRows.filter((_, i) => i !== index);
      return { ...item, detailRows: rows.length ? rows : undefined, status: item.status === "confirmed" ? "confirmed" : "review", correctedAt: new Date().toISOString() };
    }));
  }, [itemLocked, items, t, toast]);

  const batchApplyField = useCallback((field: InvoiceFieldKey, value: string) => {
    if (!activeClientId) return;
    const targets = items.filter((item) => item.clientId === activeClientId && item.status === "review" && !itemLocked(item));
    if (!targets.length) return;
    const changed = targets.filter((item) => item.fields[field] !== value);
    if (!changed.length) return;
    const now = new Date().toISOString();
    const newCorrections: CorrectionLogEntry[] = [];
    const firstIds = new Set<string>();
    for (const item of changed) {
      const old = item.fields[field];
      if (!corrections.some((entry) => entry.itemId === item.id)) firstIds.add(item.id);
      newCorrections.push({ id: uid("fix"), itemId: item.id, clientId: item.clientId, field, from: old, to: value, at: now });
    }
    const nextCorrections = [...newCorrections, ...corrections].slice(0, 200);
    setCorrections(nextCorrections);
    void saveCorrectionsAsync(nextCorrections);
    for (const item of changed) {
      const finalIssuer = field === "issuer" ? value.trim() : (item.fields.issuer || "").trim();
      if (finalIssuer) {
        recordFieldValue(item.clientId || "", finalIssuer, field, value);
      }
    }
    recordUsage("corrected", { field, count: changed.length, documents: firstIds.size });
    if (getMetadataConsent()) {
      const industry = clients.find((client) => client.id === activeClientId)?.industry || "";
      queueMetadata({ correctionFields: [field], industry: industry || undefined });
      scheduleMetadataCountRefresh();
    }
    const changedIds = new Set(changed.map((item) => item.id));
    setItems((prev) =>
      prev.map((item) =>
        changedIds.has(item.id) && item.status === "review" && !itemLocked(item)
          ? {
              ...item,
              fields: { ...item.fields, [field]: value },
              confidence: { ...item.confidence, [field]: 100 },
              status: "review",
              correctedAt: now,
            }
          : item
      )
    );
    toast("success", t("batchApplied", { count: changed.length }));
    trackEvent("invoice_batch_apply", { field, count: changed.length });
  }, [activeClientId, clients, corrections, itemLocked, items, scheduleMetadataCountRefresh, t, toast]);

  const saveTemplate = useCallback((name: string) => {
    const current = clientItems[activeIndex];
    if (!current || !current.fingerprint) {
      toast("error", t("templateRequiresOcr"));
      return;
    }
    const now = new Date().toISOString();
    const template: InvoiceTemplate = {
      id: uid("tpl"),
      name,
      clientId: current.clientId || activeClientId,
      createdAt: now,
      updatedAt: now,
      fingerprint: current.fingerprint,
      fieldMapping: current.sourcePositions || {},
      fieldHints: Object.fromEntries(
        TEMPLATE_HINT_FIELDS
          .filter((field) => current.fields[field])
          .map((field) => [field, current.fields[field]])
      ) as Partial<Record<InvoiceFieldKey, string>>,
    };
    setTemplates((prev) => [...prev, template]);
    toast("success", t("saved"));
    trackEvent("template_saved");
  }, [activeClientId, activeIndex, clientItems, t, toast]);

  const deleteTemplate = useCallback((id: string) => {
    setTemplates((prev) => prev.filter((template) => template.id !== id));
    toast("info", t("deleted"));
  }, [t, toast]);

  const copyTemplate = useCallback((templateId: string, targetClientId: string) => {
    const source = templates.find((template) => template.id === templateId);
    if (!source) return;
    const now = new Date().toISOString();
    const copy: InvoiceTemplate = {
      ...source,
      id: uid("tpl"),
      name: `${source.name}${t("templateCopySuffix")}`,
      clientId: targetClientId,
      createdAt: now,
      updatedAt: now,
    };
    setTemplates((prev) => [...prev, copy]);
    toast("success", t("templateCopied"));
  }, [t, templates, toast]);

  const clearAll = useCallback(() => {
    // 一覧からは消すが記録は残す（誤操作からの復元と、削除事実の監査のため）。
    const deletedIds = items
      .filter((item) => item.clientId === activeClientId && !item.deletedAt)
      .map((item) => item.id);
    if (deletedIds.length) markAuditOp(deletedIds, "delete");
    setItems((prev) => markDeleted(prev, deletedIds, new Date().toISOString()));
    setBatches((prev) => prev.filter((batch) => batch.clientId !== activeClientId));
    setIssuerMaster((prev) => {
      const next = prev.filter((profile) => profile.clientId !== activeClientId);
      void saveIssuerMasterAsync(next);
      return next;
    });
    setCustomCategoryMap((prev) => {
      const next = { ...prev };
      delete next[activeClientId];
      void saveCustomCategoryMapAsync(next);
      return next;
    });
    setActiveBatchId("");
    setActiveIndex(0);
    setMatchScores({});
    setMatchReasons({});
    setClosestScores({});
    setProgress({ done: 0, total: 0 });
  }, [activeClientId, items, markAuditOp]);

  const exportBaseName = useMemo(() => {
    const parts = [activeClient?.name, activeBatch?.name].filter(Boolean);
    return parts.join("-") || "invoice-ai";
  }, [activeBatch, activeClient]);

  const exportable = useMemo(
    () => clientItems.filter((item) => item.status === "review" || item.status === "confirmed"),
    [clientItems]
  );
  const summaryAllowed =
    isPro ||
    isTrial ||
    invoicePlan === "invoice_pro" ||
    (invoicePlan === "invoice_tokens" && invoiceTokenBalance > 0);

  const exportCsv = useCallback(() => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    exportInvoiceCsv(exportable, `${exportBaseName}.csv`);
    queueForcedAudit(exportable.map((item) => item.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "csv" });
  }, [exportBaseName, exportable, queueForcedAudit, t, toast]);

  const exportExcel = useCallback(async () => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    try {
      await exportInvoiceExcel(exportable, `${exportBaseName}.xlsx`);
      queueForcedAudit(exportable.map((item) => item.id), "export-excel");
      toast("success", t("exported"));
      trackEvent("invoice_export", { format: "excel" });
    } catch (e: any) {
      toast("error", e.message || t("exportFailed"));
    }
  }, [exportBaseName, exportable, queueForcedAudit, t, toast]);

  const exportFreee = useCallback(() => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    exportInvoiceFreeeCsv(exportable, `${exportBaseName}-freee.csv`);
    queueForcedAudit(exportable.map((item) => item.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "freee" });
  }, [exportBaseName, exportable, queueForcedAudit, t, toast]);

  const exportMoneyForward = useCallback(() => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    exportInvoiceMoneyForwardCsv(exportable, `${exportBaseName}-moneyforward.csv`);
    queueForcedAudit(exportable.map((item) => item.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "moneyforward" });
  }, [exportBaseName, exportable, queueForcedAudit, t, toast]);

  const exportKintone = useCallback(() => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    exportInvoiceKintoneCsv(exportable, `${exportBaseName}-kintone.csv`);
    queueForcedAudit(exportable.map((item) => item.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "kintone" });
  }, [exportBaseName, exportable, queueForcedAudit, t, toast]);

  const exportYayoi = useCallback(() => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    exportInvoiceYayoiCsv(exportable, `${exportBaseName}-yayoi.csv`);
    queueForcedAudit(exportable.map((item) => item.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "yayoi" });
  }, [exportBaseName, exportable, queueForcedAudit, t, toast]);

  const exportSummary = useCallback(() => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    if (!summaryAllowed) {
      openUpgrade();
      return;
    }
    const csv = invoiceSummaryCsv(buildInvoiceSummary(exportable));
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    saveAs(blob, `${exportBaseName}-summary.csv`);
    queueForcedAudit(exportable.map((item) => item.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "summary" });
  }, [exportBaseName, exportable, openUpgrade, queueForcedAudit, summaryAllowed, t, toast]);

  const exportLedger = useCallback((rows: LedgerRow[]) => {
    if (!rows.length) {
      toast("error", t("noItems"));
      return;
    }
    if (!summaryAllowed) {
      openUpgrade();
      return;
    }
    const csv = ledgerCsv(rows);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    saveAs(blob, `${exportBaseName}-ledger.csv`);
    queueForcedAudit(rows.map((row) => row.id), "export-csv");
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "ledger" });
  }, [exportBaseName, openUpgrade, queueForcedAudit, summaryAllowed, t, toast]);

  const exportAllClientsLedger = useCallback(() => {
    if (!summaryAllowed) {
      openUpgrade();
      return;
    }
    const clientNameById = new Map(clients.map((c) => [c.id, c.name]));
    const allDuplicateMap = buildDuplicateMap(items);
    const baseRows = buildLedgerRows(items, allDuplicateMap, templates);
    const rows: LedgerRowWithClient[] = baseRows.map((row) => {
      const item = items.find((it) => it.id === row.id);
      return {
        ...row,
        clientName: clientNameById.get(item?.clientId || "") || item?.clientId || "",
      };
    });
    rows.sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.clientName.localeCompare(b.clientName, "ja"));
    if (!rows.length) {
      toast("error", t("noItems"));
      return;
    }
    const csv = ledgerCsvWithClient(rows);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const date = new Date().toISOString().slice(0, 10);
    saveAs(blob, `invoice-ai-all-ledger-${date}.csv`);
    queueForcedAudit(rows.map((row) => row.id), "export-csv");
    toast("success", t("allClientsExported", { count: rows.length }));
    trackEvent("invoice_export", { format: "all-ledger" });
  }, [clients, items, openUpgrade, queueForcedAudit, summaryAllowed, templates, t, toast]);

  const exportUnpaidSchedule = useCallback((rows: UnpaidScheduleRow[]) => {
    if (!rows.length) {
      toast("error", t("noItems"));
      return;
    }
    if (!summaryAllowed) {
      openUpgrade();
      return;
    }
    const csv = unpaidScheduleCsv(rows);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    saveAs(blob, `${exportBaseName}-unpaid-schedule.csv`);
    queueForcedAudit(
      clientAllItems.filter((item) => item.paymentStatus !== "paid").map((item) => item.id),
      "export-csv"
    );
    toast("success", t("exported"));
    trackEvent("invoice_export", { format: "unpaid_schedule" });
  }, [clientAllItems, exportBaseName, openUpgrade, queueForcedAudit, summaryAllowed, t, toast]);

  const exportMonthlyClose = useCallback((month: string) => {
    const monthRows = clientAllItems
      .filter((item) => item.status === "confirmed" && (item.fields.issueDate || "").startsWith(month))
      .map((item) => item);
    const duplicateMap = buildDuplicateMap(clientAllItems);
    const rows = buildLedgerRows(monthRows, duplicateMap, templates);
    const csv = monthlyCloseCsv(rows, {
      clientName: activeClient?.name || t("clients"),
      month,
      companyName: activeClient?.name || undefined,
    });
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    saveAs(blob, `monthly-close-${month}.csv`);
    queueForcedAudit(rows.map((row) => row.id), "export-csv");
    toast("success", t("monthlyCloseExport"));
    trackEvent("invoice_export", { format: "monthly_close", month });
  }, [activeClient, clientAllItems, queueForcedAudit, t, templates, toast]);

  const exportMonthlyClosePdfCb = useCallback(async (month: string) => {
    const monthRows = clientAllItems.filter(
      (item) => item.status === "confirmed" && (item.fields.issueDate || "").startsWith(month)
    );
    const rows = buildLedgerRows(monthRows, buildDuplicateMap(clientAllItems), templates);
    await exportMonthlyClosePdf(rows, {
      clientName: activeClient?.name || t("clients"),
      month,
    });
    queueForcedAudit(rows.map((row) => row.id), "export-pdf");
    toast("success", t("monthlyCloseExport"));
    trackEvent("invoice_export", { format: "monthly_close_pdf", month });
  }, [activeClient, clientAllItems, queueForcedAudit, t, templates, toast]);

  // 月次締めパック: 締め → 月報CSV/PDF → 仕訳CSV を一括実行
  const monthlyPack = useCallback(() => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!(lockedMonths[activeClientId] || []).includes(month)) {
      toggleLockMonth(activeClientId, month);
    }
    exportMonthlyClose(month);
    void exportMonthlyClosePdfCb(month);
    exportFreee();
    toast("success", t("monthlyPackDone"));
    trackEvent("invoice_monthly_pack");
  }, [activeClientId, lockedMonths, toggleLockMonth, exportMonthlyClose, exportMonthlyClosePdfCb, exportFreee, t, toast]);

  const applyIssuerMasterToAll = useCallback(() => {
    let changed = 0;
    const changedIds: string[] = [];
    const nextItems = items.map((item) => {
      if (item.clientId !== activeClientId || (item.status !== "review" && item.status !== "confirmed") || itemLocked(item)) {
        return item;
      }
      const profile = findIssuerProfile(issuerMasterRef.current, item.fields.issuer, activeClientId);
      if (!profile) return item;
      const applied = applyIssuerProfile(item.fields, profile);
      if (!applied.applied.length) return item;
      changed++;
      changedIds.push(item.id);
      return {
        ...item,
        fields: applied.fields,
        confidence: {
          ...item.confidence,
          ...Object.fromEntries(applied.applied.map((field) => [field, 96])) as Record<InvoiceFieldKey, number>,
        },
        issuerMasterApplied: Array.from(new Set([...(item.issuerMasterApplied || []), ...applied.applied])),
      };
    });
    if (!changed) {
      toast("info", t("issuerMasterNothingToFill"));
      return;
    }
    markAuditOp(changedIds, "issuer-master-apply");
    setItems(nextItems);
    toast("success", t("fileCount", { count: changed }));
    trackEvent("issuer_master_batch_apply", { count: changed });
  }, [activeClientId, itemLocked, items, markAuditOp, t, toast]);

  const exportEbunsho = useCallback(async () => {
    if (!exportable.length) {
      toast("error", t("noItems"));
      return;
    }
    setExporting(true);
    try {
      await exportEbunshoPackage({
        items: exportable,
        client: activeClient,
        batch: activeBatch,
        generatedAt: new Date().toISOString(),
        sourceFiles: fileMapRef.current,
      });
      queueForcedAudit(exportable.map((item) => item.id), "export-ebunsho");
      toast("success", t("exported"));
      trackEvent("invoice_export", { format: "ebunsho" });
    } catch (e: any) {
      toast("error", e.message || t("exportFailed"));
    } finally {
      setExporting(false);
    }
  }, [activeBatch, activeClient, exportable, queueForcedAudit, t, toast]);

  const toggleMetadata = useCallback((enabled: boolean) => {
    storeMetadataConsent(enabled);
    setMetadataConsent(enabled);
    if (enabled) {
      void flushMetadataQueue().then(() => {
        const count = getMetadataSentCount();
        storeMetadataSentCount(count);
        setMetadataSentCount(count);
      });
    }
  }, []);

  const deleteMetadataData = useCallback(() => {
    void deleteSharedMetadata().then((result) => {
      if (!result.ok) {
        toast("error", t("metadataError"));
        return;
      }
      clearMetadataQueue();
      storeMetadataSentCount(0);
      setMetadataSentCount(0);
      toast("success", t("metadataDeleted"));
    });
  }, [t, toast]);

  const clearCorrections = useCallback(() => {
    const next = corrections.filter((entry) => entry.clientId !== activeClientId);
    setCorrections(next);
    void saveCorrectionsAsync(next);
    toast("success", t("dataCleared"));
  }, [activeClientId, corrections, t, toast]);

  const deleteIssuer = useCallback((issuer: string) => {
    setIssuerMaster((prev) => {
      const next = deleteIssuerProfile(prev, issuer, activeClientId);
      void saveIssuerMasterAsync(next);
      return next;
    });
    toast("success", t("deleted"));
  }, [activeClientId, t, toast]);

  const addCustomCategory = useCallback((category: string) => {
    setCustomCategoryMap((prev) => {
      const next = addCategoryForClient(prev, activeClientId, category);
      void saveCustomCategoryMapAsync(next);
      return next;
    });
  }, [activeClientId]);

  const removeCustomCategory = useCallback((category: string) => {
    setCustomCategoryMap((prev) => {
      const next = removeCategoryForClient(prev, activeClientId, category);
      void saveCustomCategoryMapAsync(next);
      return next;
    });
  }, [activeClientId]);

  const clearAllData = useCallback(() => {
    if (!requireAdmin("clear-all")) return;
    if (!window.confirm(t("clearAllDataConfirm"))) return;
    const keys = [
      "ft-invoice-items-v1",
      "ft-invoice-batches-v1",
      "ft-invoice-templates-v1",
      "ft-invoice-clients-v1",
      "ft-invoice-corrections-v1",
      "ft-invoice-issuer-master-v1",
      "ft-invoice-custom-categories-v1",
      "ft-invoice-usage-v1",
      "ft-invoice-metadata-consent",
      "ft-invoice-metadata-queue-v1",
      "ft-invoice-metadata-sent-v1",
      "ft-invoice-install-id",
    ];
    for (const key of keys) localStorage.removeItem(key);
    void Promise.allSettled([
      clearInvoiceDatabase(),
      clearSourceFilesAsync(),
    ]).finally(() => window.location.reload());
  }, [requireAdmin, t]);

  const backupData = useCallback(async () => {
    const sourceDocuments = await collectSourceDocumentBackups(items, fileMapRef.current);
    const payload: InvoiceBackup = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      clients,
      batches,
      items: items.map(({ previewDataUrl: _preview, ...item }) => item),
      templates,
      corrections,
      issuerMaster,
      customCategories: customCategoryMap,
      lockedMonths,
      sourceDocuments: sourceDocuments.length ? sourceDocuments : undefined,
    };
    const date = new Date().toISOString().slice(0, 10);
    downloadBackupFile(payload, `invoice-ai-backup-${date}.json`);
    try {
      localStorage.setItem("ft-invoice-last-backup", String(Date.now()));
    } catch {}
    toast("success", t("backupCreated"));
    trackEvent("invoice_backup");
  }, [batches, clients, corrections, customCategoryMap, items, issuerMaster, lockedMonths, t, templates, toast]);

  const applyRestoredBackup = useCallback(async (backup: InvoiceBackup) => {
    if (!requireAdmin("backup-restore")) return;
    const sanitized = sanitizeBackup(backup);
    const restoredClients = sanitized.clients as InvoiceClient[];
    const restoredBatches = sanitized.batches as InvoiceBatch[];
    const restoredItems = sanitized.items as InvoiceItem[];
    const restoredTemplates = sanitized.templates as InvoiceTemplate[];
    const restoredCorrections = sanitized.corrections as CorrectionLogEntry[];
    const restoredIssuerMaster = sanitized.issuerMaster as IssuerProfile[];
    const restoredCustomCategories = sanitized.customCategories as CustomCategoryMap;
    const restoredSourceFiles = new Map<string, File>();
    for (const document of sanitized.sourceDocuments || []) {
      try {
        restoredSourceFiles.set(document.itemId, sourceDocumentBackupToFile(document));
      } catch (err) {
        console.error("source document restore failed", err);
      }
    }
    for (const item of items) {
      if (item.previewDataUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(item.previewDataUrl);
      }
    }
    fileMapRef.current.clear();
    for (const [itemId, file] of restoredSourceFiles) fileMapRef.current.set(itemId, file);
    // 復元データは別の監査チェーンを持つため、メモリ側の控えを破棄してから
    // 「復元した」操作を各チェーンへ追記する（内容が同一でも記録を残す）。
    auditRecordsRef.current.clear();
    pendingAuditOpsRef.current.clear();
    forcedAuditOpsRef.current.clear();
    const restoredWithAudit = await stampItems(
      restoredItems,
      () => "backup-restore",
      () => true,
      { operator: operatorLabel(operatorRef.current), operatorRole: operatorRef.current?.role },
    ).catch(() => restoredItems);
    restoredWithAudit.forEach((item) => {
      const record = auditRecordOf(item);
      if (record) auditRecordsRef.current.set(item.id, record);
    });
    setClients(restoredClients);
    setBatches(restoredBatches);
    setItems(restoredWithAudit.map((item) => {
      const file = restoredSourceFiles.get(item.id);
      if (!file) return item;
      return {
        ...item,
        previewDataUrl: URL.createObjectURL(file),
        sourceFileSize: file.size,
        sourceFileMime: file.type || item.sourceFileMime,
      };
    }));
    setTemplates(restoredTemplates);
    setCorrections(restoredCorrections);
    setIssuerMaster(restoredIssuerMaster);
    setCustomCategoryMap(restoredCustomCategories);
    if (sanitized.lockedMonths) {
      setLockedMonths(sanitized.lockedMonths);
      saveLockedMonths(sanitized.lockedMonths);
    }
    await Promise.all([
      saveInvoiceClientsAsync(restoredClients),
      saveInvoiceBatchesAsync(restoredBatches),
      saveInvoiceItemsAsync(restoredWithAudit),
      saveInvoiceTemplatesAsync(restoredTemplates),
      saveCorrectionsAsync(restoredCorrections),
      saveIssuerMasterAsync(restoredIssuerMaster),
      saveCustomCategoryMapAsync(restoredCustomCategories),
    ]);
    await clearSourceFilesAsync().catch((err) => {
      console.error("source file clear failed", err);
    });
    await Promise.all(
      Array.from(restoredSourceFiles).map(([itemId, file]) =>
        saveSourceFileAsync(itemId, file).catch((err) => {
          console.error("source file restore failed", err);
        })
      )
    );
    setActiveClientId(restoredClients[0]?.id || DEFAULT_CLIENT_ID);
    setActiveBatchId("");
    setActiveIndex(0);
    toast("success", t("restoreComplete"));
  }, [items, requireAdmin, t, toast]);

  const restoreData = useCallback(async (file: File) => {
    const text = await file.text();
    const backup = parseBackup(text);
    if (!backup) {
      toast("error", t("restoreInvalid"));
      return;
    }
    if (!window.confirm(t("restoreConfirm"))) return;
    await applyRestoredBackup(backup);
  }, [applyRestoredBackup, t, toast]);

  const backupEncrypted = useCallback(async () => {
    const password = window.prompt(t("backupPasswordPrompt"));
    if (!password) return;
    const sourceDocuments = await collectSourceDocumentBackups(items, fileMapRef.current);
    const payload: InvoiceBackup = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      clients,
      batches,
      items: items.map(({ previewDataUrl: _preview, ...item }) => item),
      templates,
      corrections,
      issuerMaster,
      customCategories: customCategoryMap,
      lockedMonths,
      sourceDocuments: sourceDocuments.length ? sourceDocuments : undefined,
    };
    const encrypted = await encryptBackupJson(serializeBackup(payload), password);
    const date = new Date().toISOString().slice(0, 10);
    saveAs(
      new Blob([JSON.stringify(encrypted, null, 2)], { type: "application/json;charset=utf-8" }),
      `invoice-ai-backup-${date}.enc.json`
    );
    toast("success", t("backupCreated"));
    trackEvent("invoice_backup_encrypted");
    try {
      localStorage.setItem("ft-invoice-last-backup", String(Date.now()));
    } catch {}
  }, [batches, clients, corrections, customCategoryMap, items, issuerMaster, lockedMonths, t, templates, toast]);

  const restoreEncrypted = useCallback(async (file: File) => {
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      toast("error", t("encryptedRestoreInvalid"));
      return;
    }
    if (!isEncryptedBackup(parsed)) {
      toast("error", t("encryptedRestoreInvalid"));
      return;
    }
    const password = window.prompt(t("backupPasswordConfirm"));
    if (!password) return;
    const json = await decryptBackupJson(parsed, password);
    if (!json) {
      toast("error", t("encryptedRestorePasswordError"));
      return;
    }
    const backup = parseBackup(json);
    if (!backup) {
      toast("error", t("encryptedRestoreInvalid"));
      return;
    }
    if (!window.confirm(t("restoreConfirm"))) return;
    await applyRestoredBackup(backup);
  }, [applyRestoredBackup, t, toast]);

  const lookupRegistration = useCallback(async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      toast("error", t("registrationLookupFileTooLarge"));
      return;
    }
    setRegistrationLookupBusy(true);
    try {
      const text = await file.text();
      const list = parseRegistrationList(text);
      const result = matchRegistrationNumbers(
        clientItems.map((item) => ({ id: item.id, registrationNumber: item.fields.registrationNumber })),
        list
      );
      setRegistrationMatches(result);
      toast("success", t("registrationLookupLoaded", { count: list.size }));
    } catch (e: any) {
      toast("error", e.message || t("registrationLookupError"));
    } finally {
      setRegistrationLookupBusy(false);
    }
  }, [clientItems, t, toast]);

  const usage = loadInvoiceUsage();
  const freeRemaining = Math.max(0, INVOICE_FREE_MONTHLY_LIMIT - usage.count);
  const quotaLabel = isPro || isTrial || invoicePlan === "invoice_pro"
    ? t("proUnlimited")
    : invoicePlan === "invoice_tokens"
      ? (invoiceTokenBalance > 0 ? t("fileCount", { count: invoiceTokenBalance }) : t("tokenPackUsed"))
      : `${t("freeQuota")}: ${freeRemaining}/${INVOICE_FREE_MONTHLY_LIMIT}`;
  const planLabel = isPro
    ? t("planLabelPro")
    : isTrial
      ? t("planLabelTrial")
      : invoicePlan === "invoice_pro"
        ? t("planLabelInvoicePro")
        : invoicePlan === "invoice_tokens"
          ? t("planLabelTokens")
          : t("planLabelFree");
  const clientName = activeClient?.name || t("clients");
  const currentItem = clientItems[activeIndex] || null;
  const hasReviewItems = clientItems.some((item) => item.status === "review");
  const showBackupReminder = (() => {
    try {
      const last = Number(localStorage.getItem("ft-invoice-last-backup") || 0);
      if (!last) return items.length >= 5;
      return items.length >= 20 && Date.now() - last > 7 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  })();
  const isSampleData = clients.some((c) => c.id === "sample");
  const isEmptyWorkspace = dataReady && items.length === 0 && !isSampleData;
  const hasClientItems = clientItems.length > 0;
  const hasConfirmedItems = clientItems.some((item) => item.status === "confirmed");
  const quicknavItems: [string, string][] = [[".invoice-upload", t("uploadTitle")]];
  if (hasClientItems) quicknavItems.push([".invoice-review", t("review")]);
  if (hasClientItems || clientTemplates.length) quicknavItems.push([".invoice-templates", t("templates")]);
  if (hasClientItems) quicknavItems.push([".invoice-export", t("exportGroupFile")]);
  if (hasConfirmedItems) quicknavItems.push([".invoice-ledger", t("ledger")]);
  if (hasConfirmedItems) quicknavItems.push([".invoice-compliance", t("complianceTitle")]);
  const scrollToPanel = (selector: string) => {
    document.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (!dataReady) {
    return (
      <div className="tool-loading">
        <div className="spinner" />
        <p>{t("loading")}</p>
      </div>
    );
  }

  return (
    <div className="invoice-workspace">
      <InvoiceHeader
        t={t}
        clientName={clientName}
        planLabel={planLabel}
        quotaLabel={quotaLabel}
        operatorLabel={operatorLabel(operatorProfile)}
        operatorRoleLabel={operatorProfile ? OPERATOR_ROLE_LABELS[operatorProfile.role] : ""}
        onOpenOperator={() => setOperatorSettingsOpen(true)}
      />
      <nav className="invoice-quicknav" aria-label={t("quicknav")}>
        {quicknavItems.map(([selector, label]) => (
          <button key={selector} type="button" onClick={() => scrollToPanel(selector)}>
            {label}
          </button>
        ))}
      </nav>

      {!isEmptyWorkspace && (
        <div className="invoice-stats">
          <button type="button" className="invoice-stat" onClick={() => scrollToPanel(".invoice-ledger")} title={t("statsProcessed")}>            <span className="invoice-stat-icon"><CheckCheck size={14} /></span>
            <div>
              <strong key={stats.processed} className="invoice-stat-bump">{stats.processed}</strong>
              <small>{t("statsProcessed")}</small>
            </div>
          </button>
          <button type="button" className="invoice-stat" onClick={() => scrollToPanel(".invoice-ledger")} title={t("statsMonthAmount")}>
            <span className="invoice-stat-icon"><Table2 size={14} /></span>
            <div>
              <strong>{stats.monthAmount.toLocaleString("ja-JP")}</strong>
              <small>{t("statsMonthAmount")}</small>
            </div>
          </button>
          <button type="button" className="invoice-stat" onClick={() => scrollToPanel(".invoice-ledger")} title={t("statsUnpaid")}>
            <span className="invoice-stat-icon"><AlertTriangle size={14} /></span>
            <div>
              <strong>{stats.unpaid.toLocaleString("ja-JP")}</strong>
              <small>{t("statsUnpaid")}</small>
            </div>
          </button>
          <button type="button" className="invoice-stat" onClick={() => scrollToPanel(".invoice-review")} title={t("statsPending")}>
            <span className="invoice-stat-icon"><Clock size={14} /></span>
            <div>
              <strong>{stats.pending}</strong>
              <small>{t("statsPending")}</small>
            </div>
          </button>
        </div>
      )}

      {(() => {
        const u = loadUsageStats();
        if (!u.processed && !u.imports.imported && !u.imports.failed) return null;
        const m = currentMonthStats(u);
        const correction = correctionRate(u);
        const perDocument = correctionsPerDocument(u);
        const importRate = importSuccessRate(u);
        const hoursSaved = estimateHoursSaved(u.processed);
        return (
          <div className="invoice-ops-metrics" role="group" aria-label={t("opsMetricsTitle")}>
            <span className="invoice-ops-heading">{t("opsMetricsTitle")}</span>
            <div className="invoice-ops-metric">
              <span>{t("opsMonthProcessed")}</span>
              <strong>{m.processed.toLocaleString("ja-JP")}<small>{t("opsUnitCount")}</small></strong>
            </div>
            <div className="invoice-ops-metric">
              <span>{t("opsTotalProcessed")}</span>
              <strong>{u.processed.toLocaleString("ja-JP")}<small>{t("opsUnitCount")}</small></strong>
            </div>
            <div className="invoice-ops-metric">
              <span>{t("opsCorrectionRate")}</span>
              <strong>{correction === null ? t("opsUnknown") : `${Math.round(correction * 100)}%`}</strong>
            </div>
            <div className="invoice-ops-metric">
              <span>{t("opsCorrectionsPerDocument")}</span>
              <strong>{perDocument === null ? t("opsUnknown") : perDocument.toFixed(1)}<small>{perDocument === null ? "" : t("opsUnitFields")}</small></strong>
            </div>
            <div className="invoice-ops-metric">
              <span>{t("opsImportSuccess")}</span>
              <strong>{importRate === null ? t("opsUnknown") : `${Math.round(importRate * 100)}%`}</strong>
            </div>
            <div className="invoice-ops-metric">
              <span>{t("opsTimeSaved")}</span>
              <strong>{hoursSaved.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}<small>{t("opsUnitHours")}</small></strong>
            </div>
            <span className="invoice-ops-note">{t("opsEstimateNote")}</span>
          </div>
        );
      })()}

      <UploadPanel
        t={t}
        filesCount={clientAllItems.length}
        batchName={batchName}
        batches={clientBatches}
        batchCounts={batchCounts}
        activeBatchId={activeBatchId}
        onBatchNameChange={setBatchName}
        onSelectBatch={selectBatch}
        onCreateBatch={() => { createBatch(batchName, activeClientId); toast("success", t("batchCreated")); }}
        onFiles={addFiles}
        onPaste={addFiles}
        onProcess={processAll}
        onTogglePause={togglePause}
        onClear={clearAll}
        trashCount={trashEntries.length}
        onOpenTrash={() => setRecycleOpen(true)}
        onUpgrade={openUpgrade}
        onDemo={() => { if (DEMO_PRO_ENABLED) activatePro(); else openUpgrade(); }}
        processing={processing}
        paused={paused}
        quotaLabel={quotaLabel}
        progress={progress}
      />

      <details className="invoice-help">
        <summary><HelpCircle size={14} /> {t("helpTitle")}</summary>
        <div className="invoice-help-grid">
          <div className="invoice-help-col">
            <h4>{t("helpUsage")}</h4>
            <ol>
              <li>{t("helpStep1")}</li>
              <li>{t("helpStep2")}</li>
              <li>{t("helpStep3")}</li>
              <li>{t("helpStep4")}</li>
              <li>{t("helpStep5")}</li>
            </ol>
          </div>
          <div className="invoice-help-col">
            <h4>{t("helpFaq")}</h4>
            <ul>
              <li><strong>{t("helpQ1")}</strong><p>{t("helpA1")}</p></li>
              <li><strong>{t("helpQ2")}</strong><p>{t("helpA2")}</p></li>
              <li><strong>{t("helpQ3")}</strong><p>{t("helpA3")}</p></li>
            </ul>
          </div>
        </div>
      </details>

      {isEmptyWorkspace && (
        <div className="invoice-sample-banner">
          <span className="invoice-sample-icon"><Sparkles size={14} /></span>
          <div>
            <strong>{t("sampleBannerTitle")}</strong>
            <p>{t("sampleBannerDesc")}</p>
          </div>
          <button className="btn-primary" onClick={loadSampleData}>{t("sampleBannerCta")}</button>
        </div>
      )}
      {isSampleData && (
        <div className="invoice-sample-banner is-sample">
          <span className="invoice-sample-icon"><Sparkles size={14} /></span>
          <div>
            <strong>{t("sampleActiveTitle")}</strong>
            <p>{t("sampleActiveDesc")}</p>
          </div>
          {!isPro && !isTrial && invoicePlan !== "invoice_pro" && (
            <button className="btn-secondary" onClick={openUpgrade}>{t("proValueCta")}</button>
          )}
          <button className="btn-secondary" onClick={removeSampleData}>{t("sampleRemove")}</button>
        </div>
      )}
      {showBackupReminder && (
        <div className="invoice-backup-reminder">
          <AlertTriangle size={14} />
          <span>{t("backupReminder")}</span>
          <button className="btn-secondary" onClick={backupData}>{t("backupNow")}</button>
          <button className="btn-demo" onClick={() => { try { localStorage.setItem("ft-invoice-last-backup", String(Date.now())); } catch {} window.location.reload(); }}>{t("backupDismiss")}</button>
        </div>
      )}
      <ClientPanel
        t={t}
        clients={clients}
        multiClientAllowed={multiClientAllowed}
        activeClientId={activeClientId}
        onSelect={selectClient}
        onCreate={createClient}
        onUpdate={updateClient}
        onDelete={deleteClient}
        onError={(message) => toast("error", message)}
      />
      {hasClientItems && (
        <ReviewPanel
          t={t}
          items={clientItems}
          allItems={clientAllItems}
          duplicates={duplicateMap}
          categoryOptions={categoryOptions}
          activeIndex={activeIndex}
          matchScores={matchScores}
          threshold={threshold}
          lowOnly={lowOnly}
          onThresholdChange={setThreshold}
          onLowOnlyChange={setLowOnly}
          onSelect={setActiveIndex}
          onFieldChange={updateField}
          onDetailRowChange={updateDetailRow}
          onDetailRowAdd={addDetailRow}
          onDetailRowRemove={removeDetailRow}
          onBatchApply={batchApplyField}
          onConfirm={confirmItem}
          onConfirmMany={confirmItems}
          onRevert={revertItem}
          onPrint={printItem}
          onDeleteItem={(itemId) => deleteItems([itemId])}
          onDeleteMany={deleteItems}
          onConfirmAll={confirmHighConfidence}
          onRetry={retryItem}
          onRetryAccurate={retryItemWithAccurateOcr}
          onReplaceFile={replaceItemFile}
          onAttachSource={attachSourceFile}
          onRenderPagePreview={renderPagePreview}
          onMergeDuplicate={mergeDuplicate}
          onMarkDistinct={markDuplicateDistinct}
          onIgnoreDuplicate={ignoreDuplicate}
        />
      )}
      {(hasClientItems || clientTemplates.length > 0) && (
        <TemplatePanel
          t={t}
          templates={clientTemplates}
          clients={clients}
          currentItem={clientItems[activeIndex] || null}
          matchScores={matchScores}
          matchReasons={matchReasons}
          closestScores={closestScores}
          onSaveTemplate={saveTemplate}
          onDeleteTemplate={deleteTemplate}
          onCopyTemplate={copyTemplate}
        />
      )}
      {hasClientItems && (
        <>
          <ExportPanel
            t={t}
            items={clientItems}
            defaultExportFormat={activeClient?.defaultExportFormat ?? "csv"}
            accountingSoftware={activeClient?.accountingSoftware ?? "none"}
            onExportCsv={exportCsv}
            onExportExcel={exportExcel}
            onExportFreee={exportFreee}
            onExportMoneyForward={exportMoneyForward}
            onExportKintone={exportKintone}
            onExportYayoi={exportYayoi}
            onExportEbunsho={exportEbunsho}
            onExportSummary={exportSummary}
            summaryAllowed={summaryAllowed}
            exporting={exporting}
          />
          <ImportPanel
            t={t}
            existingItems={clientAllItems}
            onImportItems={importCsvItems}
            onUndoImport={undoImport}
          />
        </>
      )}
      {hasClientItems && (
        <details className="invoice-tools">
          <summary><Wrench size={14} /> {t("toolsTitle")}</summary>
          <div className="invoice-payment-bar">
        <button type="button" className="btn-secondary" onClick={() => setReconcileOpen(true)}>
          <CircleDollarSign size={14} /> {t("reconcileTitle")}
        </button>
        <button type="button" className="btn-secondary" onClick={openDataSafety}>
          <DatabaseBackup size={14} /> {t("backupAll")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setSyncOpen(true)}>
          <CloudUpload size={14} /> {t("syncShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setApiSyncOpen(true)}>
          <Server size={14} /> {t("apiSyncShort")}
        </button>
        <button type="button" className={"btn-secondary" + (aiConfig?.enabled ? " ai-on" : "")} onClick={() => setAiSettingsOpen(true)}>
          <Cpu size={14} /> {t("aiShort")}{aiConfig?.enabled ? " ✓" : ""}
        </button>
        <button type="button" className="btn-secondary" onClick={exportAudit}>
          <ShieldCheck size={14} /> {t("auditExport")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setAuditTimelineOpen(true)}>
          <Clock size={14} /> {t("auditTimeline")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setAuditEvidenceOpen(true)}>
          <PackageCheck size={14} /> {t("auditPackage")}
        </button>
        <button type="button" className="btn-secondary" onClick={verifyAudit}>
          <CheckCircle2 size={14} /> {t("auditVerify")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setJournalPreviewOpen(true)}>
          <BookOpen size={14} /> {t("journalPreviewShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setAccountMasterOpen(true)}>
          <Tags size={14} /> {t("accountMasterShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setCustomerMasterOpen(true)}>
          <Building2 size={14} /> {t("customerMasterShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setOcrSettingsOpen(true)}>
          <ScanLine size={14} /> {t("ocrSettingsShort")}
        </button>
        <button
          type="button"
          className={"btn-secondary" + (operatorProfile ? "" : " invoice-operator-unset")}
          onClick={() => setOperatorSettingsOpen(true)}
        >
          <UserRound size={14} /> {t("operatorShort")}{operatorProfile ? " ✓" : ""}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setValidationOpen(true)}>
          <ShieldCheck size={14} /> {t("validationShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={monthlyPack}>
          <PackageCheck size={14} /> {t("monthlyPack")}
        </button>
        <button type="button" className="btn-secondary" onClick={exportAuditReport}>
          <ShieldCheck size={14} /> {t("auditReportShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={openAiReport}>
          <Cpu size={14} /> {t("aiReportShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setAiJournalOpen(true)}>
          <Wand2 size={14} /> {t("aiJournalShort")}
        </button>
        <button type="button" className="btn-secondary" onClick={enableNotifications}>
          <Bell size={14} /> {t("notifyShort")}{notificationsEnabled() ? " ✓" : ""}
        </button>
          </div>
        </details>
      )}
      {backupDue() && !backupRemindDismissed && (
        <div className="invoice-backup-remind">
          <span>{t("backupRemind")}</span>
          <button type="button" className="cons-btn ghost" onClick={openDataSafety}>{t("backupRemindCta")}</button>
          <button type="button" className="cons-photo-delete" onClick={() => setBackupRemindDismissed(true)}><X size={14} /></button>
        </div>
      )}
      {hasConfirmedItems && (
        <>
          <LedgerPanel
            t={t}
            items={clientAllItems}
            templates={clientTemplates}
            duplicateMap={duplicateMap}
            clientId={activeClientId}
            lockedMonths={lockedMonths}
            onToggleLockMonth={toggleLockMonth}
            onExportCsv={exportLedger}
            onOpenItem={(itemId) => {
              const idx = clientItems.findIndex((item) => item.id === itemId);
              if (idx >= 0) {
                setActiveIndex(idx);
                scrollToPanel(".invoice-review");
              }
            }}
            onExportSchedule={exportUnpaidSchedule}
            onTogglePayment={togglePayment}
            onExportAllClients={exportAllClientsLedger}
            onExportMonthlyClose={exportMonthlyClose}
            onExportMonthlyClosePdf={(month) => void exportMonthlyClosePdfCb(month)}
          />
          <CompliancePanel
            t={t}
            items={clientItems}
            corrections={clientCorrections}
            issuerMaster={clientIssuerMaster}
            customCategories={clientCustomCategories}
            onAddCustomCategory={addCustomCategory}
            onRemoveCustomCategory={removeCustomCategory}
            metadataConsent={metadataConsent}
            metadataSentCount={metadataSentCount}
            exporting={exporting}
            operatorName={operatorLabel(operatorProfile)}
            operatorRoleLabel={operatorProfile ? OPERATOR_ROLE_LABELS[operatorProfile.role] : ""}
            registrationMatches={registrationMatches}
            registrationLookupBusy={registrationLookupBusy}
            onToggleMetadata={toggleMetadata}
            onDeleteMetadataData={deleteMetadataData}
            onClearCorrections={clearCorrections}
            onDeleteIssuer={deleteIssuer}
            onApplyIssuerMaster={applyIssuerMasterToAll}
            onClearAllData={clearAllData}
            onBackupData={backupData}
            onEncryptedBackup={() => void backupEncrypted()}
            onRestoreData={(file) => void restoreData(file)}
            onEncryptedRestore={(file) => void restoreEncrypted(file)}
            onLookupRegistration={(file) => void lookupRegistration(file)}
            onExportEbunsho={() => void exportEbunsho()}
            onOpenOperator={() => setOperatorSettingsOpen(true)}
          />
        </>
      )}
      {reconcileOpen && (
        <PaymentReconcile t={t} items={clientAllItems} onApply={applyReconcile} onClose={() => setReconcileOpen(false)} />
      )}
      {syncOpen && (
        <SyncModal onClose={() => setSyncOpen(false)} onRestored={() => window.location.reload()} />
      )}
      {apiSyncOpen && (
        <ApiSyncModal onClose={() => setApiSyncOpen(false)} />
      )}
      {aiSettingsOpen && (
        <AiSettingsModal
          onClose={() => setAiSettingsOpen(false)}
          onSaved={() => {
            const next = loadAiConfig();
            setAiConfig(next);
            aiConfigRef.current = next;
          }}
        />
      )}
      {accountMasterOpen && (
        <AccountMasterModal t={t} onClose={() => setAccountMasterOpen(false)} />
      )}
      {customerMasterOpen && (
        <CustomerMasterModal t={t} onClose={() => setCustomerMasterOpen(false)} />
      )}
      {ocrSettingsOpen && (
        <OcrSettingsModal
          onClose={() => setOcrSettingsOpen(false)}
          onOpenAiSettings={() => { setOcrSettingsOpen(false); setAiSettingsOpen(true); }}
        />
      )}
      {operatorSettingsOpen && (
        <OperatorSettingsModal
          t={t}
          profile={operatorProfile}
          onSaved={(next) => {
            applyOperatorProfile(next);
            toast("success", next ? t("operatorSaved") : t("operatorCleared"));
          }}
          onClose={() => setOperatorSettingsOpen(false)}
        />
      )}
      {auditTimelineOpen && (
        <AuditTimelineModal
          t={t}
          items={clientAllItems}
          onExportCsv={exportAudit}
          onVerify={verifyAudit}
          onOpenEvidencePackage={() => {
            setAuditTimelineOpen(false);
            setAuditEvidenceOpen(true);
          }}
          onClose={() => setAuditTimelineOpen(false)}
        />
      )}
      {auditEvidenceOpen && (
        <AuditEvidenceModal
          t={t}
          items={clientAllItems}
          corrections={clientCorrections}
          sourceFileIds={new Set(fileMapRef.current.keys())}
          operator={operatorProfile ? operatorLabel(operatorProfile) : ""}
          onGenerate={exportAuditEvidence}
          onClose={() => setAuditEvidenceOpen(false)}
        />
      )}
      {validationOpen && (
        <DocumentValidationModal t={t} items={clientAllItems} onClose={() => setValidationOpen(false)} />
      )}
      {journalPreviewOpen && (
        <JournalPreviewModal t={t} items={clientAllItems} onClose={() => setJournalPreviewOpen(false)} />
      )}
      {aiReportOpen && (
        <AiReportModal prompt={aiReportPrompt} onClose={() => setAiReportOpen(false)} />
      )}
      {aiJournalOpen && (
        <AiJournalAssistant
          t={t}
          items={clientAllItems}
          onApply={(updates) => {
            setItems((prev) => prev.map((item) => {
              const u = updates.find((x) => x.id === item.id);
              return u ? { ...item, fields: { ...item.fields, category: u.category } } : item;
            }));
          }}
          onClose={() => setAiJournalOpen(false)}
        />
      )}
      {recycleOpen && (
        <RecycleBin
          items={trashEntries}
          onRestore={(id) => void restoreTrashedItems([id])}
          onPurge={(id) => purgeTrashedItems([id])}
          onClose={() => setRecycleOpen(false)}
          confirmPurge={false}
        />
      )}
      {printJob && createPortal(
        <InvoicePrintSheet
          t={t}
          item={printJob.item}
          clientName={activeClient?.name || t("clients")}
          printedAt={printJob.printedAt}
          operator={operatorLabel(operatorProfile)}
        />,
        document.body
      )}
      <footer className="invoice-disclaimer">
        <p>{t("disclaimer")}</p>
        <p>{t("privacyNote")}</p>
      </footer>
      <div className="invoice-mobile-actions">
        <button className="btn-secondary" onClick={() => scrollToPanel(".invoice-upload")}>
          <Upload size={14} /> {t("selectFiles")}
        </button>
        {currentItem ? (
          <button onClick={() => confirmItem(currentItem.id)} disabled={currentItem.status === "confirmed"}>
            <Check size={14} /> {currentItem.status === "confirmed" ? t("confirmed") : t("confirm")}
          </button>
        ) : (
          <button onClick={confirmHighConfidence} disabled={!hasReviewItems}>
            <CheckCheck size={14} /> {t("confirmAll")}
          </button>
        )}
        <button className="btn-secondary" onClick={() => scrollToPanel(".invoice-export")} disabled={!exportable.length}>
          <Download size={14} /> {t("exportNow")}
        </button>
        <button className="btn-secondary" onClick={() => scrollToPanel(".invoice-import")}>
          <FileUp size={14} /> {t("importTitle")}
        </button>
      </div>
    </div>
  );
}
