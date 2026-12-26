import { DatabaseBackup } from "lucide-react";
import { useDataSafety } from "./DataSafetyContext";
import { useAppLocale } from "./useAppLocale";

export default function DataSafetyButton() {
  const { t } = useAppLocale();
  const { openDataSafety, status } = useDataSafety();
  const label = status === "attention"
    ? t("dataSafetyAttention")
    : status === "unknown"
      ? t("dataSafetyUnknown")
      : t("dataSafetyReady");

  return (
    <button
      className={`topnav-search data-safety-trigger ${status}`}
      type="button"
      onClick={openDataSafety}
      title={label}
      aria-label={label}
    >
      <DatabaseBackup size={16} />
      {status !== "normal" && <span className="data-safety-dot" aria-hidden="true" />}
    </button>
  );
}
