import { useEffect, useState } from "react";
import { AlertCircle, Check, LoaderCircle, RotateCcw } from "lucide-react";
import { useAppLocale } from "./useAppLocale";
import type { PersistStatus } from "../lib/useDebouncedPersist";

interface Props {
  statuses: PersistStatus[];
  onRetry: () => void;
}

export default function BoardSaveStatus({ statuses, onRetry }: Props) {
  const { t } = useAppLocale();
  const hasError = statuses.includes("error");
  const isSaving = statuses.includes("pending") || statuses.includes("saving");
  const hasSaved = statuses.includes("saved");
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    if (!hasSaved || hasError || isSaving) {
      setShowSaved(false);
      return;
    }
    setShowSaved(true);
    const timer = window.setTimeout(() => setShowSaved(false), 1800);
    return () => window.clearTimeout(timer);
  }, [hasError, hasSaved, isSaving]);

  if (hasError) {
    return (
      <div className="board-save-status error" data-persist-status="error" role="alert">
        <AlertCircle size={15} aria-hidden="true" />
        <span>{t("boardSaveError")}</span>
        <button type="button" onClick={onRetry} disabled={isSaving}>
          <RotateCcw size={13} aria-hidden="true" /> {t("boardSaveRetry")}
        </button>
      </div>
    );
  }

  if (isSaving) {
    return (
      <div className="board-save-status" data-persist-status="saving" role="status">
        <LoaderCircle size={14} className="board-save-spinner" aria-hidden="true" />
        <span>{t("boardSaving")}</span>
      </div>
    );
  }

  if (showSaved) {
    return (
      <div className="board-save-status saved" data-persist-status="saved" role="status">
        <Check size={14} aria-hidden="true" />
        <span>{t("boardSaved")}</span>
      </div>
    );
  }

  return null;
}
