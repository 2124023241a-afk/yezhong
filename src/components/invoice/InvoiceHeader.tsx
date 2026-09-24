import { Building2, Calculator, Crown, ShieldCheck, Zap } from "lucide-react";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import { DEFAULT_BOARD, boardById } from "../../config/boards";
import { UserRound } from "lucide-react";

export type InvoiceT = (key: InvoiceI18nKey, vars?: Record<string, string | number>) => string;

interface Props {
  t: InvoiceT;
  clientName: string;
  planLabel: string;
  quotaLabel: string;
  operatorLabel: string;
  operatorRoleLabel?: string;
  onOpenOperator: () => void;
}

export default function InvoiceHeader({
  t,
  clientName,
  planLabel,
  quotaLabel,
  operatorLabel,
  operatorRoleLabel,
  onOpenOperator,
}: Props) {
  const board = boardById(DEFAULT_BOARD);
  return (
    <header className="invoice-header">
      <div className="invoice-brand">
        <span className="invoice-brand-mark">会</span>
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
          <Calculator size={14} />
          <span>{board.name}</span>
        </span>
        <span className="invoice-meta-chip" title={t("clients")}>
          <Building2 size={14} />
          <span>{clientName}</span>
        </span>
        <span className="invoice-meta-chip" title={t("upgrade")}>
          <Crown size={14} />
          <span>{planLabel}</span>
        </span>
        <span className="invoice-meta-chip" title={t("freeQuota")}>
          <Zap size={14} />
          <span>{quotaLabel}</span>
        </span>
        <button
          type="button"
          className={"invoice-meta-chip invoice-operator-chip" + (operatorLabel ? "" : " unset")}
          title={t("operatorTitle")}
          onClick={onOpenOperator}
        >
          <UserRound size={14} />
          <span>{operatorLabel || t("operatorUnset")}</span>
          {operatorRoleLabel && <em>{operatorRoleLabel}</em>}
        </button>
      </div>
    </header>
  );
}
