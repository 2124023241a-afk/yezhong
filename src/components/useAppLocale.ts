import { createContext, useContext } from "react";
import { translateApp, type AppI18nKey, type AppLocale } from "../lib/i18n";

export interface AppLocaleState {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => void;
  t: (key: AppI18nKey, vars?: Record<string, string | number>) => string;
}

export const AppLocaleCtx = createContext<AppLocaleState>({
  locale: "ja",
  setLocale: () => {},
  t: (key) => translateApp("ja", key),
});

export function useAppLocale(): AppLocaleState {
  return useContext(AppLocaleCtx);
}
