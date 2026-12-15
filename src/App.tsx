import { useState, useCallback, lazy, Suspense, useEffect, useRef } from 'react';
import type { JSX } from 'react';
import {
  AlertCircle, ArrowLeft, Calculator, ChevronDown, Crown, Diff, Download, Droplets, Factory, FileCode2, FileImage, FileOutput, FileText,
  Files, ImageDown, ImagePlus, Images, Lock, MessageSquareText, Minimize2, ScanLine, ScanText, Scissors, Search, Sheet, ShoppingBag, Sparkles, Stethoscope, Table2, Truck, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BillingContext } from './components/BillingContext';
import { trackEvent } from './lib/analytics';
import { AppLocaleProvider } from './components/AppLocaleProvider';
import DataSafetyProvider from './components/DataSafetyProvider';
import DataSafetyButton from './components/DataSafetyButton';
import { useAppLocale } from './components/useAppLocale';
import { useProTrial } from './components/useProTrial';
import { useCommandPalette } from './components/CommandPalette';
import Home from './components/Home';
import FeedbackModal from './components/FeedbackModal';
import OcrSettingsModal from './components/OcrSettingsModal';
import PricingPage from './components/PricingPage';
import PricingModal from './components/PricingModal';
import LegalPage from './components/LegalPage';
import PrivacyPage from './components/PrivacyPage';
import { DEMO_PRO_ENABLED, TOKEN_PACK_CONVERSIONS } from './config/billing';
import { BOARDS, isBoardOpen, routeForBoard } from './config/boards';
import GlobalSearch from './components/GlobalSearch';
import {
  activateLicense as activateLicenseApi,
  deactivateLicense as deactivateLicenseApi,
  validateLicense,
  clearStoredLicense,
  getStoredLicenseKey,
  getStoredInstanceId,
  getStoredLicensePlan,
  getStoredTokenBalance,
  getStoredInvoiceTokenBalance,
  hasLicenseGrace,
  storeLicense,
  storeLicenseGrace,
  storeLicensePlan,
  storeTokenBalance,
  storeInvoiceTokenBalance,
  type LicensePlan,
  type LicenseResult,
} from './lib/license';
import {
  clearBoardEntitlements,
  loadBoardEntitlements,
  storeBoardEntitlements,
} from './lib/subscriptions';
import './App.css';

const DocxToPdf = lazy(() =>import('./tools/DocxToPdf'));
const DocxToHtml = lazy(() =>import('./tools/DocxToHtml'));
const PdfMerge = lazy(() =>import('./tools/PdfMerge'));
const PdfSplit = lazy(() =>import('./tools/PdfSplit'));
const PdfToImage = lazy(() =>import('./tools/PdfToImage'));
const PdfToDocx = lazy(() =>import('./tools/PdfToDocx'));
const ImageConvert = lazy(() =>import('./tools/ImageConvert'));
const ImageToPdf = lazy(() =>import('./tools/ImageToPdf'));
const OcrTool = lazy(() =>import('./tools/OcrTool'));
const PdfWatermark = lazy(() =>import('./tools/PdfWatermark'));
const PdfTableExtract = lazy(() =>import('./tools/PdfTableExtract'));
const ExcelTools = lazy(() =>import('./tools/ExcelTools'));
const DocDiff = lazy(() =>import('./tools/DocDiff'));
const ImageCompress = lazy(() =>import('./tools/ImageCompress'));
const PdfEncryptDecrypt = lazy(() =>import('./tools/PdfEncryptDecrypt'));
const WebImageExtractor = lazy(() =>import('./tools/WebImageExtractor'));
const InvoiceWorkspace = lazy(() =>import('./app/invoice/InvoiceWorkspace'));
const InvoiceCreator = lazy(() =>import('./app/create/InvoiceCreator'));
const ConstructionWorkspace = lazy(() =>import('./app/construction/ConstructionWorkspace'));
const CareWorkspace = lazy(() =>import('./app/care/CareWorkspace'));
const LogisticsWorkspace = lazy(() =>import('./app/logistics/LogisticsWorkspace'));
const RetailWorkspace = lazy(() =>import('./app/retail/RetailWorkspace'));
const FreeOcrPage = lazy(() =>import('./app/ocr/FreeOcrPage'));

interface ToolDef {
  id: string; name: string; icon: LucideIcon; desc: string; section: string;
  component: React.LazyExoticComponent<() =>JSX.Element>;
}

const FREE_TOOLS: ToolDef[] = [
  { id: 'docx2pdf', name: 'WordをPDFに変換', icon: FileText, desc: '書式を保ったままWord文書をPDFへ', section: 'Free', component: DocxToPdf },
  { id: 'pdf2docx', name: 'PDFをWordに変換', icon: FileOutput, desc: 'PDFのテキストを編集可能なWordへ', section: 'Free', component: PdfToDocx },
  { id: 'docx2html', name: 'WordをHTML/TXTに', icon: FileCode2, desc: 'WordをWebページまたはテキストに書き出し', section: 'Free', component: DocxToHtml },
  { id: 'merge', name: 'PDFを結合', icon: Files, desc: '複数のPDFを1つにまとめる', section: 'Free', component: PdfMerge },
  { id: 'split', name: 'PDFを分割', icon: Scissors, desc: 'PDFをページ単位で分割', section: 'Free', component: PdfSplit },
  { id: 'pdf2img', name: 'PDFを画像に変換', icon: FileImage, desc: 'PDFページを高解像度PNGに', section: 'Free', component: PdfToImage },
  { id: 'img2pdf', name: '画像をPDFに変換', icon: Images, desc: 'PNG/JPEG/WebP/BMPをPDFに', section: 'Free', component: ImageToPdf },
  { id: 'imgconvert', name: '画像形式を変換', icon: ImagePlus, desc: 'PNG/JPEG/WebP/BMPを一括変換', section: 'Free', component: ImageConvert },
  { id: 'webimages', name: 'Web画像抽出', icon: ImageDown, desc: 'ページ内の画像をまとめて取得', section: 'Free', component: WebImageExtractor },
];

const PRO_TOOLS: ToolDef[] = [
  { id: 'ocr', name: 'OCR文字認識', icon: ScanText, desc: 'スキャン画像からテキストを抽出', section: 'Pro', component: OcrTool },
  { id: 'watermark', name: 'PDF透かし', icon: Droplets, desc: 'PDFに斜めの透かしを追加', section: 'Pro', component: PdfWatermark },
  { id: 'tableextract', name: 'PDF表抽出', icon: Table2, desc: 'PDFの表をExcelに抽出', section: 'Pro', component: PdfTableExtract },
  { id: 'excel', name: 'Excelツール', icon: Sheet, desc: 'XLSX/CSV/JSONを相互変換', section: 'Pro', component: ExcelTools },
  { id: 'diff', name: '文書差分', icon: Diff, desc: '文書を並べて差分をハイライト', section: 'Pro', component: DocDiff },
  { id: 'compress', name: '画像圧縮', icon: Minimize2, desc: '画質を保ってファイルサイズを削減', section: 'Pro', component: ImageCompress },
  { id: 'pdfencrypt', name: 'PDF暗号化・解除', icon: Lock, desc: 'パスワードを付与または解除', section: 'Pro', component: PdfEncryptDecrypt },
];

const allTools = [...FREE_TOOLS, ...PRO_TOOLS];
const cardTools = allTools.map((t) =>({ id: t.id, name: t.name, icon: t.icon, desc: t.desc, section: t.section }));

const BOARD_MENU_ICONS: Record<string, LucideIcon> = {
  calculator: Calculator,
  factory: Factory,
  stethoscope: Stethoscope,
  truck: Truck,
  shopping: ShoppingBag,
};

const BOARD_ROUTES = new Set(["invoice", "construction", "care", "logistics", "retail"]);
function isBoardRoute(active: string | null): boolean {
  return !!active && BOARD_ROUTES.has(active);
}

const STATIC_ROUTES: Record<string, string | null> = {
  "/pricing": "pricing",
  "/legal": "legal",
  "/privacy": "privacy",
  "/invoice": "invoice",
  "/create": "create",
  "/construction": "construction",
  "/care": "care",
  "/logistics": "logistics",
  "/retail": "retail",
  "/ocr-free": "ocr-free",
};

function parseHash(): string | null {
  const raw = window.location.hash.replace(/^#/, "").replace(/\/+$/, "") || "/";
  if (raw === "/" || raw === "") return null;
  const toolMatch = /^\/tool\/([a-z0-9-]+)$/i.exec(raw);
  if (toolMatch) {
    const id = toolMatch[1].toLowerCase();
    return allTools.some((t) =>t.id === id) ? id : null;
  }
  return STATIC_ROUTES[raw.toLowerCase()] ?? null;
}

function activeToHash(active: string | null): string {
  if (!active) return "#/";
  if (active === "pricing" || active === "legal" || active === "privacy" || active === "invoice" || active === "create" || active === "construction" || active === "care" || active === "logistics" || active === "retail" || active === "ocr-free") return "#/" + active;
  return "#/tool/" + active;
}

const DEFAULT_DESCRIPTION = "業種AI - 請求書・領収書やファイルを端末内で処理する変換ツール。アップロード不要・プライベート・高速。";
const RECENT_TOOLS_KEY = "ft-recent-tools";

function readRecentTools(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

function resolveLicensePlan(plan?: string): LicensePlan {
  if (plan === "tokens" || plan === "invoice_pro" || plan === "invoice_tokens" || plan === "board") {
    return plan;
  }
  return "pro";
}

function isExplicitLicenseRejection(result: LicenseResult): boolean {
  const status = result.serverStatus;
  if (!result.checked || result.valid) return false;
  if (!status) return true;
  return status < 500 && status !== 408 && status !== 429;
}

function Loading() {
  return (
    <div className="app-loading">
      <span className="logo-mark">業</span>
      <div className="spinner" />
      <p>読み込み中...</p>
    </div>
  );
}

function AppInner() {
  const { t } = useAppLocale();
  const { remaining, recordUse, limit, isTrial, trialEndsAt, trialOver } = useProTrial();
  const [active, setActive] = useState<string | null>(() => parseHash());
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [ocrSettingsOpen, setOcrSettingsOpen] = useState(false);
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const boardMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!boardMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (boardMenuRef.current && !boardMenuRef.current.contains(e.target as Node)) {
        setBoardMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [boardMenuOpen]);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const [isPro, setIsPro] = useState(() => DEMO_PRO_ENABLED && localStorage.getItem('ft-pro-active') === '1');
  const [licenseKey, setLicenseKey] = useState<string | null>(() => getStoredLicenseKey());
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licensePlan, setLicensePlan] = useState<LicensePlan | null>(() => getStoredLicensePlan());
  const [boardEntitlements, setBoardEntitlements] = useState(() => loadBoardEntitlements());
  const [tokenBalance, setTokenBalance] = useState(() => getStoredTokenBalance());
  const [invoiceTokenBalance, setInvoiceTokenBalance] = useState(() => getStoredInvoiceTokenBalance());
  const [recentTools, setRecentTools] = useState<string[]>(readRecentTools);
  const [checkoutSuccess] = useState(
    () => new URLSearchParams(window.location.search).get("checkout") === "success"
  );
  const hasPaidTokenPlan = licensePlan === "tokens";
  const isTokenUser = hasPaidTokenPlan;

  useEffect(() => {
    localStorage.removeItem("ft-theme");
    document.documentElement.removeAttribute("data-theme");
  }, []);

  // アクセシビリティ: Esc で最前面のモーダル/ドロワーを閉じる（全モーダル共通）。
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const backdrops = document.querySelectorAll<HTMLElement>(".cons-modal-backdrop");
      const top = backdrops[backdrops.length - 1];
      if (top) {
        e.preventDefault();
        top.click();
        return;
      }
      setBoardMenuOpen(false);
      setGlobalSearchOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") trackEvent("pwa_installed");
    setInstallPrompt(null);
  };

  const navigate = useCallback((id: string | null) => {
    setActive(id);
    const hash = activeToHash(id);
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setActive(parseHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    if (!checkoutSuccess) return;
    trackEvent("checkout_success");
    navigate("pricing");
    const url = new URL(window.location.href);
    url.searchParams.delete("checkout");
    window.history.replaceState({}, "", url);
  }, [checkoutSuccess, navigate]);

  useEffect(() => {
    if (!DEMO_PRO_ENABLED) localStorage.removeItem('ft-pro-active');
    const storedKey = getStoredLicenseKey();
    const cachedBoards = loadBoardEntitlements();
    setBoardEntitlements(cachedBoards);
    if (!storedKey) {
      if (cachedBoards.length) {
        clearBoardEntitlements();
        setBoardEntitlements([]);
      }
      return;
    }
    if (hasLicenseGrace()) {
      const storedPlan = getStoredLicensePlan();
      if (storedPlan === "tokens" || storedPlan === "invoice_tokens") {
        storeBoardEntitlements([]);
        setBoardEntitlements([]);
        setLicensePlan(storedPlan);
        return;
      }
      if (storedPlan === "pro" || storedPlan === "invoice_pro") {
        storeBoardEntitlements([]);
        setBoardEntitlements([]);
        setLicensePlan(storedPlan);
        setIsPro(true);
        return;
      }
      if (storedPlan === "board" && cachedBoards.length) {
        setLicensePlan("board");
        setIsPro(false);
        return;
      }
      // プラン不明・欠落の場合はグレースを信用せずサーバー検証へ。
    }
    setLicenseBusy(true);
    validateLicense(storedKey, getStoredInstanceId() || undefined)
      .then((result) => {
        if (result.valid) {
          storeLicenseGrace();
          const plan = resolveLicensePlan(result.plan);
          const boards = result.boards ?? [];
          storeBoardEntitlements(boards);
          setBoardEntitlements(boards);
          setLicensePlan(plan);
          storeLicensePlan(plan);
          setIsPro(plan === "pro");
        } else if (isExplicitLicenseRejection(result)) {
          clearStoredLicense();
          setLicenseKey(null);
          setLicensePlan(null);
          setBoardEntitlements([]);
          setTokenBalance(0);
          setInvoiceTokenBalance(0);
          setIsPro(false);
        }
      })
      .finally(() => setLicenseBusy(false));
  }, []);

  const openUpgrade = useCallback(() => {
    trackEvent("upgrade_opened");
    setUpgradeOpen(true);
  }, []);

  const recordRecentTool = useCallback((id: string) => {
    setRecentTools((prev) => {
      const next = [id, ...prev.filter((tool) => tool !== id)].slice(0, 5);
      try {
        localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const activatePro = useCallback(() => {
    if (!DEMO_PRO_ENABLED) {
      openUpgrade();
      return;
    }
    setIsPro(true);
    localStorage.setItem('ft-pro-active', '1');
    setUpgradeOpen(false);
  }, [openUpgrade]);

  const consumeInvoiceToken = useCallback(() => {
    const next = Math.max(0, getStoredInvoiceTokenBalance() - 1);
    storeInvoiceTokenBalance(next);
    setInvoiceTokenBalance(next);
    return next;
  }, []);

  const consumeProUse = useCallback(() => {
    if (isPro || isTrial) return true;
    if (hasPaidTokenPlan) {
      const before = getStoredTokenBalance();
      if (before <= 0) return false;
      const next = before - 1;
      storeTokenBalance(next);
      setTokenBalance(next);
      return true;
    }
    return recordUse();
  }, [hasPaidTokenPlan, isPro, isTrial, recordUse]);

  const activateLicense = useCallback(async (key: string) => {
    setLicenseBusy(true);
    const result = await activateLicenseApi(key);
    if (result.valid) {
      trackEvent("license_activated", { plan: result.plan || "pro" });
      storeLicense(key, result.instanceId || "");
      storeLicenseGrace();
      const plan = resolveLicensePlan(result.plan);
      const boards = result.boards ?? [];
      storeBoardEntitlements(boards);
      setBoardEntitlements(boards);
      storeLicensePlan(plan);
      setLicensePlan(plan);
      setLicenseKey(key);
      if (plan === "tokens") {
        setTokenBalance(TOKEN_PACK_CONVERSIONS);
        storeTokenBalance(TOKEN_PACK_CONVERSIONS);
        setInvoiceTokenBalance(0);
        storeInvoiceTokenBalance(0);
        setIsPro(false);
      } else if (plan === "invoice_pro") {
        setTokenBalance(0);
        storeTokenBalance(0);
        setInvoiceTokenBalance(0);
        storeInvoiceTokenBalance(0);
        setIsPro(false);
      } else if (plan === "invoice_tokens") {
        setTokenBalance(0);
        storeTokenBalance(0);
        setInvoiceTokenBalance(TOKEN_PACK_CONVERSIONS);
        storeInvoiceTokenBalance(TOKEN_PACK_CONVERSIONS);
        setIsPro(false);
      } else if (plan === "board") {
        setTokenBalance(0);
        storeTokenBalance(0);
        setInvoiceTokenBalance(0);
        storeInvoiceTokenBalance(0);
        setIsPro(false);
      } else {
        setTokenBalance(0);
        storeTokenBalance(0);
        setInvoiceTokenBalance(0);
        storeInvoiceTokenBalance(0);
        setIsPro(true);
      }
      setUpgradeOpen(false);
    }
    setLicenseBusy(false);
    return result.valid;
  }, []);

  const deactivateLicense = useCallback(async () => {
    const key = getStoredLicenseKey();
    const instanceId = getStoredInstanceId();
    setLicenseBusy(true);
    if (key && instanceId) {
      await deactivateLicenseApi(key, instanceId).catch(() => {});
    }
    clearStoredLicense();
    setLicenseKey(null);
    setLicensePlan(null);
    setBoardEntitlements([]);
    setTokenBalance(0);
    setInvoiceTokenBalance(0);
    setIsPro(false);
    setLicenseBusy(false);
  }, []);

  const removeLicense = useCallback(() => {
    clearStoredLicense();
    setLicenseKey(null);
    setLicensePlan(null);
    setBoardEntitlements([]);
    setTokenBalance(0);
    setInvoiceTokenBalance(0);
    setIsPro(false);
  }, []);

  const cmdItems = allTools.map((t) =>({ id: t.id, name: t.name, icon: t.icon, desc: t.desc, section: t.section }));
  const { modal: cmdModal, hint: cmdHint } = useCommandPalette(cmdItems, (id) =>handleToolClick(id), recentTools);

  const handleToolClick = useCallback((id: string) =>{
    if (id === 'pricing') { navigate('pricing'); return; }
    if (active === id) { navigate(id); return; }
    trackEvent("tool_opened", { tool: id });
    const isProTool = PRO_TOOLS.some((t) =>t.id === id);
    if (isProTool && !isPro && !isTrial) {
      const hasUse = hasPaidTokenPlan ? tokenBalance > 0 : remaining > 0;
      if (!hasUse) {
        openUpgrade();
        return;
      }
    }
    if (allTools.some((tool) => tool.id === id)) recordRecentTool(id);
    navigate(id);
  }, [active, hasPaidTokenPlan, isPro, isTrial, navigate, openUpgrade, recordRecentTool, remaining, tokenBalance]);

  const goHome = () =>navigate(null);
  const activeTool = allTools.find((t) =>t.id === active);
  const activeIsProTool = active !== null && PRO_TOOLS.some((t) =>t.id === active);
  const canOpenProTool = isPro || isTrial || (hasPaidTokenPlan ? tokenBalance > 0 : remaining > 0);

  useEffect(() => {
    const tool = activeTool;
    const title = tool
      ? tool.name + " - " + t("appName")
      : active === "pricing"
        ? t("plans") + " - " + t("appName")
        : active === "legal"
          ? t("terms") + " / " + t("privacy") + " - " + t("appName")
          : active === "create"
            ? t("createDoc") + " - " + t("appName")
          : active === "invoice"
            ? "請求書・領収書AI - " + t("appName")
          : active === "ocr-free"
            ? t("freeOcrMetaTitle") + " - " + t("appName")
          : t("appName") + " - " + t("appSubtitle");
    document.title = title;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", active === "ocr-free" ? t("freeOcrMetaDesc") : tool?.desc || DEFAULT_DESCRIPTION);
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      const base = ((import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin).replace(/\/+$/, "");
      canonical.setAttribute("href", active === "ocr-free" ? `${base}/seo/free-ocr.html` : `${base}/`);
    }
  }, [active, activeTool, t]);

  const billing = {
    isPro,
    isTrial,
    trialEndsAt,
    remaining,
    limit,
    fileSizeMB: isPro || isTrial || (hasPaidTokenPlan && tokenBalance > 0) || licensePlan === "invoice_pro" || licensePlan === "invoice_tokens" ? 200 : 20,
    openUpgrade,
    activatePro,
    isTokenUser,
    tokenBalance,
    licenseKey,
    licenseBusy,
    activateLicense,
    deactivateLicense,
    removeLicense,
    boardEntitlements,
    invoicePlan: licensePlan === "invoice_pro" || licensePlan === "invoice_tokens" ? licensePlan : null,
    invoiceTokenBalance,
    consumeInvoiceToken,
    consumeProUse,
  };

  return (
    <BillingContext.Provider value={billing}>
      <div className={'app' + (active === 'invoice' ? ' app-has-bottom-bar' : '') + (active === null ? ' app-home' : '')}>
        <a className="skip-link" href="#main-content">{t("skipToContent")}</a>
        {cmdModal}
        {cmdHint}
        <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
        {ocrSettingsOpen && <OcrSettingsModal onClose={() => setOcrSettingsOpen(false)} />}
        <PricingModal
          open={upgradeOpen}
          isPro={isPro}
          isTrial={isTrial}
          isTokenUser={isTokenUser}
          tokenBalance={tokenBalance}
          remaining={remaining}
          limit={limit}
          onClose={() =>setUpgradeOpen(false)}
          onActivatePro={activatePro}
        />
        <header className='topnav'>
          <div className='topnav-brand' role="button" tabIndex={0} onClick={goHome} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") goHome(); }}>
            <span className='logo-mark'>業</span>
            <span className='topnav-brand-text'>
              <strong>{t("appName")}</strong>
              <small>{t("appSubtitle")}</small>
            </span>
          </div>
          <nav className='topnav-links' aria-label={t("mainNav")}>
            <button className={'topnav-link ' + (active === null ? 'active' : '')} aria-current={active === null ? 'page' : undefined} onClick={goHome}>{t("home")}</button>
            <button className={'topnav-link ' + (active === 'create' ? 'active' : '')} aria-current={active === 'create' ? 'page' : undefined} onClick={() =>navigate('create')}>{t("createDoc")}</button>
            <div className="topnav-board" ref={boardMenuRef}>
              <button
                className={'topnav-link board-trigger' + (isBoardRoute(active) ? ' active' : '')}
                aria-haspopup="true"
                aria-expanded={boardMenuOpen}
                onClick={() => setBoardMenuOpen((o) => !o)}
              >
                {t("navBoards")} <ChevronDown size={12} className={"board-chevron" + (boardMenuOpen ? " open" : "")} />
              </button>
              {boardMenuOpen && (
                <div className="board-menu" role="menu">
                  {BOARDS.map((b) => {
                    const route = routeForBoard(b);
                    const Icon = BOARD_MENU_ICONS[b.icon] || Calculator;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        role="menuitem"
                        className={"board-menu-item" + (route && active === route ? " current" : "")}
                        onClick={() => {
                          setBoardMenuOpen(false);
                          if (route) navigate(route);
                        }}
                      >
                        <span className="board-menu-icon"><Icon size={14} /></span>
                        <span className="board-menu-name">{b.name}</span>
                        {b.status === "beta" ? <em>β</em> : isBoardOpen(b) ? null : <em className="muted">{t("boardPlanned")}</em>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button className={'topnav-link ' + (active === 'pricing' ? 'active' : '')} aria-current={active === 'pricing' ? 'page' : undefined} onClick={() =>navigate('pricing')}>{t("plans")}{isPro && <span className='topnav-pro'>{t("active")}</span>}</button>
          </nav>
          <div className='topnav-actions'>
            {active !== null && (
              <span className='topnav-plan' title={isPro || isTrial ? t("proActiveDevice") : isTokenUser ? t("tokenPackActive") : t("freeLeftToday", { done: remaining, limit })}>
                {isPro || isTrial ? <><Crown size={14} /> Pro</> : isTokenUser ? <><Zap size={14} /> {tokenBalance}</> : <><Zap size={14} /> {remaining}/{limit}</>}
              </span>
            )}
            {installPrompt && (
              <button className='topnav-install' type="button" onClick={installApp} title="アプリをインストール" aria-label="アプリをインストール">
                <Download size={14} /> インストール
              </button>
            )}
            <DataSafetyButton />
            <button className='topnav-search' type="button" onClick={() => setOcrSettingsOpen(true)} title={t("ocrSettingsShort")} aria-label={t("ocrSettingsShort")}>
              <ScanLine size={16} />
            </button>
            <button className='topnav-search' type="button" onClick={() => setGlobalSearchOpen(true)} title={t("globalSearchPlaceholder")} aria-label={t("globalSearchPlaceholder")}>
              <Search size={16} />
            </button>
            <button className='topnav-feedback' type="button" onClick={() => setFeedbackOpen(true)} title="フィードバック" aria-label="フィードバック">
              <MessageSquareText size={14} />
            </button>
          </div>
        </header>

        {(isTrial || trialOver) && !isPro && (
          <div className={"trial-strip" + (trialOver ? " over" : "")}>
            {isTrial && trialEndsAt ? (
              <>
                <Sparkles size={14} />
                <span>
                  {t("trialDaysLeft", {
                    days: Math.max(1, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86400000)),
                  })}
                </span>
              </>
            ) : (
              <>
                <AlertCircle size={14} />
                <span>{t("trialEnded")}</span>
              </>
            )}
            <button onClick={() => navigate('pricing')}>{t("trialEndedCta")}</button>
          </div>
        )}

        <main id="main-content" className={'main' + (active === null ? ' main-home' : '')}>
          <Suspense fallback={<Loading />}>
            {active === null ? (
              <Home
                tools={cardTools}
                onSelect={handleToolClick}
                onUpgrade={() =>navigate('pricing')}
                proRemaining={remaining}
                proLimit={limit}
                isPro={isPro}
                isTrial={isTrial}
                trialEndsAt={trialEndsAt}
                isTokenUser={isTokenUser}
                tokenBalance={tokenBalance}
                onInvoice={() =>navigate('invoice')}
                onCreate={() =>navigate('create')}
                onPrivacy={() =>navigate('privacy')}
                onFreeOcr={() => navigate('ocr-free')}
                onQuickCapture={() => {
                  try {
                    sessionStorage.setItem("ft-open-camera", "1");
                  } catch {}
                  navigate('invoice');
                }}
                onOpenBoard={(board) => {
                  const route = routeForBoard(board);
                  if (route) {
                    navigate(route);
                  } else {
                    try {
                      sessionStorage.setItem("ft-board-plans", "1");
                    } catch {}
                    navigate('pricing');
                  }
                }}
                recentIds={recentTools}
              />
            ) : active === 'create' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <InvoiceCreator />
              </div>
            ) : active === 'pricing' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <PricingPage
                  isPro={isPro}
                  isTrial={isTrial}
                  isTokenUser={isTokenUser}
                  onActivatePro={activatePro}
                  onOpenBoard={(board) => {
                    const route = routeForBoard(board);
                    if (route) navigate(route);
                  }}
                  checkoutSuccess={checkoutSuccess}
                />
              </div>
            ) : active === 'invoice' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <InvoiceWorkspace />
              </div>
            ) : active === 'construction' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <ConstructionWorkspace onOpenCreator={() => navigate('create')} />
              </div>
            ) : active === 'care' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <CareWorkspace onOpenCreator={() => navigate('create')} />
              </div>
            ) : active === 'logistics' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <LogisticsWorkspace onOpenCreator={() => navigate('create')} />
              </div>
            ) : active === 'retail' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <RetailWorkspace />
              </div>
            ) : active === 'ocr-free' ? (
              <FreeOcrPage />
            ) : active === 'legal' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <LegalPage />
              </div>
            ) : active === 'privacy' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                <PrivacyPage />
              </div>
            ) : (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={14} /> {t("backHome")}</button>
                {activeTool && (activeIsProTool && !canOpenProTool ? (
                  <div className="tool-page pro-gate">
                    <h2>{activeTool.name}</h2>
                    <p>{t("proToolLocked")}</p>
                    <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("proToolLockedDesc")}</p>
                    <button onClick={openUpgrade}>{t("upgradeToPro")}</button>
                  </div>
                ) : (
                  <activeTool.component />
                ))}
              </div>
            )}
          </Suspense>
        </main>
        <footer className="app-footer">
          <div className="app-footer-inner">
            <a href="#/legal">利用規約・プライバシー・特定商取引法・返金ポリシー・免責事項</a>
            <span>{t("filesStayLocal")}</span>
          </div>
        </footer>
        <GlobalSearch open={globalSearchOpen} onClose={() => setGlobalSearchOpen(false)} />
      </div>
    </BillingContext.Provider>
  );
}

export default function App() {
  return (
    <AppLocaleProvider>
      <DataSafetyProvider>
        <AppInner />
      </DataSafetyProvider>
    </AppLocaleProvider>
  );
}
