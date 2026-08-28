import { useState } from "react";
import { Check, Sparkles, X } from "lucide-react";
import type { BoardId } from "../config/boards";
import { useAppLocale } from "./useAppLocale";

interface Props {
  boardId: BoardId;
  title: string;
  steps: string[];
}

// ボード初回利用時のオンボーディング（3ステップ）。閉じると再表示しない。
export default function OnboardStrip({ boardId, title, steps }: Props) {
  const { t } = useAppLocale();
  const key = "ft-onboard-" + boardId;
  const [show, setShow] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(key);
    } catch {
      return true;
    }
  });

  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {}
    setShow(false);
  };

  return (
    <div className="onboard-strip">
      <div className="onboard-head">
        <Sparkles size={15} className="onboard-icon" />
        <strong>{title}</strong>
        <button type="button" className="cons-photo-delete" onClick={dismiss} title={t("onboardClose")}><X size={13} /></button>
      </div>
      <div className="onboard-steps">
        {steps.map((s, i) => (
          <span key={i}><Check size={12} /> <b>{i + 1}.</b> {s}</span>
        ))}
      </div>
    </div>
  );
}