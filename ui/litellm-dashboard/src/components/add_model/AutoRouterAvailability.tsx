import { createTranslator } from "use-intl/core";
import { useMessages } from "@/i18n/locale";
import { createContext, useContext, useEffect, useState } from "react";
import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { apiClient } from "@/components/networking";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import type { components } from "@/lib/http/schema";

const availabilityMessages = {
  en: {
    checking: "Checking availability",
    retryBeforeSave: "Could not check availability. Retry before saving.",
    unavailable: "Availability unavailable",
    used: "Used by this router",
    remaining: "{remaining} of {limit} available",
    contact: "Talk to our team",
    note: "{label}: {availability}",
    heuristicRouters: "Heuristic v2 routers",
    capabilityRouters: "Capability routers",
    fuseRouters: "Fuse v2 routers",
    customTiers: "Custom tiers or prompts",
    ruleTuning: "Rule-based tuning",
    viewLimits: "View limits",
    routingLimits: "Routing and customization limits",
    limitHelp:
      "Rule-based, Complexity, and OSS are unlimited with built-in settings. Choose or change tier models freely. Customization allowances are shared across this proxy.",
    unlimited: "Unlimited",
    customHelp:
      "Custom tier definitions and written classifier instructions share one allowance. Built-in prompts and display-name changes do not use it.",
    tuningHelp:
      "Changing scoring rules, such as weights, thresholds, keywords, or custom dimensions, uses the Rule-based tuning allowance. It also applies to Heuristic first and Hybrid. Recorded settings on existing routers are preserved; new routers start from built-in rules.",
    needHigherLimit: "Need a higher limit?",
  },
  "zh-CN": {
    checking: "正在检查可用配额",
    retryBeforeSave: "无法检查可用配额，请重试后再保存。",
    unavailable: "无法获取配额",
    used: "此路由器已占用",
    remaining: "可用 {remaining} / {limit}",
    contact: "联系我们的团队",
    note: "{label}：{availability}",
    heuristicRouters: "启发式 v2 路由器",
    capabilityRouters: "能力路由器",
    fuseRouters: "Fuse v2 路由器",
    customTiers: "自定义层级或提示词",
    ruleTuning: "基于规则的调优",
    viewLimits: "查看限额",
    routingLimits: "路由和自定义限额",
    limitHelp:
      "使用内置设置时，基于规则、复杂度和 OSS 路由器不限数量。可自由选择和更换层级模型。自定义配额由本网关共享。",
    unlimited: "无限制",
    customHelp: "自定义层级定义和分类说明共享一项配额。内置提示词和显示名称修改不占用该配额。",
    tuningHelp:
      "修改权重、阈值、关键词或自定义维度等评分规则会占用规则调优配额。启发式优先和混合模式也适用此配额。已有路由器保留原设置，新路由器从内置规则开始。",
    needHigherLimit: "需要更高限额？",
  },
};

const defaultTranslate = createTranslator({ locale: "en", messages: availabilityMessages.en });

type Availability = components["schemas"]["AutoRouterAvailabilityResponse"];
type Request = components["schemas"]["AutoRouterAvailabilityRequest"];
export type Allowance = components["schemas"]["AutoRouterAllowance"];

type AvailabilityState = {
  data?: Availability;
  isPending: boolean;
  isError: boolean;
  isChecking?: boolean;
  refetch?: () => unknown;
};

export const AutoRouterAvailabilityContext = createContext<AvailabilityState>({ isPending: true, isError: false });

export const useAutoRouterAvailability = (accessToken: string, body: Request, enabled = true) => {
  const t = useMessages(availabilityMessages);
  const serialized = JSON.stringify(body.complexity_router_config ?? null);
  const [debounced, setDebounced] = useState(serialized);
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(serialized), 300);
    return () => clearTimeout(timeout);
  }, [serialized]);
  const options: UseQueryOptions<Availability> = {
    queryKey: ["autoRouterAvailability", accessToken, body.team_id, body.saved_model_id, debounced],
    queryFn: ({ signal }) =>
      apiClient.post<Availability>("/auto_router/availability", {
        accessToken,
        body: { ...body, complexity_router_config: JSON.parse(debounced) },
        signal,
      }),
    enabled: enabled && Boolean(accessToken),
    placeholderData: (previous, previousQuery) => {
      const key = previousQuery?.queryKey;
      return key?.[1] === accessToken && key[2] === body.team_id && key[3] === body.saved_model_id
        ? previous
        : undefined;
    },
    refetchOnMount: "always",
    staleTime: 0,
    retry: false,
  };
  const query = useQuery(options);
  const isChecking = query.isFetching || query.isPlaceholderData || serialized !== debounced;
  const saveBlockedReason = () => {
    if (!enabled) return null;
    if (query.isPending || isChecking) return t("checking");
    if (query.isError || !query.data) return t("retryBeforeSave");
    return query.data.error ?? null;
  };
  return {
    ...query,
    isPending: query.isPending || (query.isFetching && !query.isFetchedAfterMount),
    isChecking,
    saveBlockedReason: saveBlockedReason(),
  };
};

export const allowanceLabel = (allowance?: Allowance, t = defaultTranslate): string | null => {
  if (!allowance?.available) return t("unavailable");
  if (allowance.limit == null) return null;
  if (allowance.used_by_this_router) return t("used");
  return t("remaining", { remaining: String(allowance.remaining), limit: String(allowance.limit) });
};

const availabilityLabel = (state: AvailabilityState, key: string, t: typeof defaultTranslate) => {
  if (state.isPending || state.isChecking) return t("checking");
  if (state.isError) return t("unavailable");
  return allowanceLabel(
    state.data?.allowances.find((entry) => entry.key === key),
    t,
  );
};

export const useAllowanceLabel = (key: string) => {
  const state = useContext(AutoRouterAvailabilityContext);
  const t = useMessages(availabilityMessages);
  return availabilityLabel(state, key, t);
};

export const isAllowanceExhausted = (allowance?: Allowance) =>
  Boolean(allowance?.available && allowance.limit != null && allowance.remaining === 0) &&
  !allowance?.used_by_this_router;

export const AUTO_ROUTER_CONTACT_URL = "https://calendly.com/tin-berri/litellm-auto-router-pricing-discussion";

export const AutoRouterContactLink = ({ features, message }: { features?: string[]; message?: string }) => {
  const t = useMessages(availabilityMessages);
  const state = useContext(AutoRouterAvailabilityContext);
  if (state.isPending || state.isError || state.isChecking) return null;
  const exhausted = state.data?.allowances.some(
    (entry) => (!features || features.includes(entry.key)) && isAllowanceExhausted(entry),
  );
  if (!exhausted) return null;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1 text-xs leading-5 text-muted-foreground">
      {message}
      <a
        href={AUTO_ROUTER_CONTACT_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
      >
        {t("contact")}
      </a>
    </span>
  );
};

export const AutoRouterAllowanceLabel = ({ feature }: { feature: string }) => {
  const label = useAllowanceLabel(feature);
  return label ? (
    <span className="shrink-0 whitespace-nowrap text-xs leading-5 tabular-nums text-muted-foreground">{label}</span>
  ) : null;
};

export const AutoRouterAllowanceNote = ({ feature, label }: { feature: string; label: string }) => {
  const t = useMessages(availabilityMessages);
  const availability = useAllowanceLabel(feature);
  return availability ? (
    <p className="text-xs leading-5 text-muted-foreground">
      {t("note", { label, availability })} <AutoRouterContactLink features={[feature]} />
    </p>
  ) : null;
};

export const AutoRouterLimits = () => {
  const t = useMessages(availabilityMessages);
  const state = useContext(AutoRouterAvailabilityContext);
  const limits = [
    ["heuristic_v2", t("heuristicRouters")],
    ["capability", t("capabilityRouters")],
    ["llm_v2", t("fuseRouters")],
    ["tier_or_classifier_prompt", t("customTiers")],
    ["heuristic_tuning", t("ruleTuning")],
  ];
  return (
    <Popover>
      <PopoverTrigger className="shrink-0 whitespace-nowrap text-xs font-normal text-muted-foreground underline underline-offset-4 hover:text-foreground">
        {t("viewLimits")}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] gap-3">
        <PopoverTitle>{t("routingLimits")}</PopoverTitle>
        <p className="text-xs leading-5 text-muted-foreground">{t("limitHelp")}</p>
        <dl className="space-y-2 text-xs">
          {limits.map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <dt>{label}</dt>
              <dd className="shrink-0 tabular-nums text-muted-foreground">
                {availabilityLabel(state, key, t) ?? t("unlimited")}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs leading-5 text-muted-foreground">{t("customHelp")}</p>
        <p className="text-xs leading-5 text-muted-foreground">{t("tuningHelp")}</p>
        <AutoRouterContactLink message={t("needHigherLimit")} />
      </PopoverContent>
    </Popover>
  );
};
