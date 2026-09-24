import { memo, useEffect, useState  } from "react";
import { Building2, Plus, Save, Trash2 } from "lucide-react";
import type {
  InvoiceAccountingSoftware,
  InvoiceClient,
  InvoiceExportFormat,
} from "../../lib/invoice/types";
import type { InvoiceT } from "./InvoiceHeader";

export interface ClientDraft {
  name: string;
  industry: string;
  accountingSoftware: InvoiceAccountingSoftware;
  defaultExportFormat: InvoiceExportFormat;
}

const EMPTY_DRAFT: ClientDraft = {
  name: "",
  industry: "",
  accountingSoftware: "none",
  defaultExportFormat: "csv",
};

interface Props {
  t: InvoiceT;
  clients: InvoiceClient[];
  multiClientAllowed: boolean;
  activeClientId: string;
  onSelect: (id: string) => void;
  onCreate: (draft: ClientDraft) => void;
  onUpdate: (client: InvoiceClient, draft: ClientDraft) => void;
  onDelete: (id: string) => void;
  onError: (message: string) => void;
}

function ClientPanel({
  t,
  clients,
  multiClientAllowed,
  activeClientId,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
  onError,
}: Props) {
  const [draft, setDraft] = useState<ClientDraft>(EMPTY_DRAFT);
  const [creating, setCreating] = useState(false);
  const activeClient = clients.find((client) => client.id === activeClientId);

  useEffect(() => {
    if (!activeClient) {
      setDraft(EMPTY_DRAFT);
      setCreating(false);
      return;
    }
    setDraft({
      name: activeClient.name,
      industry: activeClient.industry,
      accountingSoftware: activeClient.accountingSoftware,
      defaultExportFormat: activeClient.defaultExportFormat,
    });
    setCreating(false);
  }, [activeClient]);

  const handleSave = () => {
    if (!draft.name.trim()) {
      onError(t("clientRequired"));
      return;
    }
    if (creating) {
      onCreate({ ...draft, name: draft.name.trim() });
      return;
    }
    if (activeClient) onUpdate(activeClient, { ...draft, name: draft.name.trim() });
  };

  return (
    <details className="invoice-client">
      <summary className="invoice-client-head">
        <h3><Building2 size={14} /> {t("clients")}</h3>
        <span className="invoice-client-count">{clients.length}</span>
      </summary>
      <div className="invoice-client-body">
        <div className="invoice-client-create-row">
          <button className="btn-secondary invoice-client-new" disabled={!multiClientAllowed} onClick={() => { setDraft(EMPTY_DRAFT); setCreating(true); }}>
            <Plus size={14} /> {t("newClient")}
          </button>
        </div>
        <div className="invoice-client-form">
          <label>
            <span>{t("selectClient")}</span>
            <select value={activeClientId} onChange={(e) => onSelect(e.target.value)}>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>{client.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("clientName")}</span>
            <input value={draft.name} onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))} />
          </label>
          <label>
            <span>{t("industry")}</span>
            <input value={draft.industry} onChange={(e) => setDraft((prev) => ({ ...prev, industry: e.target.value }))} />
          </label>
          <label>
            <span>{t("accountingSoftware")}</span>
            <select
              value={draft.accountingSoftware}
              onChange={(e) => setDraft((prev) => ({ ...prev, accountingSoftware: e.target.value as InvoiceAccountingSoftware }))}
            >
              <option value="none">{t("accountingNone")}</option>
              <option value="freee">{t("accountingFreee")}</option>
              <option value="moneyforward">{t("accountingMoneyForward")}</option>
              <option value="yayoi">{t("accountingYayoi")}</option>
              <option value="other">{t("accountingOther")}</option>
            </select>
          </label>
          <label>
            <span>{t("defaultExportFormat")}</span>
            <select
              value={draft.defaultExportFormat}
              onChange={(e) => setDraft((prev) => ({ ...prev, defaultExportFormat: e.target.value as InvoiceExportFormat }))}
            >
              <option value="csv">{t("exportFormatCsv")}</option>
              <option value="excel">{t("exportFormatExcel")}</option>
              <option value="freee">{t("exportFormatFreee")}</option>
              <option value="moneyforward">{t("exportFormatMoneyForward")}</option>
              <option value="kintone">{t("exportFormatKintone")}</option>
              <option value="yayoi">{t("exportFormatYayoi")}</option>
            </select>
          </label>
          <div className="invoice-client-actions">
            <button onClick={handleSave}><Save size={14} /> {creating ? t("createClient") : t("save")}</button>
            {!creating && activeClient && (
              <button
                className="btn-secondary"
                onClick={() => {
                  if (window.confirm(`${activeClient.name} ${t("deleteClient")}?`)) onDelete(activeClient.id);
                }}
              >
                <Trash2 size={14} /> {t("deleteClient")}
              </button>
            )}
          </div>
        </div>
        <p className="invoice-client-note">
          {t("clientIsolationNote")}
          {!multiClientAllowed && clients.length >= 1 && <span className="invoice-client-pro-note">（{t("multiClientPro")}）</span>}
        </p>
      </div>
    </details>
  );
}


export default memo(ClientPanel);
