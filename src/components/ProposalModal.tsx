import { useState } from "react";
import { Download, X } from "lucide-react";
import { buildProposalHtml, type ProposalType } from "../lib/proposal";
import { htmlToPdfBlob } from "../utils/converters";
import { useAppLocale } from "./useAppLocale";
import { useModalA11y } from "./useModalA11y";
import { useToast } from "./useToast";

interface Props {
  onClose: () => void;
}

const TYPES: { id: ProposalType; label: string }[] = [
  { id: "accounting", label: "記帳代行・税理士事務所" },
  { id: "care", label: "介護事業所" },
  { id: "construction", label: "建設業者" },
  { id: "logistics", label: "運送・物流業者" },
  { id: "retail", label: "小売・飲食店" },
  { id: "generic", label: "一般（プラットフォーム紹介）" },
];

// 顧客紹介用の一頁提案PDFを生成する。
export default function ProposalModal({ onClose }: Props) {
  const { t } = useAppLocale();
  const dialog = useModalA11y();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const generate = async (type: ProposalType) => {
    setBusy(true);
    try {
      const html = buildProposalHtml(type);
      const blob = await htmlToPdfBlob(html);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `業種AI提案_${type}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast("success", t("proposalDone"));
    } catch (err) {
      console.error(err);
      toast("error", t("proposalError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div className="cons-modal" {...dialog} aria-label={t("proposalTitle")} onClick={(e) => e.stopPropagation()}>
        <div className="cons-modal-head">
          <h3>{t("proposalTitle")}</h3>
          <button type="button" className="cons-modal-close" onClick={onClose}><X size={16} /></button>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("proposalDesc")}</p>
        <div className="proposal-types">
          {TYPES.map((ty) => (
            <button key={ty.id} type="button" className="proposal-type" disabled={busy} onClick={() => void generate(ty.id)}>
              <Download size={14} /> {ty.label}
            </button>
          ))}
        </div>
        {busy && <small style={{ color: "var(--text-muted)" }}>{t("backupBusy")}</small>}
      </div>
    </div>
  );
}
