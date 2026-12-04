"use client";

import { Segmented } from "@/components/shared/Segmented";
import { useAppLocale, type AppLocale } from "@/i18n/locale";

const options = [
  { value: "en", label: "English" },
  { value: "zh-CN", label: "中文" },
] as const;

export function LanguageSelector() {
  const { locale, setLocale } = useAppLocale();

  return (
    <Segmented<AppLocale>
      label={locale === "zh-CN" ? "界面语言" : "Interface language"}
      value={locale}
      options={options}
      onChange={setLocale}
    />
  );
}
