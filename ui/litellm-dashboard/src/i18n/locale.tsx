"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { createTranslator } from "use-intl/core";
import { z } from "zod";
import { storageKey, useStoredValue } from "@/lib/storage";

const localeSchema = z.enum(["en", "zh-CN"]);
export type AppLocale = z.infer<typeof localeSchema>;

const localePreference = storageKey<AppLocale>("local", "litellm_ui_locale", localeSchema, "en");
const LocaleContext = createContext<{ locale: AppLocale; setLocale: (locale: AppLocale) => void }>({
  locale: "en",
  setLocale: () => undefined,
});

export function AppLocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useStoredValue(localePreference);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const preference = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <LocaleContext.Provider value={preference}>{children}</LocaleContext.Provider>;
}

export function useAppLocale() {
  return useContext(LocaleContext);
}

export function useMessages<Key extends string>(catalog: Readonly<Record<AppLocale, Readonly<Record<Key, string>>>>) {
  const { locale } = useAppLocale();
  return useMemo(() => createTranslator({ locale, messages: catalog[locale] }), [catalog, locale]);
}
