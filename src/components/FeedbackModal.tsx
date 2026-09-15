import { useState } from "react";
import { MessageSquareText, Send, X } from "lucide-react";
import { SUPPORT_EMAIL } from "../config/billing";
import { trackEvent } from "../lib/analytics";
import { useToast } from "./useToast";

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function FeedbackModal({ open, onClose }: Props) {
  const { toast } = useToast();
  const [body, setBody] = useState("");
  if (!open) return null;

  const submit = () => {
    if (!SUPPORT_EMAIL) {
      toast("error", "サポートメールが未設定です。公開前に VITE_SUPPORT_EMAIL を設定してください。");
      return;
    }
    const subject = encodeURIComponent("業種AI フィードバック");
    const text = encodeURIComponent(body.trim() || "（本文なし）");
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${text}`;
    trackEvent("feedback_submitted");
    toast("success", "メールアプリを開いて送信してください。");
    setBody("");
    onClose();
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="フィードバック" onClick={onClose}>
      <div className="pricing-modal feedback-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} title="閉じる" aria-label="閉じる"><X size={14} /></button>
        <div className="modal-head">
          <MessageSquareText size={16} />
          <h3>フィードバックを送る</h3>
          <p>改善に役立てます。具体的な操作内容や問題点をお知らせください。</p>
        </div>
        <textarea
          className="feedback-textarea"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="フィードバック内容"
          placeholder="例: 請求書AIで領収書の金額が正しく読み取れなかった"
          rows={6}
        />
        <button className="modal-demo" onClick={submit}>
          <Send size={14} /> 送信
        </button>
      </div>
    </div>
  );
}
