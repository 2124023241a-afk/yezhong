import { ArchiveRestore, Trash2, X } from "lucide-react";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";

export interface RecycleEntry {
  id: string;
  label: string;
  sub?: string;
}

interface Props {
  items: RecycleEntry[];
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
  onClose: () => void;
  confirmPurge?: boolean;
}

// 各ボード共通のゴミ箱（誤削除から復元・完全削除）。
export default function RecycleBin({ items, onRestore, onPurge, onClose, confirmPurge = true }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();

  const purge = (id: string) => {
    if (confirmPurge && !window.confirm(t("recyclePurgeConfirm"))) return;
    onPurge(id);
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("recycleTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3>{t("recycleTitle")} ({items.length})</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        {items.length === 0 ? (
          <div className="cons-empty small">
            <ArchiveRestore size={24} />
            <p>{t("recycleEmpty")}</p>
          </div>
        ) : (
          <div className="cons-log-list">
            {items.map((it) => (
              <div key={it.id} className="cons-log-card">
                <div className="cons-log-body">
                  <p className="cons-log-work">{it.label}</p>
                  {it.sub && <div className="cons-log-meta"><span>{it.sub}</span></div>}
                </div>
                <button type="button" className="cons-btn ghost" onClick={() => onRestore(it.id)} title={t("recycleRestore")}>
                  <ArchiveRestore size={14} /> {t("recycleRestore")}
                </button>
                <button type="button" className="cons-btn ghost danger" onClick={() => purge(it.id)} title={t("recyclePurge")}>
                  <Trash2 size={14} /> {t("recyclePurge")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
