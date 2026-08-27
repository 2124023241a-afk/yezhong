import { Building2, Calculator, Crown, ShieldCheck, Zap } from "lucide-react";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import { DEFAULT_BOARD, boardById } from "../../config/boards";

export type InvoiceT = (key: InvoiceI18nKey, vars?: Record<string, string | number>) => string;

interface Props {
  t: InvoiceT;
  clientName: string;
  planLabel: string;
  quotaLabel: string;
}

export default function InvoiceHeader({ t, clientName, planLabel, quotaLabel }: Props) {
  const board = boardById(DEFAULT_BOARD);
  return (
    <header className="invoice-header">
      <div className="invoice-brand">
        <span className="invoice-brand-mark">書</span>
        <div>
          <h1>{t("appName")}</h1>
          <p>{t("tagline")}</p>
        </div>
      </div>
      <div className="invoice-header-actions">
        <span className="invoice-privacy-note"><ShieldCheck size={14} /> {t("privacyNote")}</span>
      </div>
      <div className="invoice-header-meta" aria-label={t("clients")}>
        <span className="invoice-meta-chip" title={board.name}>
          <Calculator size={13} />
          <span>{board.name}</span>
        </span>
        <span className="invoice-meta-chip" title={t("clients")}>
          <Building2 size={13} />
          <span>{clientName}</span>
        </span>
        <span className="invoice-meta-chip" title={t("upgrade")}>
          <Crown size={13} />
          <span>{planLabel}</span>
        </span>
        <span className="invoice-meta-chip" title={t("freeQuota")}>
          <Zap size={13} />
          <span>{quotaLabel}</span>
        </span>
      </div>
    </header>
  );
}
