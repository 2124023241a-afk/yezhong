import { memo, useState } from "react";
import { BookMarked, FileUp, Save, Trash2 } from "lucide-react";
import type { InvoiceClient, InvoiceItem, InvoiceTemplate } from "../../lib/invoice/types";
import type { TemplateMatchReason } from "../../lib/invoice/extractors";
import type { InvoiceI18nKey } from "../../lib/invoice/i18n";
import type { InvoiceT } from "./InvoiceHeader";

const REASON_KEYS: Record<TemplateMatchReason, InvoiceI18nKey> = {
  size: "matchReasonSize",
  pageCount: "matchReasonPageCount",
  layout: "matchReasonLayout",
  lowScore: "matchReasonLowScore",
  noTemplates: "matchReasonNoTemplates",
};

interface Props {
  t: InvoiceT;
  templates: InvoiceTemplate[];
  clients: InvoiceClient[];
  currentItem: InvoiceItem | null;
  matchScores: Record<string, number>;
  matchReasons: Record<string, TemplateMatchReason[]>;
  closestScores: Record<string, number>;
  onSaveTemplate: (name: string) => void;
  onDeleteTemplate: (id: string) => void;
  onCopyTemplate: (templateId: string, targetClientId: string) => void;
}

function TemplatePanel({ t, templates, clients, currentItem, matchScores, matchReasons, closestScores, onSaveTemplate, onDeleteTemplate, onCopyTemplate }: Props) {
  const [name, setName] = useState("");
  return (
    <section className="invoice-templates">
      <div className="invoice-template-head">
        <h3><BookMarked size={15} /> {t("templates")}</h3>
        <span>{t("fileCount", { count: templates.length })}</span>
      </div>
      <div className="invoice-template-save">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("templateNamePlaceholder")}
          disabled={!currentItem}
        />
        <button
          onClick={() => { onSaveTemplate(name || currentItem?.fileName || t("templateName")); setName(""); }}
          disabled={!currentItem || !name.trim()}
        >
          <Save size={14} /> {t("saveTemplate")}
        </button>
      </div>
      <div className="invoice-template-list">
        {currentItem && currentItem.fingerprint && matchScores[currentItem.id] == null && (matchReasons[currentItem.id]?.length || 0) > 0 && (
          <div className="invoice-template-reason">
            <strong>{t("templateMatchReasons")}</strong>
            <span>
              {matchReasons[currentItem.id].map((reason) => t(REASON_KEYS[reason])).join(" / ")}
              {closestScores[currentItem.id] > 0 ? `（${t("matchScore")}: ${Math.round(closestScores[currentItem.id] * 100)}%）` : ""}
            </span>
          </div>
        )}
        {templates.map((template) => (
          <div key={template.id} className="invoice-template-row">
            <span className="invoice-template-name" title={template.name}>{template.name}</span>
            {template.usageCount ? (
              <span className="invoice-template-usage" title={t("templateUsageTip")}>
                {t("templateUsage", { count: template.usageCount })}
              </span>
            ) : null}
            {template.fieldHints && Object.keys(template.fieldHints).length > 0 && (
              <span className="invoice-template-memory" title={t("templateMemory")}>
                {t("templateMemoryCount", { count: Object.keys(template.fieldHints).length })}
              </span>
            )}
            {currentItem && matchScores[currentItem.id] != null && template.id === currentItem.templateId && (
              <span className="invoice-template-match">{t("matchScore")}: {Math.round(matchScores[currentItem.id] * 100)}%</span>
            )}
            <select
              className="invoice-template-copy"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onCopyTemplate(template.id, e.target.value);
                  e.target.value = "";
                }
              }}
              title={t("copyTemplate")}
              aria-label={t("copyTemplate")}
            >
              <option value="">{t("copyTemplate")}</option>
              {clients.filter((client) => client.id !== template.clientId).map((client) => (
                <option key={client.id} value={client.id}>{client.name}</option>
              ))}
            </select>
            <button
              className="btn-secondary"
              onClick={() => onDeleteTemplate(template.id)}
              title={t("deleted")}
              aria-label={t("deleted")}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        {templates.length === 0 && (
          <div className="invoice-empty-state">
            <p className="invoice-template-empty">
              {t("templateEmpty")}
              <small>{t("templateEmptyHint")}</small>
            </p>
            <button
              className="btn-secondary"
              type="button"
              onClick={() => document.querySelector(".invoice-review")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              <FileUp size={13} /> {t("goReview")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}


export default memo(TemplatePanel);
