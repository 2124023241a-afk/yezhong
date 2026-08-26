import { ArrowRight, FileText, Plus, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAppLocale } from "./useAppLocale";
import SharedFiles from "./SharedFiles";
import IndustryPacks from "./IndustryPacks";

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
  onCreateIndustry: (industryId: string) => void;
  onPrivacy: () => void;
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
  onInvoice,
  onCreate,
  onCreateIndustry,
  onPrivacy,
  proRemaining,
  proLimit,
  isPro,
  isTrial,
  isTokenUser,
  tokenBalance,
  recentIds,
}: Props) {
  const { t } = useAppLocale();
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
            <button className="home-quick-action primary" onClick={onInvoice}>
              <FileText size={16} />
              <span>{t("invoiceEntryTitle")}</span>
              <ArrowRight size={14} />
            </button>
            <button className="home-quick-action secondary" onClick={onCreate}>
              <Plus size={16} />
              <span>{t("createDoc")}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
        <div className="home-head-side">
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
                {t("plans")} <ArrowRight size={13} />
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

      <button className="home-privacy-banner" type="button" onClick={onPrivacy}>
        <span className="home-privacy-icon"><ShieldCheck size={16} /></span>
        <span className="home-privacy-copy">
          <strong>{t("privacyBannerTitle")}</strong>
          <small>{t("privacyBannerDesc")}</small>
        </span>
        <span className="home-privacy-cta">{t("privacyBannerCta")} <ArrowRight size={13} /></span>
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
                <span className="catalog-icon"><tool.icon size={15} /></span>
                <span className="recent-name">{tool.name}</span>
                <ArrowRight size={13} className="recent-arrow" />
              </button>
            ))}
          </div>
        </section>
      )}

      <IndustryPacks onCreateDoc={onCreateIndustry} />

      <SharedFiles />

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
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}
