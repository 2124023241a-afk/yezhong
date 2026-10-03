import { type ReactNode } from "react";
import { useModalA11y } from "./useModalA11y";

interface Props {
  className?: string;
  ariaLabel: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * モーダルの共通外枠（背景クリックで閉じる + アクセシビリティ対応）。
 * 個別モーダルは内側のレイアウトに集中できる。
 */
export default function ModalShell({ className, ariaLabel, onClose, children }: Props) {
  const dialog = useModalA11y();
  return (
    <div className="cons-modal-backdrop" onClick={onClose}>
      <div
        className={className ? `cons-modal ${className}` : "cons-modal"}
        {...dialog}
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
