import { useCallback } from "react";
import { translateApp } from "../lib/i18n";
import { AppLocaleCtx } from "./useAppLocale";

export function AppLocaleProvider({ children }: { children: React.ReactNode }) {
  const t = useCallback(
    (key: Parameters<typeof translateApp>[1], vars?: Record<string, string | number>) => translateApp("ja", key, vars),
    []
  );

  return <AppLocaleCtx.Provider value={{ locale: "ja", setLocale: () => {}, t }}>{children}</AppLocaleCtx.Provider>;
}
