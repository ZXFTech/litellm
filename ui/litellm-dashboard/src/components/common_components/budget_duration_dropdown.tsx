import React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMessages, type AppLocale } from "@/i18n/locale";

export const NEVER_RESETS_BUDGET_DURATION = "none";

const copy = {
  en: {
    never: "Never resets",
    hourly: "hourly",
    daily: "daily",
    weekly: "weekly",
    monthly: "monthly",
    notSet: "Not set",
    placeholder: "n/a",
  },
  "zh-CN": {
    never: "从不重置",
    hourly: "每小时",
    daily: "每天",
    weekly: "每周",
    monthly: "每月",
    notSet: "未设置",
    placeholder: "未设置",
  },
};

const DURATION_KEYS = { "1h": "hourly", "24h": "daily", "7d": "weekly", "30d": "monthly" } as const;

interface BudgetDurationDropdownProps {
  id?: string;
  value?: string | null;
  onChange?: (value: string | null) => void;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  showNeverResets?: boolean;
}

const BudgetDurationDropdown: React.FC<BudgetDurationDropdownProps> = ({
  id,
  value,
  onChange,
  className = "",
  style = {},
  placeholder,
  showNeverResets = false,
}) => {
  const t = useMessages(copy);
  const emptyLabel = placeholder ?? t("placeholder");
  const durationItems = [
    { value: NEVER_RESETS_BUDGET_DURATION, label: t("never") },
    ...Object.entries(DURATION_KEYS).map(([value, key]) => ({ value, label: t(key) })),
  ];

  return (
    <Select items={durationItems} value={value || null} onValueChange={onChange}>
      <SelectTrigger id={id} className={`w-full ${className}`} style={style}>
        <SelectValue placeholder={emptyLabel} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={null}>{emptyLabel}</SelectItem>
        {durationItems
          .filter((item) => showNeverResets || item.value !== NEVER_RESETS_BUDGET_DURATION)
          .map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
};

export const getBudgetDurationLabel = (value: string | null | undefined, locale: AppLocale = "en"): string => {
  const key = Object.entries(DURATION_KEYS).find(([duration]) => duration === value)?.[1];
  return key ? copy[locale][key] : value || copy[locale].notSet;
};

export default BudgetDurationDropdown;
