import { ArchiveRestore, Trash2, X } from "lucide-react";
import { useAppLocale } from "./useAppLocale";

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
}

// 各ボード共通のゴミ箱（誤削除から復元・完全削除）。
export default function RecycleBin({ items, onRestore, onPurge, onClose }: Props) {
  const { t } = useAppLocale();

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" onClick={(e) => e.stopPropagation()}>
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
                  <ArchiveRestore size={13} /> {t("recycleRestore")}
                </button>
                <button type="button" className="cons-btn ghost danger" onClick={() => onPurge(it.id)} title={t("recyclePurge")}>
                  <Trash2 size={13} /> {t("recyclePurge")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}