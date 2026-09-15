import { useRef, useState } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { ocrBoardDocument, type BoardOcrResult } from "../lib/boardOcr";
import { useAppLocale } from "./useAppLocale";
import { useToast } from "./useToast";

interface Props {
  label: string;
  onResult: (r: BoardOcrResult) => void;
  onError?: () => void;
}

// ボード共通の「撮影して自動入力」ボタン。
export default function BoardOcrButton({ label, onResult, onError }: Props) {
  const { t } = useAppLocale();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handle = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const r = await ocrBoardDocument(file);
      onResult(r);
      toast("success", t("ocrBoardDone"));
    } catch (err) {
      console.error(err);
      toast("error", t("ocrBoardError"));
      onError?.();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <>
      <button
        type="button"
        className="cons-capture-btn"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? <LoaderCircle size={14} className="spin" /> : <Camera size={14} />}
        {busy ? t("ocrBoardBusy") : label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => void handle(e.target.files)}
      />
    </>
  );
}