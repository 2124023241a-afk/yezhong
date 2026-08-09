import { useState, useCallback, lazy, Suspense, useEffect } from 'react';
import type { JSX } from 'react';
import {
  ArrowLeft, ChevronLeft, ChevronRight, Crown, Diff, Droplets, FileCode2, FileImage, FileOutput, FileText,
  Files, Home, ImageDown, ImagePlus, Images, Layers, Lock, Minimize2, Moon, ScanText, Scissors, Sheet, Sun, Table2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BillingContext } from './components/BillingContext';
import { ThemeProvider, useTheme } from './components/ThemeProvider';
import { useProTrial } from './components/useProTrial';
import { useCommandPalette } from './components/CommandPalette';
import Dashboard from './components/Dashboard';
import PricingPage from './components/PricingPage';
import PricingModal from './components/PricingModal';
import LegalPage from './components/LegalPage';
import { DEMO_PRO_ENABLED, TOKEN_PACK_CONVERSIONS } from './config/billing';
import {
  activateLicense as activateLicenseApi,
  deactivateLicense as deactivateLicenseApi,
  validateLicense,
  clearStoredLicense,
  getStoredLicenseKey,
  getStoredInstanceId,
  getStoredLicensePlan,
  getStoredTokenBalance,
  hasLicenseGrace,
  storeLicense,
  storeLicenseGrace,
  storeLicensePlan,
  storeTokenBalance,
} from './lib/license';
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

interface ToolDef {
  id: string; name: string; icon: LucideIcon; desc: string; section: string;
  component: React.LazyExoticComponent<() =>JSX.Element>;
}

const FREE_TOOLS: ToolDef[] = [
  { id: 'docx2pdf', name: 'Word to PDF', icon: FileText, desc: 'Convert Word documents to PDF with full formatting', section: 'Free', component: DocxToPdf },
  { id: 'pdf2docx', name: 'PDF to Word', icon: FileOutput, desc: 'Extract text from PDF into editable Word document', section: 'Free', component: PdfToDocx },
  { id: 'docx2html', name: 'Word to HTML/TXT', icon: FileCode2, desc: 'Export Word as web page or plain text', section: 'Free', component: DocxToHtml },
  { id: 'merge', name: 'Merge PDFs', icon: Files, desc: 'Combine multiple PDF files into one document', section: 'Free', component: PdfMerge },
  { id: 'split', name: 'Split PDF', icon: Scissors, desc: 'Split PDF into individual pages', section: 'Free', component: PdfSplit },
  { id: 'pdf2img', name: 'PDF to Images', icon: FileImage, desc: 'Render PDF pages as high-res PNG images', section: 'Free', component: PdfToImage },
  { id: 'img2pdf', name: 'Images to PDF', icon: Images, desc: 'Combine images into a single PDF document', section: 'Free', component: ImageToPdf },
  { id: 'imgconvert', name: 'Image Convert', icon: ImagePlus, desc: 'Convert between PNG, JPEG, WebP, BMP', section: 'Free', component: ImageConvert },
  { id: 'webimages', name: 'Web Image Extractor', icon: ImageDown, desc: 'Extract all images from the current page', section: 'Free', component: WebImageExtractor },
];

const PRO_TOOLS: ToolDef[] = [
  { id: 'ocr', name: 'OCR Recognition', icon: ScanText, desc: 'Extract text from scanned images (CN+EN)', section: 'Pro', component: OcrTool },
  { id: 'watermark', name: 'PDF Watermark', icon: Droplets, desc: 'Add diagonal text watermarks to PDFs', section: 'Pro', component: PdfWatermark },
  { id: 'tableextract', name: 'PDF Table Extract', icon: Table2, desc: 'Extract tables from PDF to Excel', section: 'Pro', component: PdfTableExtract },
  { id: 'excel', name: 'Excel Tools', icon: Sheet, desc: 'Convert XLSX to CSV to JSON', section: 'Pro', component: ExcelTools },
  { id: 'diff', name: 'Document Diff', icon: Diff, desc: 'Compare docs side-by-side with highlights', section: 'Pro', component: DocDiff },
  { id: 'compress', name: 'Image Compress', icon: Minimize2, desc: 'Reduce image file size, preserve quality', section: 'Pro', component: ImageCompress },
  { id: 'pdfencrypt', name: 'PDF Encrypt / Decrypt', icon: Lock, desc: 'Password-protect PDFs or remove passwords', section: 'Pro', component: PdfEncryptDecrypt },
];

const allTools = [...FREE_TOOLS, ...PRO_TOOLS];
const cardTools = allTools.map((t) =>({ id: t.id, name: t.name, icon: t.icon, desc: t.desc, section: t.section }));

const STATIC_ROUTES: Record<string, string | null> = {
  "/pricing": "pricing",
  "/legal": "legal",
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
  if (active === "pricing" || active === "legal") return "#/" + active;
  return "#/tool/" + active;
}

const DEFAULT_DESCRIPTION = "FormatToolkit - All-in-one file format converter. Convert DOCX, PDF, images and more. 100% client-side, private and fast.";

function Loading() { return <div className='tool-loading'><div className='spinner' /><p>Loading...</p></div>; }

function AppInner() {
  const { theme, toggle: toggleTheme } = useTheme();
  const { remaining, checkAndUse, limit, isTrial, trialEndsAt } = useProTrial();
  const [active, setActive] = useState<string | null>(() => parseHash());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [isPro, setIsPro] = useState(() => DEMO_PRO_ENABLED && localStorage.getItem('ft-pro-active') === '1');
  const [licenseKey, setLicenseKey] = useState<string | null>(() => getStoredLicenseKey());
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licensePlan, setLicensePlan] = useState<"pro" | "tokens" | null>(() => getStoredLicensePlan());
  const [tokenBalance, setTokenBalance] = useState(() => getStoredTokenBalance());
  const [checkoutSuccess] = useState(
    () => new URLSearchParams(window.location.search).get("checkout") === "success"
  );
  const hasPaidTokenPlan = licensePlan === "tokens";
  const isTokenUser = hasPaidTokenPlan;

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
    navigate("pricing");
    const url = new URL(window.location.href);
    url.searchParams.delete("checkout");
    window.history.replaceState({}, "", url);
  }, [checkoutSuccess, navigate]);

  useEffect(() => {
    if (!DEMO_PRO_ENABLED) localStorage.removeItem('ft-pro-active');
    const storedKey = getStoredLicenseKey();
    if (!storedKey) return;
    if (hasLicenseGrace()) {
      const plan = getStoredLicensePlan() === "tokens" ? "tokens" : "pro";
      setLicensePlan(plan);
      if (plan === "tokens") {
        setIsPro(false);
      } else {
        setIsPro(true);
      }
      return;
    }
    setLicenseBusy(true);
    validateLicense(storedKey, getStoredInstanceId() || undefined)
      .then((result) => {
        if (result.valid) {
          storeLicenseGrace();
          const plan = result.plan === "tokens" ? "tokens" : "pro";
          setLicensePlan(plan);
          storeLicensePlan(plan);
          if (plan === "tokens") {
            setIsPro(false);
          } else {
            setIsPro(true);
          }
        }
      })
      .finally(() => setLicenseBusy(false));
  }, []);

  const openUpgrade = useCallback(() => setUpgradeOpen(true), []);
  const activatePro = useCallback(() => {
    if (!DEMO_PRO_ENABLED) {
      openUpgrade();
      return;
    }
    setIsPro(true);
    localStorage.setItem('ft-pro-active', '1');
    setUpgradeOpen(false);
  }, [openUpgrade]);

  const activateLicense = useCallback(async (key: string) => {
    setLicenseBusy(true);
    const result = await activateLicenseApi(key);
    if (result.valid) {
      storeLicense(key, result.instanceId || "");
      storeLicenseGrace();
      const plan = result.plan === "tokens" ? "tokens" : "pro";
      storeLicensePlan(plan);
      setLicensePlan(plan);
      setLicenseKey(key);
      if (plan === "tokens") {
        setTokenBalance(TOKEN_PACK_CONVERSIONS);
        storeTokenBalance(TOKEN_PACK_CONVERSIONS);
        setIsPro(false);
      } else {
        setTokenBalance(0);
        storeTokenBalance(0);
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
    setTokenBalance(0);
    setIsPro(false);
    setLicenseBusy(false);
  }, []);

  const removeLicense = useCallback(() => {
    clearStoredLicense();
    setLicenseKey(null);
    setLicensePlan(null);
    setTokenBalance(0);
    setIsPro(false);
  }, []);

  const cmdItems = allTools.map((t) =>({ id: t.id, name: t.name, icon: t.icon, desc: t.desc, section: t.section }));
  const { modal: cmdModal, hint: cmdHint } = useCommandPalette(cmdItems, (id) =>handleToolClick(id));

  const handleToolClick = useCallback((id: string) =>{
    if (id === 'pricing') { navigate('pricing'); return; }
    if (active === id) { navigate(id); return; }
    const isProTool = PRO_TOOLS.some((t) =>t.id === id);
    if (isProTool && !isPro && !isTrial) {
      if (hasPaidTokenPlan) {
        if (tokenBalance > 0) {
          const next = Math.max(0, tokenBalance - 1);
          setTokenBalance(next);
          storeTokenBalance(next);
          navigate(id);
        } else {
          openUpgrade();
        }
      } else if (checkAndUse(id)) {
        navigate(id);
      } else {
        openUpgrade();
      }
      return;
    }
    navigate(id);
  }, [active, checkAndUse, hasPaidTokenPlan, isPro, isTrial, navigate, openUpgrade, tokenBalance]);

  const goHome = () =>navigate(null);
  const activeTool = allTools.find((t) =>t.id === active);

  useEffect(() => {
    const tool = activeTool;
    const title = tool
      ? tool.name + " - FormatToolkit"
      : active === "pricing"
        ? "Pro Plans - FormatToolkit"
        : active === "legal"
          ? "Privacy, Terms & Refunds - FormatToolkit"
          : "FormatToolkit - File Format Converter";
    document.title = title;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", tool?.desc || DEFAULT_DESCRIPTION);
  }, [active, activeTool]);

  const themeIcon = theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />;
  const billing = {
    isPro,
    isTrial,
    trialEndsAt,
    remaining,
    limit,
    fileSizeMB: isPro || isTrial || (hasPaidTokenPlan && tokenBalance > 0) ? 200 : 20,
    openUpgrade,
    activatePro,
    isTokenUser,
    tokenBalance,
    licenseKey,
    licenseBusy,
    activateLicense,
    deactivateLicense,
    removeLicense,
  };

  return (
    <BillingContext.Provider value={billing}>
      <div className='app'>
        <button className='theme-toggle' onClick={toggleTheme} title='Toggle theme'>{themeIcon}</button>
        {cmdModal}
        {cmdHint}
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

        <aside className={'sidebar ' + (sidebarOpen ? 'open' : 'closed')}>
          <div className='logo' onClick={goHome} style={{ cursor: 'pointer' }}>
            <span className='logo-mark'><Layers size={17} /></span>
            <span className='logo-text'>
              <h1>FormatToolkit</h1>
              <p>File Converter</p>
            </span>
          </div>
          <nav>
            <button className={'nav-item home-btn ' + (active === null ? 'active' : '')} onClick={goHome}>
              <span className='nav-icon'><Home size={16} /></span> Home
            </button>
            <button className={'nav-item pricing-nav ' + (active === 'pricing' ? 'active' : '')} onClick={() =>navigate('pricing')}>
              <span className='nav-icon'><Crown size={16} /></span> Pro Plan
              {isPro ? <span className='pro-badge active'>ACTIVE</span> : <span className='pro-badge'>PLANS</span>}
            </button>
            <div className='nav-section-title'>Free</div>
            {FREE_TOOLS.map((t) =>(
              <button key={t.id} className={'nav-item ' + (active === t.id ? 'active' : '')} onClick={() =>navigate(t.id)}>
                <span className='nav-icon'><t.icon size={16} /></span>{t.name}
              </button>
            ))}
            <div className='nav-section-title'>Pro <span className='nav-count'>{isPro || isTrial ? 'UNL' : hasPaidTokenPlan ? tokenBalance + ' left' : remaining + '/' + limit}</span></div>
            {PRO_TOOLS.map((t) =>{
              const isUnlocked = isPro || isTrial || (isTokenUser && tokenBalance > 0);
              return (
                <button key={t.id} className={'nav-item ' + (active === t.id ? 'active' : '')} onClick={() =>handleToolClick(t.id)}>
                  <span className='nav-icon'><t.icon size={16} /></span>{t.name}
                  {!isUnlocked && <span className='pro-badge'>PRO</span>}
                </button>
              );
            })}
          </nav>
          <footer className='sidebar-footer'>
            <p>100% client-side</p>
            <p>No upload - Private - Fast</p>
            <div className='legal-links'>
              <button onClick={() =>navigate('legal')}>Terms</button>
              <button onClick={() =>navigate('legal')}>Privacy</button>
              <button onClick={() =>navigate('legal')}>Refunds</button>
            </div>
          </footer>
        </aside>

        <button
          className={'sidebar-toggle ' + (sidebarOpen ? '' : 'collapsed')}
          onClick={() =>setSidebarOpen(!sidebarOpen)}
          title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {sidebarOpen ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
        </button>

        <main className='main'>
          <Suspense fallback={<Loading />}>
            {active === null ? (
              <Dashboard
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
              />
            ) : active === 'pricing' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={13} /> Back to home</button>
                <PricingPage
                  isPro={isPro}
                  isTrial={isTrial}
                  isTokenUser={isTokenUser}
                  tokenBalance={tokenBalance}
                  trialEndsAt={trialEndsAt}
                  remaining={remaining}
                  limit={limit}
                  onActivatePro={activatePro}
                  checkoutSuccess={checkoutSuccess}
                />
              </div>
            ) : active === 'legal' ? (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={13} /> Back to home</button>
                <LegalPage />
              </div>
            ) : (
              <div>
                <button className='back-btn' onClick={goHome}><ArrowLeft size={13} /> Back to home</button>
                {activeTool && <activeTool.component />}
              </div>
            )}
          </Suspense>
        </main>
      </div>
    </BillingContext.Provider>
  );
}

export default function App() {
  return <ThemeProvider><AppInner /></ThemeProvider>;
}
