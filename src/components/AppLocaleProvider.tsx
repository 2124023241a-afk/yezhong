import { useCallback, useMemo, useState } from "react";
import { translateApp, type AppLocale } from "../lib/i18n";
import { AppLocaleCtx } from "./useAppLocale";

const LOCALE_KEY = "ft-app-locale";

function initialLocale(): AppLocale {
  try {
    const stored = localStorage.getItem(LOCALE_KEY);
    if (stored === "ja" || stored === "en" || stored === "zh") return stored;
  } catch {
    // ignore
  }
  const nav = typeof navigator !== "undefined" ? navigator.language || "" : "";
  if (/^zh/i.test(nav)) return "zh";
  if (/^en/i.test(nav)) return "en";
  return "ja";
}

export function AppLocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(initialLocale);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: Parameters<typeof translateApp>[1], vars?: Record<string, string | number>) =>
      translateApp(locale, key, vars),
    [locale]
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <AppLocaleCtx.Provider value={value}>{children}</AppLocaleCtx.Provider>;
}
