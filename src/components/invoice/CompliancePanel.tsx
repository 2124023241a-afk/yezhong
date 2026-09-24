import { memo, useState } from "react";
import { Archive, Building2, CheckCircle2, Database, Download, Lock, Plus, ShieldCheck, Tag, Trash2, Upload, UserRound, Wand2 } from "lucide-react";
import type { InvoiceItem } from "../../lib/invoice/types";
import type { CorrectionLogEntry } from "../../lib/invoice/localDb";
import type { IssuerProfile } from "../../lib/invoice/issuerMaster";
import { validateRegistrationNumber } from "../../lib/invoice/validators";
import type { RegistrationLookupResult } from "../../lib/invoice/registrationLookup";
import type { InvoiceT } from "./InvoiceHeader";
import { FIELD_LABELS } from "../../lib/invoice/fieldLabels";

interface Props {
  t: InvoiceT;
  items: InvoiceItem[];
  corrections: CorrectionLogEntry[];
  issuerMaster: IssuerProfile[];
  customCategories: string[];
  metadataConsent: boolean;
  metadataSentCount: number;
  exporting: boolean;
  operatorName: string;
  operatorRoleLabel: string;
  registrationMatches: RegistrationLookupResult | null;
  registrationLookupBusy: boolean;
  onToggleMetadata: (enabled: boolean) => void;
  onDeleteMetadataData: () => void;
  onClearCorrections: () => void;
  onDeleteIssuer: (issuer: string) => void;
  onApplyIssuerMaster: () => void;
  onAddCustomCategory: (category: string) => void;
  onRemoveCustomCategory: (category: string) => void;
  onClearAllData: () => void;
  onBackupData: () => void;
  onEncryptedBackup: () => void;
  onRestoreData: (file: File) => void;
  onEncryptedRestore: (file: File) => void;
  onLookupRegistration: (file: File) => void;
  onExportEbunsho: () => void;
  onOpenOperator: () => void;
}

function CompliancePanel({
  t,
  items,
  corrections,
  issuerMaster,
  customCategories,
  metadataConsent,
  metadataSentCount,
  exporting,
  operatorName,
  operatorRoleLabel,
  registrationMatches,
  registrationLookupBusy,
  onToggleMetadata,
  onDeleteMetadataData,
  onClearCorrections,
  onDeleteIssuer,
  onApplyIssuerMaster,
  onAddCustomCategory,
  onRemoveCustomCategory,
  onClearAllData,
  onBackupData,
  onEncryptedBackup,
  onRestoreData,
  onEncryptedRestore,
  onLookupRegistration,
  onExportEbunsho,
  onOpenOperator,
}: Props) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [categoryInput, setCategoryInput] = useState("");
  const exportableCount = items.filter((item) => item.status === "review" || item.status === "confirmed").length;
  let validCount = 0;
  let invalidCount = 0;
  let emptyCount = 0;
  for (const item of items) {
    const status = validateRegistrationNumber(item.fields.registrationNumber).status;
    if (status === "valid") validCount++;
    else if (status === "invalid") invalidCount++;
    else emptyCount++;
  }
  const checklist = [
    t("complianceStorageFormat"),
    t("complianceSearch"),
    t("complianceCategory"),
    t("complianceRetention"),
  ];

  return (
    <section className="invoice-compliance">
      <div className="invoice-compliance-grid">
        <div className="invoice-compliance-block">
          <h3><Archive size={14} /> {t("complianceTitle")}</h3>
          <p className="invoice-compliance-note">{t("complianceSummary")}</p>
          <div className="invoice-operator-row">
            <span className={"invoice-operator-status" + (operatorName ? "" : " unset")}>
              <UserRound size={13} />
              <span>{operatorName || t("operatorUnset")}</span>
              {operatorRoleLabel && <em>{operatorRoleLabel}</em>}
            </span>
            <button type="button" className="cons-btn ghost" onClick={onOpenOperator}>
              {t("operatorSet")}
            </button>
          </div>
          <p className="invoice-compliance-note">{t("operatorComplianceNote")}</p>
          <div className="invoice-check-list">
            <details>
              <summary>{t("complianceChecklist")}</summary>
              <div>
                {checklist.map((label, index) => (
                  <label key={label}>
                    <input
                      type="checkbox"
                      checked={!!checked[index]}
                      onChange={(e) => setChecked((prev) => ({ ...prev, [index]: e.target.checked }))}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </details>
          </div>
          <button onClick={onExportEbunsho} disabled={!exportableCount || exporting}>
            {exporting ? t("processing") : <><Archive size={14} /> {t("complianceExport")}</>}
          </button>
          <p className="invoice-compliance-note">{t("complianceDisclaimer")}</p>
        </div>

        <div className="invoice-compliance-block">
          <h3><CheckCircle2 size={14} /> {t("registrationNumber")}</h3>
          <div className="invoice-reg-stats">
            <span className="invoice-reg-valid">{t("registrationValid")}: {validCount}</span>
            <span className="invoice-reg-invalid">{t("registrationInvalid")}: {invalidCount}</span>
            <span className="invoice-reg-empty">{t("registrationEmpty")}: {emptyCount}</span>
          </div>
          <p className="invoice-compliance-note">{t("registrationNtaNote")}</p>
          <label className="invoice-lookup-field">
            <span>{t("registrationLookup")}</span>
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              disabled={registrationLookupBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLookupRegistration(file);
                e.target.value = "";
              }}
            />
          </label>
          <p className="invoice-compliance-note">{t("registrationLookupHint")}</p>
          {registrationMatches && (
            <div className="invoice-lookup-result">
              <strong>{t("registrationLookupResult")}</strong>
              <span>{t("registrationRegistered")}: {registrationMatches.registered}</span>
              <span>{t("registrationNotRegistered")}: {registrationMatches.notFound}</span>
              <span>{t("registrationSkipped")}: {registrationMatches.skipped}</span>
            </div>
          )}
        </div>

        <div className="invoice-compliance-block">
          <h3><Database size={14} /> {t("metadataTitle")}</h3>
          <p className="invoice-compliance-note">{t("metadataDescription")}</p>
          <label className="invoice-meta-switch">
            <input
              type="checkbox"
              checked={metadataConsent}
              onChange={(e) => onToggleMetadata(e.target.checked)}
            />
            <span>{metadataConsent ? t("metadataOn") : t("metadataOff")}</span>
          </label>
          <div className="invoice-meta-actions">
            <span>{t("metadataShared", { count: metadataSentCount })}</span>
            <button className="btn-secondary" onClick={onDeleteMetadataData} disabled={!metadataSentCount && !metadataConsent}>
              <Trash2 size={14} /> {t("metadataDelete")}
            </button>
          </div>
          <details className="invoice-data-manage">
            <summary><Database size={14} /> {t("dataManage")}</summary>
            <div className="invoice-backup-actions">
              <button className="btn-secondary" onClick={onBackupData}>
                <Download size={14} /> {t("backupData")}
              </button>
              <label className="btn-secondary invoice-restore-label">
                <Upload size={14} /> {t("restoreData")}
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onRestoreData(file);
                    e.target.value = "";
                  }}
                />
              </label>
              <button className="btn-secondary" onClick={onEncryptedBackup}>
                <Lock size={14} /> {t("encryptedBackup")}
              </button>
              <label className="btn-secondary invoice-restore-label">
                <Lock size={14} /> {t("encryptedRestore")}
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onEncryptedRestore(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <p className="invoice-compliance-note">{t("backupGuideNote")}</p>
            <h4 className="invoice-corrections-title"><ShieldCheck size={14} /> {t("corrections")}</h4>
            <div className="invoice-corrections">
              {corrections.length === 0 && <p>{t("noCorrections")}</p>}
              {corrections.slice(0, 8).map((entry) => {
                const labelKey = FIELD_LABELS[entry.field];
                return (
                  <div key={entry.id} className="invoice-correction-row">
                    <span className="invoice-correction-field">{labelKey ? t(labelKey) : entry.field}</span>
                    <span className="invoice-correction-value" title={`${entry.from} -> ${entry.to}`}>
                      {entry.from || "—"} → {entry.to || "—"}
                    </span>
                    <time>{entry.at.slice(0, 10)}</time>
                  </div>
                );
              })}
            </div>
            <button className="btn-secondary" onClick={onClearCorrections} disabled={!corrections.length}>
              <Trash2 size={14} /> {t("clearData")}
            </button>
            <button className="btn-secondary invoice-danger-button" onClick={onClearAllData}>
              <Trash2 size={14} /> {t("clearAllData")}
            </button>
          </details>
        </div>

        <div className="invoice-compliance-block invoice-issuer-master-block">
          <h3><Building2 size={14} /> {t("issuerMaster")}</h3>
          <p className="invoice-compliance-note">{t("issuerMasterHint")}</p>
          <button className="btn-secondary" onClick={onApplyIssuerMaster} disabled={!issuerMaster.length}>
            <Wand2 size={14} /> {t("applyIssuerMasterAll")}
          </button>
          {issuerMaster.length === 0 ? (
            <p className="invoice-compliance-note">{t("issuerMasterEmpty")}</p>
          ) : (
            <div className="invoice-issuer-master-list">
              {issuerMaster.map((profile) => (
                <div key={profile.issuer} className="invoice-issuer-master-row">
                  <span className="invoice-issuer-master-name" title={profile.issuer}>{profile.issuer}</span>
                  <span className="invoice-issuer-master-count">{t("issuerMasterLearned", { count: profile.count })}</span>
                  <button
                    className="btn-secondary"
                    onClick={() => onDeleteIssuer(profile.issuer)}
                    title={t("deleted")}
                    aria-label={t("deleted")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="invoice-compliance-block invoice-issuer-master-block">
          <h3><Tag size={14} /> {t("categoryMaster")}</h3>
          <p className="invoice-compliance-note">{t("categoryMasterHint")}</p>
          <div className="invoice-category-add">
            <input
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && categoryInput.trim()) {
                  onAddCustomCategory(categoryInput.trim());
                  setCategoryInput("");
                }
              }}
              placeholder={t("addCategory")}
              aria-label={t("addCategory")}
            />
            <button
              className="btn-secondary"
              onClick={() => {
                if (categoryInput.trim()) {
                  onAddCustomCategory(categoryInput.trim());
                  setCategoryInput("");
                }
              }}
              disabled={!categoryInput.trim()}
            >
              <Plus size={14} /> {t("addCategory")}
            </button>
          </div>
          {customCategories.length === 0 ? (
            <p className="invoice-compliance-note">{t("categoryMasterEmpty")}</p>
          ) : (
            <div className="invoice-issuer-master-list">
              {customCategories.map((category) => (
                <div key={category} className="invoice-issuer-master-row">
                  <span className="invoice-issuer-master-name" title={category}>{category}</span>
                  <button
                    className="btn-secondary"
                    onClick={() => onRemoveCustomCategory(category)}
                    title={t("deleted")}
                    aria-label={t("deleted")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}


export default memo(CompliancePanel);
