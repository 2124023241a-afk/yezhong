import { useState } from "react";
import { Building2, Plus, Save, Trash2, X } from "lucide-react";
import type { InvoiceT } from "./invoice/InvoiceHeader";
import { loadCustomers, saveCustomers, type Customer } from "../lib/customers";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  t: InvoiceT;
  onClose: () => void;
}

// 横断取引先マスタ（住所・連絡先・備考を持つ業務マスタ）。
export default function CustomerMasterModal({ t, onClose }: Props) {
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", address: "", email: "", phone: "", notes: "" });

  const commit = () => {
    const name = form.name.trim();
    if (!name) {
      toast("error", t("custNameRequired"));
      return;
    }
    const next = editingId
      ? customers.map((c) => (c.id === editingId ? { ...c, ...form, name } : c))
      : [...customers, { id: `c${Date.now().toString(36)}`, name, address: form.address, email: form.email, phone: form.phone, notes: form.notes, createdAt: Date.now() }];
    saveCustomers(next);
    setCustomers(next);
    setEditingId(null);
    setForm({ name: "", address: "", email: "", phone: "", notes: "" });
    toast("success", t("custSaved"));
  };

  const startEdit = (c: Customer) => {
    setEditingId(c.id);
    setForm({ name: c.name, address: c.address, email: c.email, phone: c.phone, notes: c.notes });
  };

  const remove = (id: string) => {
    const next = customers.filter((c) => c.id !== id);
    saveCustomers(next);
    setCustomers(next);
    toast("success", t("custDeleted"));
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("custTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3><Building2 size={16} /> {t("custTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-muted,#64748b)" }}>
          {t("custNote")}
        </p>

        <div className="cust-form">
          <input value={form.name} placeholder={t("custName")} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          <input value={form.address} placeholder={t("custAddress")} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
          <div className="cust-form-row">
            <input value={form.email} placeholder={t("custEmail")} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
            <input value={form.phone} placeholder={t("custPhone")} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
          </div>
          <textarea value={form.notes} placeholder={t("custNotes")} rows={2} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
          <button type="button" className="btn-primary" onClick={commit}>
            <Save size={14} /> {editingId ? t("custUpdate") : t("custAdd")}
          </button>
        </div>

        <div className="cust-list">
          {customers.map((c) => (
            <div key={c.id} className="cust-row">
              <div className="cust-row-main">
                <strong>{c.name}</strong>
                <small>{[c.address, c.email, c.phone].filter(Boolean).join(" ・ ")}</small>
              </div>
              <div className="cust-row-actions">
                <button type="button" className="cons-btn ghost" onClick={() => startEdit(c)}><Plus size={12} /> {t("custEdit")}</button>
                <button type="button" className="cons-btn ghost danger" onClick={() => remove(c.id)}><Trash2 size={12} /> {t("custDelete")}</button>
              </div>
            </div>
          ))}
          {customers.length === 0 && <p style={{ fontSize: 12, color: "var(--text-muted,#94a3b8)" }}>{t("custEmpty")}</p>}
        </div>

        <div className="cons-modal-actions">
          <button type="button" className="cons-btn ghost" onClick={onClose}>{t("custClose")}</button>
        </div>
      </div>
    </div>
  );
}
