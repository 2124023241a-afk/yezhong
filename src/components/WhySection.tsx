import { KeyRound, Layers, ShieldCheck, Wallet } from "lucide-react";
import { useAppLocale } from "./useAppLocale";

// なぜ業種AIか: 他社にない選ばれる理由（選択理由の明示）。
export default function WhySection() {
  const { t } = useAppLocale();

  const items = [
    {
      icon: ShieldCheck,
      title: t("whyPrivacyTitle"),
      desc: t("whyPrivacyDesc"),
    },
    {
      icon: KeyRound,
      title: t("whySovereigntyTitle"),
      desc: t("whySovereigntyDesc"),
    },
    {
      icon: Layers,
      title: t("whyCrossTitle"),
      desc: t("whyCrossDesc"),
    },
    {
      icon: Wallet,
      title: t("whyPriceTitle"),
      desc: t("whyPriceDesc"),
    },
  ];

  return (
    <section className="why-section">
      <div className="why-head">
        <h2>{t("whyTitle")}</h2>
        <p>{t("whyDesc")}</p>
      </div>
      <div className="why-grid">
        {items.map((it) => (
          <div key={it.title} className="why-card">
            <span className="why-icon"><it.icon size={18} /></span>
            <h3>{it.title}</h3>
            <p>{it.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}