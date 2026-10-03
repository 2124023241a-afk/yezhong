import { useState } from "react";
import { Save, X } from "lucide-react";
import { DEFAULT_EXPENSE_ACCOUNTS, DEFAULT_PAY_ACCOUNTS, loadAccountMaster, saveAccountMaster, type AccountMaster } from "../lib/invoice/journals";
import type { InvoiceT } from "./invoice/InvoiceHeader";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

const CAT_LABELS: Record<string, string> = {
  shiiire: "仕入",
  personnel: "人件費",
  utility: "光熱費",
  comm: "通信費",
  consumables: "消耗品",
  travel: "交通費",
  outsource: "外注費",
  rent: "賃借料",
  other: "その他",
};

const PAY_LABELS: Record<string, string> = {
  cash: "現金",
  card: "カード",
  transfer: "振込",
  other: "その他",
};

interface Props {
  t: InvoiceT;
  onClose: () => void;
}

// 勘定科目マスタの編集（仕訳の借方/貸方・カテゴリ/支払方法の科目）。
export default function AccountMasterModal({ t, onClose }: Props) {
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [master, setMaster] = useState<AccountMaster>(() => loadAccountMaster());

  const patch = (p: Partial<AccountMaster>) => setMaster((m) => ({ ...m, ...p }));

  const save = () => {
    saveAccountMaster(master);
    toast("success", t("accountMasterSaved"));
    onClose();
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("accountMasterTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3>{t("accountMasterTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="cons-form">
          <div className="cons-form-row">
            <label>{t("accountIncomeDebit")}
              <input value={master.incomeDebit} onChange={(e) => patch({ incomeDebit: e.target.value })} />
            </label>
            <label>{t("accountIncomeCredit")}
              <input value={master.incomeCredit} onChange={(e) => patch({ incomeCredit: e.target.value })} />
            </label>
          </div>
          <h4 className="account-master-sub">{t("accountExpenseByCategory")}</h4>
          {Object.keys(DEFAULT_EXPENSE_ACCOUNTS).map((k) => (
            <label key={k}>{CAT_LABELS[k] || k}
              <input value={master.expenseCategories[k] || ""} onChange={(e) => patch({ expenseCategories: { ...master.expenseCategories, [k]: e.target.value } })} />
            </label>
          ))}
          <h4 className="account-master-sub">{t("accountByPay")}</h4>
          {Object.keys(DEFAULT_PAY_ACCOUNTS).map((k) => (
            <label key={k}>{PAY_LABELS[k] || k}
              <input value={master.payMethods[k] || ""} onChange={(e) => patch({ payMethods: { ...master.payMethods, [k]: e.target.value } })} />
            </label>
          ))}
        </div>
        <div className="cons-modal-actions">
          <button className="cons-btn ghost" onClick={onClose}>{t("accountCancel")}</button>
          <button className="btn-primary" onClick={save}><Save size={14} /> {t("accountSave")}</button>
        </div>
      </div>
    </div>
  );
}
