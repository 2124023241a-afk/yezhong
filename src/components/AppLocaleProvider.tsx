import { useCallback, useMemo } from "react";
import { translateApp, type AppI18nKey, type AppLocale } from "../lib/i18n";
import { AppLocaleCtx } from "./useAppLocale";

export function AppLocaleProvider({ children }: { children: React.ReactNode }) {
  const locale: AppLocale = "ja";

  const t = useCallback(
    (key: AppI18nKey, vars?: Record<string, string | number>) => translateApp(locale, key, vars),
    [locale]
  );

  const value = useMemo(() => ({ locale, t }), [locale, t]);

  return <AppLocaleCtx.Provider value={value}>{children}</AppLocaleCtx.Provider>;
}