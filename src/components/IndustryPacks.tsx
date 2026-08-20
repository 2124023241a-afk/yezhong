import { useState } from "react";
import {
  Bed,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Factory,
  FileText,
  Globe,
  Headset,
  Scale,
  ShieldCheck,
  Stethoscope,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { INDUSTRY_PACKS } from "../config/industryPacks";
import type { IndustryPack } from "../config/industryPacks";
import { useAppLocale } from "./useAppLocale";

interface Props {
  onCreateDoc: (industryId: string) => void;
}

const ICONS: Record<string, LucideIcon> = {
  calculator: Calculator,
  bed: Bed,
  building: Building2,
  factory: Factory,
  truck: Truck,
  headset: Headset,
  users: Users,
  scale: Scale,
  stethoscope: Stethoscope,
  globe: Globe,
};

function labelsFor(pack: IndustryPack, locale: string) {
  if (locale === "en") return { label: pack.labelEn, desc: pack.descriptionEn, docs: pack.documentsEn, compliance: pack.complianceEn };
  if (locale === "zh") return { label: pack.labelZh, desc: pack.descriptionZh, docs: pack.documentsZh, compliance: pack.complianceZh };
  return { label: pack.label, desc: pack.description, docs: pack.documents, compliance: pack.compliance };
}

export default function IndustryPacks({ onCreateDoc }: Props) {
  const { locale, t } = useAppLocale();
  const [expanded, setExpanded] = useState<string | null>(null);

  const ready = INDUSTRY_PACKS.filter((pack) => pack.status === "ready");

  const renderCard = (pack: IndustryPack) => {
    const l = labelsFor(pack, locale);
    const Icon = ICONS[pack.icon] || FileText;
    const isExpanded = expanded === pack.id;
    return (
      <div className={"industry-pack" + (isExpanded ? " expanded" : "")} key={pack.id}>
        <button
          className="industry-pack-head"
          onClick={() => setExpanded(isExpanded ? null : pack.id)}
          aria-expanded={isExpanded}
          aria-controls={`industry-body-${pack.id}`}
        >
          <span className="industry-pack-icon"><Icon size={17} /></span>
          <span className="industry-pack-name">{l.label}</span>
          <span className="industry-pack-status">{pack.status === "ready" ? t("moduleActive") : t("modulePlanned")}</span>
          <ChevronDown size={15} className="industry-pack-chevron" />
        </button>
        <div id={`industry-body-${pack.id}`} className="industry-pack-collapse">
          <div className="industry-pack-body">
            <div className="industry-pack-main">
              <p className="industry-pack-desc">{l.desc}</p>
              {pack.status === "ready" ? (
                <button className="industry-pack-cta" onClick={() => onCreateDoc(pack.id)}>
                  {t("industryCreateDoc")} <ChevronRight size={14} />
                </button>
              ) : (
                <p className="industry-pack-note">{t("industryPlannedNote")}</p>
              )}
            </div>
            <div className="industry-pack-block">
              <h4>{t("industryDocuments")}</h4>
              <div className="industry-pack-tags">
                {l.docs.map((doc) => (
                  <span key={doc}>{doc}</span>
                ))}
              </div>
            </div>
            <div className="industry-pack-block">
              <h4><ShieldCheck size={13} /> {t("industryCompliance")}</h4>
              <ul className="industry-pack-compliance">
                {l.compliance.map((item) => (
                  <li key={item}><CheckCircle2 size={13} /> {item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="industry-packs">
      <div className="industry-packs-head">
        <h2>{t("industryPacksTitle")}</h2>
        <p>{t("industryPacksDesc")}</p>
      </div>
      <div className="industry-packs-grid">
        {ready.map(renderCard)}
      </div>
    </section>
  );
}
