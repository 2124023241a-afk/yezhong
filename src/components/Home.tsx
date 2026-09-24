import { ArrowRight, Camera, Layers, Plus, ScanText, Share2, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAppLocale } from "./useAppLocale";
import { useToast } from "./useToast";
import BoardSelector from "./BoardSelector";
import type { BoardConfig } from "../config/boards";
import SharedFiles from "./SharedFiles";
import WhySection from "./WhySection";

const TOOL_GROUPS: Record<string, string> = {
  docx2pdf: "pdf",
  pdf2docx: "office",
  docx2html: "office",
  merge: "pdf",
  split: "pdf",
  pdf2img: "pdf",
  img2pdf: "image",
  imgconvert: "image",
  webimages: "image",
  ocr: "ai",
  watermark: "pdf",
  tableextract: "office",
  excel: "office",
  diff: "office",
  compress: "image",
  pdfencrypt: "security",
};

const GROUP_KEYS = ["pdf", "office", "image", "ai", "security"];

interface ToolCardData {
  id: string;
  name: string;
  icon: LucideIcon;
  desc: string;
  section: string;
}

interface Props {
  tools: ToolCardData[];
  onSelect: (id: string) => void;
  onUpgrade: () => void;
  onInvoice: () => void;
  onCreate: () => void;
  onPrivacy: () => void;
  onFreeOcr: () => void;
  onQuickCapture: () => void;
  onOpenBoard: (board: BoardConfig) => void;
  proRemaining: number;
  proLimit: number;
  isPro: boolean;
  isTrial: boolean;
  trialEndsAt: string | null;
  isTokenUser: boolean;
  tokenBalance: number;
  recentIds: string[];
}

export default function Home({
  tools,
  onSelect,
  onUpgrade,
  onCreate,
  onPrivacy,
  onFreeOcr,
  onQuickCapture,
  onOpenBoard,
  proRemaining,
  proLimit,
  isPro,
  isTrial,
  isTokenUser,
  tokenBalance,
  recentIds,
}: Props) {
  const { t } = useAppLocale();
  const { toast } = useToast();

  const shareHandler = async () => {
    const text = `${t("appName")} - ${t("shareToolDesc")}`;
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: t("appName"), text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast("success", t("shareCopied"));
    } catch {
      // user dismissed or clipboard unavailable
    }
  };
  const groupTitle = (key: string) => {
    switch (key) {
      case "pdf": return t("groupPdf");
      case "office": return t("groupOffice");
      case "image": return t("groupImage");
      case "ai": return t("groupAi");
      case "security": return t("groupSecurity");
      default: return t("toolCount");
    }
  };
  const groups = GROUP_KEYS
    .map((key) => ({ key, tools: tools.filter((tool) => TOOL_GROUPS[tool.id] === key) }))
    .filter((group) => group.tools.length > 0);
  const recent = recentIds
    .map((id) => tools.find((tool) => tool.id === id))
    .filter((tool): tool is ToolCardData => Boolean(tool));
  const isUnlimited = isPro || isTrial;
  const quotaLabel = isUnlimited
    ? t("proActiveDevice")
    : isTokenUser
      ? t("tokenPackActive")
      : t("freeQuotaToday", { done: proRemaining, limit: proLimit });
  const quotaValue = isUnlimited
    ? t("unlimited")
    : isTokenUser
      ? tokenBalance > 0
        ? t("remainingCount", { count: tokenBalance })
        : t("tokenPackUsedUp")
      : `${proRemaining} / ${proLimit}`;
  const quotaHint = isUnlimited
    ? t("unlimitedFeatures")
    : isTokenUser
      ? tokenBalance > 0
        ? t("useRemainingTokens")
        : t("buyMoreOrPro")
      : t("goProUnlimited");
  const quotaPercent = isUnlimited ? 100 : Math.max(4, Math.round((proRemaining / Math.max(1, proLimit)) * 100));
  const planBadge = isUnlimited ? "Pro" : isTokenUser ? "Token" : "Free";

  return (
    <div className="home">
      <section className="home-head">
        <div className="home-head-copy">
          <p className="home-eyebrow">{t("heroEyebrow")}</p>
          <h1>{t("heroHeadline1")}<span>{t("heroHeadline2")}</span></h1>
          <p className="home-lead">{t("heroTagline")}</p>
          <div className="home-quick-actions">
            <button className="home-quick-action primary" onClick={onFreeOcr}>
              <ScanText size={16} />
              <span>{t("heroReadDocuments")}</span>
              <ArrowRight size={14} />
            </button>
            <button className="home-quick-action secondary" onClick={onCreate}>
              <Plus size={16} />
              <span>{t("createDoc")}</span>
              <ArrowRight size={14} />
            </button>
          </div>
          <div className="home-utility-row">
            <button className="home-utility-btn" type="button" onClick={onQuickCapture}>
              <Camera size={14} />
              <span>{t("captureEntry")}</span>
            </button>
            <button className="home-utility-btn" type="button" onClick={() => document.querySelector(".board-selector")?.scrollIntoView({ behavior: "smooth" })}>
              <Layers size={14} />
              <span>{t("boardsTitle")}</span>
            </button>
            <button className="home-utility-btn" type="button" onClick={() => document.querySelector(".catalog-section-head")?.scrollIntoView({ behavior: "smooth" })}>
              <ArrowRight size={14} />
              <span>{t("toolsSection")}</span>
            </button>
            <button className="home-utility-btn" type="button" onClick={() => void shareHandler()}>
              <Share2 size={14} />
              <span>{t("shareTool")}</span>
            </button>
          </div>
        </div>
        <div className="home-head-side">
          <div className="home-flow-card" aria-hidden="true">
            <div className="home-flow-paper">
              <span className="home-flow-doc-type">領収書</span>
              <strong>ご利用明細</strong>
              <i className="home-flow-line wide" />
              <i className="home-flow-line" />
              <i className="home-flow-line short" />
              <b>¥32,480</b>
            </div>
            <div className="home-flow-link">
              <ScanText size={14} />
              <span>端末内OCR</span>
              <ArrowRight size={13} />
            </div>
            <div className="home-flow-result">
              <span>CSV READY</span>
              <strong>freee / 弥生</strong>
              <small>確認待ち 0件</small>
            </div>
          </div>
          <div className="home-status-card">
            <div className="home-status-head">
              <span>{quotaLabel}</span>
              <small>{planBadge}</small>
            </div>
            <strong>{quotaValue}</strong>
            <div className="home-quota-track"><i style={{ width: `${quotaPercent}%` }} /></div>
            <p>{quotaHint}</p>
            {!isUnlimited && (
              <button className="home-status-cta" onClick={onUpgrade}>
                {t("plans")} <ArrowRight size={14} />
              </button>
            )}
          </div>
          <div className="home-trust-strip">
            <span><ShieldCheck size={14} /> {t("localProcessing")}</span>
            <span>{t("complianceInvoice")}</span>
            <span>{t("complianceBookkeeping")}</span>
            <span>{t("accountingIntegration")}</span>
          </div>
        </div>
      </section>

      <BoardSelector onOpenBoard={onOpenBoard} />

      <button className="home-privacy-banner" type="button" onClick={onPrivacy}>
        <span className="home-privacy-icon"><ShieldCheck size={16} /></span>
        <span className="home-privacy-copy">
          <strong>{t("privacyBannerTitle")}</strong>
          <small>{t("privacyBannerDesc")}</small>
        </span>
        <span className="home-privacy-cta">{t("privacyBannerCta")} <ArrowRight size={14} /></span>
      </button>

      {recent.length > 0 && (
        <section className="home-recent">
          <div className="home-recent-head">
            <h2>{t("recentTools")}</h2>
            <span>{recent.length}</span>
          </div>
          <div className="home-recent-list">
            {recent.map((tool) => (
              <button key={tool.id} className="recent-chip" onClick={() => onSelect(tool.id)}>
                <span className="catalog-icon"><tool.icon size={14} /></span>
                <span className="recent-name">{tool.name}</span>
                <ArrowRight size={14} className="recent-arrow" />
              </button>
            ))}
          </div>
        </section>
      )}

      <SharedFiles />

      <WhySection />

      <div className="catalog-section-head">
        <h2>{t("toolsSection")}</h2>
        <p>{t("toolsSectionDesc")}</p>
      </div>
      <section className="home-catalog">
        {groups.map((group) => (
          <div key={group.key} className="catalog-group">
            <div className="catalog-head">
              <span>{groupTitle(group.key)}</span>
              <small>{group.tools.length}</small>
            </div>
            <div className="catalog-list">
              {group.tools.map((tool, index) => (
                <button key={tool.id} className={"catalog-row" + (tool.section === "Pro" ? " pro" : "")} onClick={() => onSelect(tool.id)}>
                  <span className="catalog-no">{String(index + 1).padStart(2, "0")}</span>
                  <span className="catalog-icon"><tool.icon size={16} /></span>
                  <span className="catalog-body"><b>{tool.name}</b><small>{tool.desc}</small></span>
                  {tool.section === "Pro" && <span className="catalog-pro">Pro</span>}
                  <ArrowRight size={14} className="catalog-arrow" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      {!isUnlimited && !isTokenUser && (
        <button className="home-upgrade" onClick={onUpgrade}>
          <span>
            <b>{t("goProUnlimited")}</b>
            <small>{t("unlimitedFeatures")}</small>
          </span>
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  );
}
