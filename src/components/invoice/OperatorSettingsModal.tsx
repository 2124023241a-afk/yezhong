import { useState } from "react";
import { ShieldCheck, Trash2, UserRound, X } from "lucide-react";
import type { InvoiceT } from "./InvoiceHeader";
import {
  OPERATOR_ROLE_LABELS,
  type OperatorProfile,
  type OperatorRole,
  saveOperatorProfile,
  clearOperatorProfile,
} from "../../lib/invoice/operator";
import { useModalA11y } from "../useModalA11y";

interface Props {
  t: InvoiceT;
  profile: OperatorProfile | null;
  onSaved: (profile: OperatorProfile | null) => void;
  onClose: () => void;
}

// 操作者（入力者）の設定。監査イベントの operator として記録される。
export default function OperatorSettingsModal({ t, profile, onSaved, onClose }: Props) {
  const dialog = useModalA11y();
  const [name, setName] = useState(profile?.name || "");
  const [department, setDepartment] = useState(profile?.department || "");
  const [role, setRole] = useState<OperatorRole>(profile?.role || "staff");
  const [error, setError] = useState("");

  const save = () => {
    if (!name.trim()) {
      setError(t("operatorNameRequired"));
      return;
    }
    const saved = saveOperatorProfile({ name, department, role });
    onSaved(saved);
    onClose();
  };

  const clear = () => {
    clearOperatorProfile();
    onSaved(null);
    onClose();
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("operatorTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><UserRound size={16} /> {t("operatorTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("operatorDesc")}</p>
          <label>{t("operatorName")}
            <input
              value={name}
              onChange={(e) => { setName(e.target.value); setError(""); }}
              placeholder={t("operatorNamePlaceholder")}
              maxLength={40}
            />
          </label>
          {error && <p className="invoice-operator-error">{error}</p>}
          <label>{t("operatorDepartment")}
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder={t("operatorDepartmentPlaceholder")}
              maxLength={40}
            />
          </label>
          <label>{t("operatorRole")}
            <select value={role} onChange={(e) => setRole(e.target.value as OperatorRole)}>
              <option value="staff">{OPERATOR_ROLE_LABELS.staff}</option>
              <option value="admin">{OPERATOR_ROLE_LABELS.admin}</option>
            </select>
          </label>
          <p className="invoice-operator-note"><ShieldCheck size={13} /> {t("operatorRoleHint")}</p>
          <p className="invoice-operator-note">{t("operatorPrivacyNote")}</p>
        </div>
        <div className="cons-modal-actions">
          {profile && (
            <button className="cons-btn ghost danger" onClick={clear}>
              <Trash2 size={14} /> {t("operatorClear")}
            </button>
          )}
          <button className="cons-btn" onClick={save}>{t("save")}</button>
        </div>
      </div>
    </div>
  );
}
