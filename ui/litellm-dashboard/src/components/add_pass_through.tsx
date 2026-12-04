"use client";

import React, { useMemo, useState } from "react";
import { CircleHelp, Info, Plug } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/Alert";
import { useWatch } from "react-hook-form";
import { z } from "zod";

import { createPassThroughEndpoint } from "./networking";
import NumericalInput from "./shared/numerical_input";
import KeyValueInput, { type KeyValuePair } from "./key_value_input";
import QueryParamInput from "./query_param_input";
import { passThroughItem } from "./PassThroughSettings/PassThroughSettings";
import RoutePreview from "./route_preview";
import { toast } from "@/lib/toast";
import PassThroughSecuritySection from "./common_components/PassThroughSecuritySection";
import PassThroughGuardrailsSection from "./common_components/PassThroughGuardrailsSection";
import { FormField } from "@/components/shared/form/FormField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { UiLoadingSpinner } from "@/components/ui/ui-loading-spinner";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useZodForm } from "@/lib/forms/useZodForm";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    pathRequired: "Path is required",
    targetRequired: "Target URL is required",
    validUrl: "Please enter a valid URL",
    headersRequired: "Please configure the headers",
    success: "Pass-through endpoint created successfully",
    error: "Error creating pass-through endpoint: {error}",
    addButton: "+ Add Pass-Through Endpoint",
    add: "Add Pass-Through Endpoint",
    what: "What is a Pass-Through Endpoint?",
    intro:
      "Route requests from your LiteLLM proxy to any external API. Perfect for custom models, image generation APIs, or any service you want to proxy through LiteLLM.",
    route: "Route Configuration",
    routeHint: "Configure how requests to your domain will be forwarded to the target API",
    path: "Path Prefix",
    pathExamples: "Example: /bria, /adobe-photoshop, /elasticsearch",
    target: "Target URL",
    targetExample: "Example:https://engine.prod.bria-api.com",
    methods: "HTTP Methods (Optional)",
    methodsHint:
      "Select specific HTTP methods. Leave empty to support all methods (GET, POST, PUT, DELETE, PATCH). Useful when the same path needs different targets for different methods.",
    allMethods: "All HTTP methods supported (default)",
    onlyMethods: "Only {methods} requests will be routed to this endpoint",
    selectMethods: "Select methods (leave empty for all)",
    subpaths: "Include Subpaths",
    subpathsHint: "Forward all subpaths to the target API (recommended for REST APIs)",
    headers: "Headers",
    headersHint: "Add headers that will be sent with every request to the target API",
    authHeaders: "Authentication Headers",
    authHeadersHint: "Authentication and other headers to forward with requests",
    tokens: "Add authentication tokens and other required headers",
    headersExamples: "Common examples: auth_token, Authorization, x-api-key",
    query: "Default Query Parameters",
    queryHint: "Add query parameters that will be automatically sent with every request to the target API",
    queryOptional: "Default Query Parameters (Optional)",
    queryOptionalHint:
      "Query parameters that will be added to all requests. Clients can override these by providing their own values.",
    querySent: "Parameters are sent with all GET, POST, PUT, PATCH requests",
    queryExamples: "Client parameters override defaults. Examples: version=v1, format=json, key=default",
    perf: "Performance",
    perfHint: "Configure upstream request timeout for this endpoint",
    timeout: "Request Timeout (seconds)",
    timeoutHint:
      "Max time to wait for the upstream API to respond. Leave empty to use general_settings.pass_through_request_timeout (default 600s).",
    timeoutAdvice: "Use a higher value for slow upstream APIs (e.g. 1200 for long-running LLM calls)",
    billing: "Billing",
    billingHint: "Optional cost tracking for this endpoint",
    cost: "Cost Per Request (USD)",
    costHint: "Optional: Track costs for requests to this endpoint",
    costDescription: "The cost charged for each request through this endpoint",
    cancel: "Cancel",
    creating: "Creating...",
  },
  "zh-CN": {
    pathRequired: "请输入路径",
    targetRequired: "请输入目标 URL",
    validUrl: "请输入有效的 URL",
    headersRequired: "请配置请求头",
    success: "透传端点已创建",
    error: "无法创建透传端点：{error}",
    addButton: "+ 添加透传端点",
    add: "添加透传端点",
    what: "什么是透传端点？",
    intro: "将 LiteLLM 网关收到的请求转发到外部 API。可用于自定义模型、图像生成 API 或其他服务。",
    route: "路由配置",
    routeHint: "设置如何将请求转发到目标 API",
    path: "路径前缀",
    pathExamples: "例如：/bria、/adobe-photoshop、/elasticsearch",
    target: "目标 URL",
    targetExample: "例如：https://engine.prod.bria-api.com",
    methods: "HTTP 方法（可选）",
    methodsHint:
      "选择支持的 HTTP 方法。留空时支持 GET、POST、PUT、DELETE、PATCH。适用于同一路径的不同请求方法需要转发到不同目标的场景。",
    allMethods: "默认支持所有 HTTP 方法",
    onlyMethods: "仅将 {methods} 请求路由到此端点",
    selectMethods: "选择请求方法（留空表示全部）",
    subpaths: "包含子路径",
    subpathsHint: "将所有子路径转发至目标 API，适用于 REST API",
    headers: "请求头",
    headersHint: "设置转发到目标 API 的每个请求所携带的请求头",
    authHeaders: "认证请求头",
    authHeadersHint: "随请求一起转发的认证请求头和其他请求头",
    tokens: "添加认证令牌和其他必填请求头",
    headersExamples: "常见示例：auth_token、Authorization、x-api-key",
    query: "默认查询参数",
    queryHint: "设置自动附加到目标 API 请求的查询参数",
    queryOptional: "默认查询参数（可选）",
    queryOptionalHint: "为所有请求添加的查询参数。客户端可传入自己的值来覆盖默认参数。",
    querySent: "所有 GET、POST、PUT、PATCH 请求都将附带这些参数",
    queryExamples: "客户端参数优先于默认值。例如：version=v1、format=json、key=default",
    perf: "性能",
    perfHint: "设置此端点的上游请求超时",
    timeout: "请求超时（秒）",
    timeoutHint: "等待上游 API 响应的最长时间。留空时使用 general_settings.pass_through_request_timeout，默认 600 秒。",
    timeoutAdvice: "上游 API 较慢时可增大超时时间，例如将耗时的模型调用设为 1200 秒",
    billing: "计费",
    billingHint: "可选，跟踪此端点的调用成本",
    cost: "每次请求费用（USD）",
    costHint: "可选，跟踪对此端点发起请求的费用",
    costDescription: "每次通过此端点发起请求时收取的费用",
    cancel: "取消",
    creating: "正在创建…",
  },
};

const HTTP_METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH"] as const;
const HTTP_METHOD_OPTIONS = HTTP_METHODS.map((method) => ({ label: method, value: method }));

type GuardrailSettings = Record<string, { request_fields?: string[]; response_fields?: string[] } | null>;

const keyValuePairsSchema = z.array(z.tuple([z.string(), z.string()]));

const passThroughFormSchema = (messages: {
  pathRequired: string;
  targetRequired: string;
  validUrl: string;
  headersRequired: string;
}) =>
  z.object({
    path: z.string().min(1, messages.pathRequired).regex(/^\//, messages.pathRequired),
    target: z
      .string()
      .min(1, messages.targetRequired)
      .pipe(z.url({ error: messages.validUrl })),
    methods: z.array(z.string()).optional(),
    include_subpath: z.boolean(),
    headers: keyValuePairsSchema.refine((pairs) => pairs.some(([name]) => name !== ""), {
      error: messages.headersRequired,
    }),
    default_query_params: keyValuePairsSchema.optional(),
    auth: z.boolean().optional(),
    timeout: z.string().optional(),
    cost_per_request: z.string().optional(),
  });

type PassThroughFormValues = z.output<ReturnType<typeof passThroughFormSchema>>;

const emptyFormValues = {
  path: "",
  target: "",
  methods: undefined,
  include_subpath: true,
  headers: [],
  default_query_params: undefined,
  auth: undefined,
  timeout: undefined,
  cost_per_request: undefined,
} as unknown as PassThroughFormValues;

const labelWithHint = (label: React.ReactNode, hint: string): React.ReactNode => (
  <>
    {label}
    <Tooltip>
      <TooltipTrigger render={<CircleHelp className="size-3.5 shrink-0 cursor-help text-muted-foreground" />} />
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  </>
);

const optionalText = (raw: string): string | undefined => (raw === "" ? undefined : raw);

const toRecord = (pairs: readonly KeyValuePair[]): Record<string, string> =>
  Object.fromEntries(pairs.filter(([name]) => name !== ""));

const optionalRecord = (pairs: readonly KeyValuePair[] | undefined): Record<string, string> | undefined => {
  const record = toRecord(pairs ?? []);
  return Object.keys(record).length > 0 ? record : undefined;
};

interface AddFallbacksProps {
  accessToken: string;
  passThroughItems: passThroughItem[];
  setPassThroughItems: React.Dispatch<React.SetStateAction<passThroughItem[]>>;
  premiumUser?: boolean;
}

const AddPassThroughEndpoint: React.FC<AddFallbacksProps> = ({
  accessToken,
  setPassThroughItems,
  passThroughItems,
  premiumUser = false,
}) => {
  const t = useMessages(copy);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [guardrails, setGuardrails] = useState<GuardrailSettings>({});
  const schema = useMemo(
    () =>
      passThroughFormSchema({
        pathRequired: t("pathRequired"),
        targetRequired: t("targetRequired"),
        validUrl: t("validUrl"),
        headersRequired: t("headersRequired"),
      }),
    [t],
  );
  const form = useZodForm(schema, { defaultValues: emptyFormValues });

  const pathValue = useWatch({ control: form.control, name: "path" });
  const targetValue = useWatch({ control: form.control, name: "target" });
  const includeSubpath = useWatch({ control: form.control, name: "include_subpath" });
  const selectedMethods = useWatch({ control: form.control, name: "methods" }) ?? [];

  const handleCancel = () => {
    form.reset(emptyFormValues);
    setGuardrails({});
    setIsModalVisible(false);
  };

  const addPassThrough = async (values: PassThroughFormValues) => {
    setIsLoading(true);
    try {
      const formValues = {
        path: values.path,
        target: values.target,
        methods: values.methods,
        include_subpath: values.include_subpath,
        headers: toRecord(values.headers),
        default_query_params: optionalRecord(values.default_query_params),
        ...(premiumUser ? { auth: values.auth } : {}),
        timeout: values.timeout,
        cost_per_request: values.cost_per_request,
        ...(Object.keys(guardrails).length > 0 ? { guardrails } : {}),
      };

      const response = await createPassThroughEndpoint(accessToken, formValues);
      const createdEndpoint = response.endpoints[0];

      setPassThroughItems([...passThroughItems, createdEndpoint]);

      toast.success(t("success"));
      form.reset(emptyFormValues);
      setGuardrails({});
      setIsModalVisible(false);
    } catch (error) {
      toast.fromError(t("error", { error: String(error) }));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <TooltipProvider>
      <div>
        <Button className="mx-auto mb-4 mt-4" onClick={() => setIsModalVisible(true)}>
          {t("addButton")}
        </Button>
        <Dialog open={isModalVisible} onOpenChange={(open) => !open && handleCancel()}>
          <DialogContent className="top-8 max-h-[calc(100dvh-4rem)] translate-y-0 overflow-y-auto sm:max-w-[1000px]">
            <DialogHeader>
              <div className="flex items-center space-x-3 border-b border-border pb-4">
                <Plug className="size-5 text-info" />
                <DialogTitle className="text-xl font-semibold text-foreground">{t("add")}</DialogTitle>
              </div>
            </DialogHeader>
            <div className="mt-6">
              <Alert variant="info" className="mb-6">
                <Info />
                <AlertTitle>{t("what")}</AlertTitle>
                <AlertDescription>{t("intro")}</AlertDescription>
              </Alert>

              <form onSubmit={form.handleSubmit(addPassThrough)} className="space-y-6">
                <Card className="block p-5">
                  <h3 className="mb-2 text-lg font-semibold text-foreground">{t("route")}</h3>
                  <p className="mb-5 text-sm text-muted-foreground">{t("routeHint")}</p>

                  <div className="space-y-5">
                    <FormField control={form.control} name="path" label={t("path")} description={t("pathExamples")}>
                      {({ value, onChange, ...field }) => (
                        <Input
                          {...field}
                          placeholder="bria"
                          value={value ?? ""}
                          onChange={(event) => {
                            const raw = event.target.value;
                            onChange(raw && !raw.startsWith("/") ? "/" + raw : raw);
                          }}
                        />
                      )}
                    </FormField>

                    <FormField
                      control={form.control}
                      name="target"
                      label={t("target")}
                      description={t("targetExample")}
                    >
                      {({ value, ...field }) => (
                        <Input {...field} placeholder="https://engine.prod.bria-api.com" value={value ?? ""} />
                      )}
                    </FormField>

                    <FormField
                      control={form.control}
                      name="methods"
                      label={labelWithHint(t("methods"), t("methodsHint"))}
                      description={
                        selectedMethods.length === 0
                          ? t("allMethods")
                          : t("onlyMethods", { methods: selectedMethods.join(", ") })
                      }
                    >
                      {({ value, onChange, ref: _ref, ...field }) => (
                        <Select multiple items={HTTP_METHOD_OPTIONS} value={value ?? []} onValueChange={onChange}>
                          <SelectTrigger {...field} className="w-full">
                            <SelectValue placeholder={t("selectMethods")}>
                              {(selected: string[]) =>
                                selected.length === 0 ? t("selectMethods") : selected.join(", ")
                              }
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {HTTP_METHODS.map((method) => (
                              <SelectItem key={method} value={method} title={method}>
                                {method}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </FormField>

                    <div className="flex items-center justify-between py-3">
                      <div>
                        <div className="text-sm font-medium text-foreground">{t("subpaths")}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">{t("subpathsHint")}</div>
                      </div>
                      <FormField control={form.control} name="include_subpath">
                        {({ value, onChange, ref: _ref, ...field }) => (
                          <Switch {...field} checked={value} onCheckedChange={onChange} />
                        )}
                      </FormField>
                    </div>
                  </div>
                </Card>

                <RoutePreview pathValue={pathValue} targetValue={targetValue} includeSubpath={includeSubpath} />

                <Card className="block p-6">
                  <h3 className="mb-2 text-lg font-semibold text-foreground">{t("headers")}</h3>
                  <p className="mb-6 text-sm text-muted-foreground">{t("headersHint")}</p>

                  <FormField
                    control={form.control}
                    name="headers"
                    label={labelWithHint(t("authHeaders"), t("authHeadersHint"))}
                    description={
                      <>
                        <span className="mb-1 block font-medium">{t("tokens")}</span>
                        <span className="block">{t("headersExamples")}</span>
                      </>
                    }
                  >
                    {({ value, onChange }) => <KeyValueInput value={value} onChange={onChange} />}
                  </FormField>
                </Card>

                <Card className="block p-6">
                  <h3 className="mb-2 text-lg font-semibold text-foreground">{t("query")}</h3>
                  <p className="mb-6 text-sm text-muted-foreground">{t("queryHint")}</p>

                  <FormField
                    control={form.control}
                    name="default_query_params"
                    label={labelWithHint(t("queryOptional"), t("queryOptionalHint"))}
                    description={
                      <>
                        <span className="mb-1 block font-medium">{t("querySent")}</span>
                        <span className="block">{t("queryExamples")}</span>
                      </>
                    }
                  >
                    {({ value, onChange }) => <QueryParamInput value={value} onChange={onChange} />}
                  </FormField>
                </Card>

                <FormField control={form.control} name="auth">
                  {({ value, onChange }) => (
                    <PassThroughSecuritySection
                      premiumUser={premiumUser}
                      authEnabled={value ?? false}
                      onAuthChange={onChange}
                    />
                  )}
                </FormField>

                <PassThroughGuardrailsSection accessToken={accessToken} value={guardrails} onChange={setGuardrails} />

                <Card className="block p-6">
                  <h3 className="mb-2 text-lg font-semibold text-foreground">{t("perf")}</h3>
                  <p className="mb-6 text-sm text-muted-foreground">{t("perfHint")}</p>

                  <FormField
                    control={form.control}
                    name="timeout"
                    label={labelWithHint(t("timeout"), t("timeoutHint"))}
                    description={t("timeoutAdvice")}
                  >
                    {({ value, onChange, ref: _ref, ...field }) => (
                      <NumericalInput
                        {...field}
                        min={1}
                        step={1}
                        placeholder="600"
                        value={value ?? ""}
                        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                          onChange(optionalText(event.target.value))
                        }
                      />
                    )}
                  </FormField>
                </Card>

                <Card className="block p-6">
                  <h3 className="mb-2 text-lg font-semibold text-foreground">{t("billing")}</h3>
                  <p className="mb-6 text-sm text-muted-foreground">{t("billingHint")}</p>

                  <FormField
                    control={form.control}
                    name="cost_per_request"
                    label={labelWithHint(t("cost"), t("costHint"))}
                    description={t("costDescription")}
                  >
                    {({ value, onChange, ref: _ref, ...field }) => (
                      <NumericalInput
                        {...field}
                        min={0}
                        step={0.001}
                        placeholder="2.0000"
                        value={value ?? ""}
                        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                          onChange(optionalText(event.target.value))
                        }
                      />
                    )}
                  </FormField>
                </Card>

                <div className="flex items-center justify-end space-x-3 border-t border-border pt-6">
                  <Button type="button" variant="outline" onClick={handleCancel}>
                    {t("cancel")}
                  </Button>
                  <Button type="submit" disabled={isLoading} aria-busy={isLoading}>
                    {isLoading && <UiLoadingSpinner className="size-4" />}
                    {isLoading ? t("creating") : t("add")}
                  </Button>
                </div>
              </form>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
};

export default AddPassThroughEndpoint;
