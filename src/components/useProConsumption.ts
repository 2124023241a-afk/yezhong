import { useCallback } from "react";
import { useBilling } from "./BillingContext";
import { useToast } from "./useToast";
import { useAppLocale } from "./useAppLocale";

export function useProConsumption() {
  const { consumeProUse, openUpgrade } = useBilling();
  const { toast } = useToast();
  const { t } = useAppLocale();

  return useCallback(() => {
    if (consumeProUse()) return true;
    openUpgrade();
    toast("error", t("quotaExhausted"));
    return false;
  }, [consumeProUse, openUpgrade, t, toast]);
}
