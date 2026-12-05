"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useAppLocale, type AppLocale } from "@/i18n/locale";
import { backgroundFetchClient } from "@/lib/http/api";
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

  return { data: query.data, isError: query.isError, isPending: enabled && query.isPending };
}

const labels = {
  en: {
    catalog: "Provider catalog rate",
    fallback: "Gateway fallback rate",
    mixed: "Provider catalog rate + gateway fallback",
    unit: "per million tokens",
    image: "per image",
    second: "per second",
    character: "per character",
    page: "per page",
    query: "per query",
    unavailable: "Rate unavailable",
    failed: "Could not load rate",
    loading: "Loading rate",
    details: "Rate details",
    input: "Input",
    output: "Output",
    cacheRead: "Cache read",
    cacheWrite: "Cache write",
    reasoning: "Reasoning output",
    audioInput: "Audio input",
    audioOutput: "Audio output",
    videoOutput: "Video output",
    standard: "Standard",
    peak: "Peak",
    priority: "Priority",
    longContext: "Over 512K tokens",
    longContextPriority: "Priority, over 512K tokens",
    offPeak: "Off-peak",
  },
  "zh-CN": {
    catalog: "供应商目录费率",
    fallback: "网关兜底费率",
    mixed: "供应商目录费率 + 网关兜底",
    unit: "每百万 Token",
    image: "每张图像",
    second: "每秒",
    character: "每个字符",
    page: "每页",
    query: "每次查询",
    unavailable: "暂无费率",
    failed: "费率查询失败",
    loading: "正在查询费率",
    details: "费率明细",
    input: "输入",
    output: "输出",
    cacheRead: "缓存读取",
    cacheWrite: "缓存写入",
    reasoning: "推理输出",
    audioInput: "音频输入",
    audioOutput: "音频输出",
    videoOutput: "视频输出",
    standard: "标准",
    peak: "高峰",
    priority: "优先档",
    longContext: "超过 512K Token",
    longContextPriority: "优先档，超过 512K Token",
    offPeak: "低谷",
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

function unitRateLabel(field: string, copy: Copy) {
  if (field === "input_cost_per_audio_per_second") return copy.audioInput;
  if (field === "output_cost_per_audio_per_second") return copy.audioOutput;
  if (field === "output_cost_per_video_per_second") return copy.videoOutput;
  return field.startsWith("input_") ? copy.input : copy.output;
}

function readRates(rates: RateFields, copy: Copy, suffix = ""): Rate[] {
  return rateFields.flatMap(([field, label]) => {
    const key = `${field}${suffix}` as keyof RateFields;
    const amount = rates[key];
    return typeof amount === "number" && Number.isFinite(amount) ? [{ field: key, label: copy[label], amount }] : [];
  });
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

  if (!pricing?.currency || pricing.source === "unavailable" || (!pricing.rates && !pricing.unit_rates?.length)) {
    return (
      <span className="text-xs text-muted-foreground">
        {isPending ? copy.loading : isError ? copy.failed : copy.unavailable}
      </span>
    );
  }

  const fallbackFields = new Set(pricing.fallback_fields ?? []);
  const source =
    pricing.source === "gateway_fallback" ? copy.fallback : fallbackFields.size ? copy.mixed : copy.catalog;
  const formatter = new Intl.NumberFormat(language, { maximumSignificantDigits: 10 });
  const variantGroups = rateGroups.map(([label, suffix]) => ({
    label: label === "standard" && pricing.off_peak_pricing ? copy.peak : copy[label],
    unit: copy.unit,
    scale: 1_000_000,
    rates: readRates(pricing.rates ?? {}, copy, suffix),
  }));
  const tokenGroups = [
    ...variantGroups,
    ...(pricing.off_peak_pricing
      ? [{ label: copy.offPeak, unit: copy.unit, scale: 1_000_000, rates: readRates(pricing.off_peak_pricing, copy) }]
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

  const standard = tokenGroups.length ? variantGroups[0].rates : firstGroup.rates;
  const inputOutput = standard.filter(
    (rate) => rate.field === "input_cost_per_token" || rate.field === "output_cost_per_token",
  );
  const summary = inputOutput.length ? inputOutput : standard;
  const needsDetails = summary.length !== standard.length || groups.length > 1 || !summary.length || fallbackFields.size > 0;

  return (
    <div className="inline-flex min-w-32 max-w-56 flex-col items-end gap-0.5 whitespace-normal text-right text-xs">
      <span className="text-muted-foreground">{source}</span>
      <span className="text-muted-foreground">{pricing.currency} / {firstGroup.unit}</span>
      {summary.length > 0 && (
        <span className="flex flex-wrap justify-end gap-x-2 tabular-nums text-foreground">
          {tokenGroups.length > 1 && <span className="text-muted-foreground">{firstGroup.label}</span>}
          {summary.map((rate) => (
            <span key={rate.field} className="whitespace-nowrap">
              {rate.label} {formatter.format(rate.amount * firstGroup.scale)}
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
            <PopoverTitle>{copy.details}</PopoverTitle>
            {groups.map((group) => (
              <div key={group.label} className="space-y-0.5">
                <p className="text-xs font-medium">
                  {group.label === group.unit ? "" : `${group.label} · `}{pricing.currency} / {group.unit}
                  {group.label === copy.offPeak && fallbackFields.has("off_peak_pricing") ? ` · ${copy.fallback}` : ""}
                </p>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs">
                  {group.rates.map((rate) => (
                    <div key={rate.field} className="contents">
                      <dt className="text-muted-foreground">
                        {rate.label}{fallbackFields.has(rate.field) && group.label !== copy.offPeak ? ` · ${copy.fallback}` : ""}
                      </dt>
                      <dd className="text-right tabular-nums">{formatter.format(rate.amount * group.scale)}</dd>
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
