"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ButtonFeedbackIcon } from "@/components/ui/button-feedback-icon";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useAppLocale, type AppLocale } from "@/i18n/locale";
import { backgroundFetchClient } from "@/lib/http/api";
import { ApiError } from "@/lib/http/client";
import { getRequestBaseUrl } from "@/lib/http/runtime";
import type { paths } from "@/lib/http/schema";
import { providerCatalogKey } from "@/lib/providerCatalog";

type PreviewRoute = paths["/provider-catalog/pricing/preview"]["post"];
type PreviewInput = PreviewRoute["requestBody"]["content"]["application/json"]["preview"];
type PreviewResponse = PreviewRoute["responses"][200]["content"]["application/json"];
type PreviewRow = PreviewResponse["data"][number];

const previewBatchSize = 100;

export function useModelPricingPreview(input: PreviewInput | null, userId?: string | null) {
  const enabled = Boolean(input?.models.length);
  const query = useQuery({
    queryKey: [...providerCatalogKey, "pricing", getRequestBaseUrl(), userId, input],
    enabled,
    retry: false,
    queryFn: async ({ signal }): Promise<PreviewResponse> => {
      const data: PreviewRow[] = [];
      if (!input) return { data };

      for (let index = 0; index < input.models.length; index += previewBatchSize) {
        const response = await backgroundFetchClient.POST("/provider-catalog/pricing/preview", {
          body: { preview: { ...input, models: input.models.slice(index, index + previewBatchSize) } },
          signal,
        });
        data.push(...(response.data?.data ?? []));
      }
      return { data };
    },
  });

  const denied = query.error instanceof ApiError && (query.error.status === 401 || query.error.status === 403);
  return {
    data: denied ? undefined : query.data,
    isError: enabled && query.isError && !denied,
    isPending: enabled && query.isPending,
    isFetching: enabled && query.isFetching,
    refetch: query.refetch,
  };
}

const labels = {
  en: {
    catalog: "Provider catalog rate",
    fallback: "Gateway fallback rate",
    mixed: "Provider catalog rate + gateway fallback",
    unit: "per million tokens",
    token: "per token",
    image: "per image",
    second: "per second",
    character: "per character",
    page: "per page",
    query: "per query",
    unavailable: "Rate unavailable",
    failed: "Could not load rate",
    stale: "Could not refresh rates. Showing the previous rates.",
    retry: "Retry rates",
    restored: "Rates updated",
    loading: "Loading rate",
    details: "Rate details",
    close: "Close",
    input: "Input",
    output: "Output",
    cacheRead: "Cache read",
    cacheWrite: "Cache write",
    reasoning: "Reasoning output",
    audioInput: "Audio input",
    audioOutput: "Audio output",
    videoInput: "Video input",
    videoOutput: "Video output",
    duration: "Duration",
    ocr: "OCR",
    annotation: "Annotation",
    standard: "Standard",
    peak: "Peak",
    priority: "Priority",
    longContext: "Over 512K tokens",
    longContextPriority: "Priority, over 512K tokens",
    offPeak: "Off-peak",
    everyDay: "Every day",
    allDay: "All day",
    holidays: "Includes configured holidays",
  },
  "zh-CN": {
    catalog: "供应商目录费率",
    fallback: "网关兜底费率",
    mixed: "供应商目录费率 + 网关兜底",
    unit: "每百万 Token",
    token: "每 Token",
    image: "每张图像",
    second: "每秒",
    character: "每个字符",
    page: "每页",
    query: "每次查询",
    unavailable: "暂无费率",
    failed: "费率查询失败",
    stale: "费率刷新失败，仍显示上次结果",
    retry: "重试费率",
    restored: "费率已更新",
    loading: "正在查询费率",
    details: "费率明细",
    close: "关闭",
    input: "输入",
    output: "输出",
    cacheRead: "缓存读取",
    cacheWrite: "缓存写入",
    reasoning: "推理输出",
    audioInput: "音频输入",
    audioOutput: "音频输出",
    videoInput: "视频输入",
    videoOutput: "视频输出",
    duration: "时长",
    ocr: "OCR",
    annotation: "标注",
    standard: "标准",
    peak: "高峰",
    priority: "优先档",
    longContext: "超过 512K Token",
    longContextPriority: "优先档，超过 512K Token",
    offPeak: "低谷",
    everyDay: "每天",
    allDay: "全天",
    holidays: "含已配置的节假日",
  },
};

const rateFields = [
  ["input_cost_per_token", "input"],
  ["output_cost_per_token", "output"],
  ["cache_read_input_token_cost", "cacheRead"],
  ["cache_creation_input_token_cost", "cacheWrite"],
  ["output_cost_per_reasoning_token", "reasoning"],
] as const;

const rateGroups = [
  ["standard", ""],
  ["priority", "_priority"],
  ["longContext", "_above_512k_tokens"],
  ["longContextPriority", "_above_512k_tokens_priority"],
] as const;

type Copy = (typeof labels)[AppLocale];
type RateFields = NonNullable<PreviewRow["rates"]>;
type Rate = { field: string; label: string; amount: number };
type RateGroup = { label: string; unit: string; scale: number; rates: Rate[] };

const labelledUnitRates = {
  cost_per_second: "duration",
  input_cost_per_audio_per_second: "audioInput",
  output_cost_per_audio_per_second: "audioOutput",
  input_cost_per_video_per_second: "videoInput",
  output_cost_per_video_per_second: "videoOutput",
  ocr_cost_per_page: "ocr",
  annotation_cost_per_page: "annotation",
} satisfies Record<string, keyof Copy>;

function unitRateLabel(field: string, copy: Copy) {
  const label = Object.hasOwn(labelledUnitRates, field)
    ? labelledUnitRates[field as keyof typeof labelledUnitRates]
    : field.startsWith("input_") ? "input" : "output";
  return copy[label];
}

function readRates(rates: RateFields, copy: Copy, suffix = ""): Rate[] {
  return rateFields.flatMap(([field, label]) => {
    const key = `${field}${suffix}` as keyof RateFields;
    const amount = rates[key];
    return typeof amount === "number" && Number.isFinite(amount) ? [{ field: key, label: copy[label], amount }] : [];
  });
}

function tokenGroup(label: string, rates: Rate[], copy: Copy): RateGroup {
  const perMillion = rates.every(({ amount }) => Number.isFinite(amount * 1_000_000));
  return { label, rates, unit: perMillion ? copy.unit : copy.token, scale: perMillion ? 1_000_000 : 1 };
}

function OffPeakSchedule({
  schedule,
  hasHolidays,
  locale,
}: {
  schedule: NonNullable<PreviewRow["off_peak_pricing"]>;
  hasHolidays: boolean;
  locale: AppLocale;
}) {
  const copy = labels[locale];
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const windows = [
    ...(schedule.hours_utc ? [{ hours_utc: schedule.hours_utc, weekdays: null }] : []),
    ...(schedule.windows ?? []),
  ];

  return (
    <ul className="space-y-0.5 text-xs text-muted-foreground">
      {windows.map((rule) => {
        const hours = typeof rule.hours_utc === "string" ? [rule.hours_utc] : rule.hours_utc;
        const periods = hours.map((range) => {
          const [start, end] = range.split("-").map((time) => time.trim());
          return start === end ? copy.allDay : `${start}–${end} UTC`;
        });
        const days = rule.weekdays?.length
          ? `${rule.weekdays.map((day) => weekday.format(new Date(Date.UTC(2024, 0, day)))).join(" / ")} (${schedule.weekday_timezone ?? "UTC"})`
          : copy.everyDay;
        return <li key={`${days} ${periods.join(", ")}`}>{days} · {periods.join(", ")}</li>;
      })}
      {hasHolidays && <li>{copy.holidays} ({schedule.weekday_timezone ?? "UTC"})</li>}
    </ul>
  );
}

export function ModelPricingRecovery({ lookup }: { lookup: ReturnType<typeof useModelPricingPreview> }) {
  const copy = labels[useAppLocale().locale];
  const action = useRef<HTMLButtonElement>(null);
  const [retrying, setRetrying] = useState(false);
  const [restored, setRestored] = useState(false);

  const retry = async () => {
    setRetrying(true);
    try {
      const result = await lookup.refetch();
      if (!result.isError && document.activeElement === action.current) setRestored(true);
    } finally {
      setRetrying(false);
    }
  };

  const failed = lookup.isError || retrying;
  const visible = failed || restored;

  return (
    <div className={visible ? "flex flex-wrap items-center gap-2 pt-2" : "sr-only"}>
      <span aria-live="polite" aria-atomic="true" className={failed ? "text-sm text-muted-foreground" : "sr-only"}>
        {failed ? (lookup.data ? copy.stale : copy.failed) : restored ? copy.restored : ""}
      </span>
      {visible && (
        <Button
          ref={action}
          type="button"
          size="sm"
          variant="outline"
          disabled={lookup.isFetching || retrying || restored}
          focusableWhenDisabled
          aria-busy={retrying}
          onBlur={() => setRestored(false)}
          onClick={() => void retry()}
        >
          {retrying && <ButtonFeedbackIcon status="loading" />}
          {copy.retry}
        </Button>
      )}
    </div>
  );
}

type ModelPricingProps = {
  pricing?: PreviewRow;
  isPending?: boolean;
  isError?: boolean;
  locale?: AppLocale;
};

export function ModelPricing({ pricing, isPending, isError, locale }: ModelPricingProps) {
  const appLocale = useAppLocale().locale;
  const language = locale ?? appLocale;
  const copy = labels[language];

  if (!pricing?.currency || pricing.source === "unavailable") {
    if (isError) return <span aria-label={copy.failed} className="text-xs text-muted-foreground">—</span>;
    return (
      <span className="text-xs text-muted-foreground">
        {isPending ? copy.loading : copy.unavailable}
      </span>
    );
  }

  const fallbackFields = new Set(pricing.fallback_fields ?? []);
  const source =
    pricing.source === "gateway_fallback" ? copy.fallback : fallbackFields.size ? copy.mixed : copy.catalog;
  const formatter = new Intl.NumberFormat(language, { maximumSignificantDigits: 10 });
  const scientific = new Intl.NumberFormat(language, { notation: "scientific", maximumSignificantDigits: 10 });
  const amountText = (amount: number) => (amount >= 1e12 ? scientific : formatter).format(amount);
  const variantGroups = rateGroups.map(([label, suffix]) =>
    tokenGroup(
      label === "standard" && pricing.off_peak_pricing ? copy.peak : copy[label],
      readRates(pricing.rates ?? {}, copy, suffix),
      copy,
    ),
  );
  const tokenGroups = [
    ...variantGroups,
    ...(pricing.off_peak_pricing
      ? [tokenGroup(copy.offPeak, readRates(pricing.off_peak_pricing, copy), copy)]
      : []),
  ].filter((group) => group.rates.length > 0);
  const unitGroups = [...new Set(pricing.unit_rates?.map((rate) => rate.unit))].map((unit) => ({
    label: copy[unit],
    unit: copy[unit],
    scale: 1,
    rates: (pricing.unit_rates ?? []).filter((rate) => rate.unit === unit).map((rate) => ({
      field: rate.field,
      label: unitRateLabel(rate.field, copy),
      amount: rate.amount,
    })),
  }));
  const groups = [...tokenGroups, ...unitGroups];
  const firstGroup = groups[0];
  if (!firstGroup) return <span className="text-xs text-muted-foreground">{copy.unavailable}</span>;

  const { rates: standard } = firstGroup;
  const inputOutput = standard.filter(
    (rate) => rate.field === "input_cost_per_token" || rate.field === "output_cost_per_token",
  );
  const summary = inputOutput.length ? inputOutput : standard;
  const showGroupLabel = tokenGroups.length > 1 || (tokenGroups.length === 1 && firstGroup !== variantGroups[0]);
  const needsDetails =
    summary.length !== standard.length || groups.length > 1 || Boolean(pricing.off_peak_pricing) || fallbackFields.size > 0;

  return (
    <div className="inline-flex min-w-32 max-w-56 flex-col items-end gap-0.5 whitespace-normal text-right text-xs">
      <span className="text-muted-foreground">{source}</span>
      <span className="text-muted-foreground">{pricing.currency} / {firstGroup.unit}</span>
      {summary.length > 0 && (
        <span className="flex flex-wrap justify-end gap-x-2 tabular-nums text-foreground">
          {showGroupLabel && <span className="text-muted-foreground">{firstGroup.label}</span>}
          {summary.map((rate) => (
            <span key={rate.field} className="whitespace-nowrap">
              {rate.label} {amountText(rate.amount * firstGroup.scale)}
            </span>
          ))}
        </span>
      )}
      {needsDetails && (
        <Popover>
          <PopoverTrigger
            render={<Button type="button" size={null} variant="link" className="h-auto min-h-6 px-0 py-0 text-xs" />}
            aria-label={`${copy.details} (${pricing.model_name ?? pricing.model})`}
          >
            {copy.details}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72">
            <div className="flex items-center justify-between gap-2">
              <PopoverTitle>{copy.details}</PopoverTitle>
              <PopoverClose render={<Button variant="ghost" size="sm" type="button" />}>{copy.close}</PopoverClose>
            </div>
            {groups.map((group) => (
              <div key={group.label} className="space-y-0.5">
                <p className="text-xs font-medium">
                  {group.label === group.unit ? "" : `${group.label} · `}{pricing.currency} / {group.unit}
                  {group.label === copy.offPeak && fallbackFields.has("off_peak_pricing") ? ` · ${copy.fallback}` : ""}
                </p>
                {group.label === copy.offPeak && pricing.off_peak_pricing && (
                  <OffPeakSchedule
                    schedule={pricing.off_peak_pricing}
                    hasHolidays={Boolean(pricing.off_peak_holidays?.length)}
                    locale={language}
                  />
                )}
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs">
                  {group.rates.map((rate) => (
                    <div key={rate.field} className="contents">
                      <dt className="text-muted-foreground">
                        {rate.label}{fallbackFields.has(rate.field) && group.label !== copy.offPeak ? ` · ${copy.fallback}` : ""}
                      </dt>
                      <dd className="text-right tabular-nums">{amountText(rate.amount * group.scale)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
