import React, { useState } from "react";
import { updatePassThroughEndpoint, deletePassThroughEndpointsCall } from "./networking";
import { Eye, EyeOff } from "lucide-react";
import { useWatch } from "react-hook-form";
import { z } from "zod";
import RoutePreview from "./route_preview";
import { toast } from "@/lib/toast";
import PassThroughSecuritySection from "./common_components/PassThroughSecuritySection";
import PassThroughGuardrailsSection from "./common_components/PassThroughGuardrailsSection";
import { FormField } from "@/components/shared/form/FormField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useZodForm } from "@/lib/forms/useZodForm";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    hide: "Hide headers",
    show: "Show headers",
    requiredTarget: "Please input a target URL",
    invalidHeaders: "Invalid JSON format for headers",
    updateError: "Failed to update pass through endpoint",
    deleteSuccess: "Pass through endpoint deleted successfully",
    deleteFailure: "Failed to delete pass through endpoint",
    loading: "Loading...",
    missing: "Pass through endpoint not found",
    back: "← Back",
    title: "Pass Through Endpoint: {path}",
    overview: "Overview",
    settings: "Settings",
    path: "Path",
    target: "Target",
    configuration: "Configuration",
    subpath: "Include Subpath",
    exactPath: "Exact Path",
    authRequired: "Auth Required",
    noAuth: "No Auth",
    methods: "HTTP Methods:",
    allMethods: "All HTTP methods supported",
    cost: "Cost per request: ${value}",
    headers: "Headers",
    headerCount: "{count} headers configured",
    guardrails: "Guardrails",
    guardrailCount: "{count} guardrails configured",
    requestFields: "Request fields: {fields}",
    responseFields: "Response fields: {fields}",
    fullPayload: "Uses entire payload",
    endpointSettings: "Pass Through Endpoint Settings",
    edit: "Edit Settings",
    delete: "Delete Endpoint",
    targetUrl: "Target URL",
    headersJson: "Headers (JSON)",
    httpMethods: "HTTP Methods (Optional)",
    defaultMethods: "All HTTP methods supported (default)",
    onlyMethods: "Only {methods} requests will be routed to this endpoint",
    selectMethods: "Select methods (leave empty for all)",
    costPerRequest: "Cost per Request",
    timeoutSeconds: "Request Timeout (seconds)",
    timeoutHint:
      "Max time to wait for upstream response. Leave empty to use the global pass_through_request_timeout (default 600s).",
    cancel: "Cancel",
    save: "Save Changes",
    yes: "Yes",
    no: "No",
    timeout: "Request Timeout",
    authSetting: "Authentication Required",
    emptyHeaders: "No headers configured",
    duration: "{seconds}s",
  },
  "zh-CN": {
    hide: "隐藏请求头",
    show: "显示请求头",
    requiredTarget: "请输入目标 URL",
    invalidHeaders: "请求头的 JSON 格式无效",
    updateError: "无法更新透传端点",
    deleteSuccess: "透传端点已删除",
    deleteFailure: "无法删除透传端点",
    loading: "正在加载…",
    missing: "找不到透传端点",
    back: "← 返回",
    title: "透传端点：{path}",
    overview: "概览",
    settings: "设置",
    path: "路径",
    target: "目标",
    configuration: "配置",
    subpath: "包含子路径",
    exactPath: "精确路径匹配",
    authRequired: "需要认证",
    noAuth: "无需认证",
    methods: "HTTP 方法：",
    allMethods: "支持所有 HTTP 方法",
    cost: "每次请求费用：${value}",
    headers: "请求头",
    headerCount: "已配置 {count} 个请求头",
    guardrails: "护栏",
    guardrailCount: "已配置 {count} 项护栏",
    requestFields: "请求字段：{fields}",
    responseFields: "响应字段：{fields}",
    fullPayload: "使用完整请求或响应内容",
    endpointSettings: "透传端点设置",
    edit: "编辑设置",
    delete: "删除端点",
    targetUrl: "目标 URL",
    headersJson: "请求头（JSON）",
    httpMethods: "HTTP 方法（可选）",
    defaultMethods: "默认支持所有 HTTP 方法",
    onlyMethods: "仅转发 {methods} 请求至此端点",
    selectMethods: "选择请求方法（留空表示全部）",
    costPerRequest: "每次请求费用",
    timeoutSeconds: "请求超时（秒）",
    timeoutHint: "等待上游响应的最长时间。留空时使用全局 pass_through_request_timeout，默认 600 秒。",
    cancel: "取消",
    save: "保存修改",
    yes: "是",
    no: "否",
    timeout: "请求超时",
    authSetting: "需要认证",
    emptyHeaders: "未配置请求头",
    duration: "{seconds} 秒",
  },
};

const HTTP_METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH"] as const;
const HTTP_METHOD_OPTIONS = HTTP_METHODS.map((method) => ({ label: method, value: method }));

const endpointSettingsSchema = (targetRequired: string) =>
  z.object({
    target: z.string().min(1, targetRequired),
    headers: z.string(),
    methods: z.array(z.string()),
    include_subpath: z.boolean(),
    cost_per_request: z.number().optional(),
    timeout: z.number().optional(),
    auth: z.boolean(),
  });

type EndpointSettingsValues = z.output<ReturnType<typeof endpointSettingsSchema>>;

const roundToPrecision = (raw: string, precision: number): number | undefined => {
  if (raw.trim() === "") return undefined;
  const parsed = Number(raw);
  if (Number.isNaN(parsed)) return undefined;
  const factor = 10 ** precision;
  return Math.round(parsed * factor) / factor;
};

interface PrecisionNumberInputProps extends Omit<React.ComponentPropsWithoutRef<"input">, "value" | "onChange"> {
  value: number | undefined;
  precision: number;
  onValueChange: (value: number | undefined) => void;
  prefix?: string;
}

const PrecisionNumberInput = ({
  value,
  precision,
  onValueChange,
  onBlur,
  prefix,
  ...rest
}: PrecisionNumberInputProps) => {
  const [draft, setDraft] = useState(value === undefined ? "" : String(value));

  const inputProps = {
    ...rest,
    type: "number" as const,
    value: draft,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setDraft(event.target.value);
      onValueChange(roundToPrecision(event.target.value, precision));
    },
    onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
      const rounded = roundToPrecision(draft, precision);
      setDraft(rounded === undefined ? "" : String(rounded));
      onBlur?.(event);
    },
  };

  if (prefix === undefined) return <Input {...inputProps} />;

  return (
    <InputGroup>
      <InputGroupAddon>
        <InputGroupText>{prefix}</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput {...inputProps} />
    </InputGroup>
  );
};

export interface PassThroughInfoProps {
  endpointData: PassThroughEndpoint;
  onClose: () => void;
  accessToken: string | null;
  isAdmin: boolean;
  premiumUser?: boolean;
  onEndpointUpdated?: () => void;
}

interface PassThroughEndpoint {
  id?: string;
  path: string;
  target: string;
  headers: Record<string, any>;
  include_subpath?: boolean;
  cost_per_request?: number;
  timeout?: number;
  auth?: boolean;
  methods?: string[];
  guardrails?: Record<string, { request_fields?: string[]; response_fields?: string[] } | null>;
}

// Password field component for headers
const PasswordField: React.FC<{ value: Record<string, any> }> = ({ value }) => {
  const t = useMessages(copy);
  const [showPassword, setShowPassword] = useState(false);
  const headerString = JSON.stringify(value, null, 2);

  return (
    <div className="flex items-center space-x-2">
      <pre className="font-mono text-xs bg-muted p-2 rounded-sm max-w-md overflow-auto">
        {showPassword ? headerString : "••••••••"}
      </pre>
      <button
        onClick={() => setShowPassword(!showPassword)}
        className="p-1 hover:bg-accent rounded-sm"
        type="button"
        aria-label={showPassword ? t("hide") : t("show")}
      >
        {showPassword ? (
          <EyeOff className="w-4 h-4 text-muted-foreground" />
        ) : (
          <Eye className="w-4 h-4 text-muted-foreground" />
        )}
      </button>
    </div>
  );
};

const PassThroughInfoView: React.FC<PassThroughInfoProps> = ({
  endpointData: initialEndpointData,
  onClose,
  accessToken,
  isAdmin,
  premiumUser = false,
  onEndpointUpdated,
}) => {
  const t = useMessages(copy);
  const [endpointData, setEndpointData] = useState<PassThroughEndpoint | null>(initialEndpointData);
  const [loading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [guardrails, setGuardrails] = useState<
    Record<string, { request_fields?: string[]; response_fields?: string[] } | null>
  >(initialEndpointData?.guardrails || {});

  const form = useZodForm(endpointSettingsSchema(t("requiredTarget")), {
    defaultValues: {
      target: initialEndpointData.target,
      headers: initialEndpointData.headers ? JSON.stringify(initialEndpointData.headers, null, 2) : "",
      methods: initialEndpointData.methods || [],
      include_subpath: initialEndpointData.include_subpath || false,
      cost_per_request: initialEndpointData.cost_per_request,
      timeout: initialEndpointData.timeout,
      auth: initialEndpointData.auth || false,
    },
  });

  const selectedMethods = useWatch({ control: form.control, name: "methods" });

  const parseHeaders = (raw: string): Record<string, unknown> | null => {
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  const handleEndpointUpdate = async (values: EndpointSettingsValues) => {
    try {
      if (!accessToken || !endpointData?.id) return;

      const headers = parseHeaders(values.headers);
      if (headers === null) {
        toast.fromError(t("invalidHeaders"));
        return;
      }

      const updateData = {
        path: endpointData.path,
        target: values.target,
        headers: headers,
        include_subpath: values.include_subpath,
        cost_per_request: values.cost_per_request,
        timeout: values.timeout,
        auth: premiumUser ? values.auth : undefined,
        methods: values.methods.length > 0 ? values.methods : undefined,
        guardrails: guardrails && Object.keys(guardrails).length > 0 ? guardrails : undefined,
      };

      await updatePassThroughEndpoint(accessToken, endpointData.id, updateData);

      setEndpointData({
        ...endpointData,
        ...updateData,
      });

      setIsEditing(false);
      if (onEndpointUpdated) {
        onEndpointUpdated();
      }
    } catch (error) {
      console.error("Error updating endpoint:", error);
      toast.fromError(t("updateError"));
    }
  };

  const handleDeleteEndpoint = async () => {
    try {
      if (!accessToken || !endpointData?.id) return;

      await deletePassThroughEndpointsCall(accessToken, endpointData.id);
      toast.success(t("deleteSuccess"));
      onClose();
      if (onEndpointUpdated) {
        onEndpointUpdated();
      }
    } catch (error) {
      console.error("Error deleting endpoint:", error);
      toast.fromError(t("deleteFailure"));
    }
  };

  if (loading) {
    return <div className="p-4">{t("loading")}</div>;
  }

  if (!endpointData) {
    return <div className="p-4">{t("missing")}</div>;
  }

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-6">
        <div>
          <Button onClick={onClose} className="mb-4">
            {t("back")}
          </Button>
          <h2 className="text-xl font-semibold">{t("title", { path: endpointData.path })}</h2>
          <p className="text-sm text-muted-foreground font-mono">{endpointData.id}</p>
        </div>
      </div>

      <Tabs defaultValue="overview">
        <TabsList variant="line" className="mb-4 h-auto w-full justify-start rounded-none border-b p-0">
          <TabsTrigger value="overview" className="flex-none rounded-none px-4 py-2">
            {t("overview")}
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="settings" className="flex-none rounded-none px-4 py-2">
              {t("settings")}
            </TabsTrigger>
          )}
        </TabsList>

        <div>
          {/* Overview Panel */}
          <TabsContent value="overview" keepMounted>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              <Card className="block p-6">
                <p className="text-sm">{t("path")}</p>
                <div className="mt-2">
                  <h3 className="text-lg font-medium font-mono">{endpointData.path}</h3>
                </div>
              </Card>

              <Card className="block p-6">
                <p className="text-sm">{t("target")}</p>
                <div className="mt-2">
                  <h3 className="text-lg font-medium">{endpointData.target}</h3>
                </div>
              </Card>

              <Card className="block p-6">
                <p className="text-sm">{t("configuration")}</p>
                <div className="mt-2 space-y-2">
                  <div>
                    <Badge variant={endpointData.include_subpath ? "secondary" : "outline"}>
                      {endpointData.include_subpath ? t("subpath") : t("exactPath")}
                    </Badge>
                  </div>
                  <div>
                    <Badge variant={endpointData.auth ? "secondary" : "outline"}>
                      {endpointData.auth ? t("authRequired") : t("noAuth")}
                    </Badge>
                  </div>
                  {endpointData.methods && endpointData.methods.length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground">{t("methods")}</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {endpointData.methods.map((method) => (
                          <Badge key={method} variant="secondary">
                            {method}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {(!endpointData.methods || endpointData.methods.length === 0) && (
                    <div>
                      <p className="text-xs text-muted-foreground">{t("allMethods")}</p>
                    </div>
                  )}
                  {endpointData.cost_per_request !== undefined && (
                    <div>
                      <p className="text-sm">{t("cost", { value: endpointData.cost_per_request })}</p>
                    </div>
                  )}
                </div>
              </Card>
            </div>

            {/* Route Preview Section */}
            <div className="mt-6">
              <RoutePreview
                pathValue={endpointData.path}
                targetValue={endpointData.target}
                includeSubpath={endpointData.include_subpath || false}
              />
            </div>

            {endpointData.headers && Object.keys(endpointData.headers).length > 0 && (
              <Card className="block mt-6 p-6">
                <div className="flex justify-between items-center">
                  <p className="text-sm font-medium">{t("headers")}</p>
                  <Badge variant="secondary">
                    {t("headerCount", { count: Object.keys(endpointData.headers).length })}
                  </Badge>
                </div>
                <div className="mt-4">
                  <PasswordField value={endpointData.headers} />
                </div>
              </Card>
            )}

            {endpointData.guardrails && Object.keys(endpointData.guardrails).length > 0 && (
              <Card className="block mt-6 p-6">
                <div className="flex justify-between items-center">
                  <p className="text-sm font-medium">{t("guardrails")}</p>
                  <Badge variant="secondary">
                    {t("guardrailCount", { count: Object.keys(endpointData.guardrails).length })}
                  </Badge>
                </div>
                <div className="mt-4 space-y-2">
                  {Object.entries(endpointData.guardrails).map(([name, settings]) => (
                    <div key={name} className="p-3 bg-muted rounded-sm">
                      <div className="font-medium text-sm">{name}</div>
                      {settings && (settings.request_fields || settings.response_fields) && (
                        <div className="mt-2 text-xs text-muted-foreground space-y-1">
                          {settings.request_fields && (
                            <div>{t("requestFields", { fields: settings.request_fields.join(", ") })}</div>
                          )}
                          {settings.response_fields && (
                            <div>{t("responseFields", { fields: settings.response_fields.join(", ") })}</div>
                          )}
                        </div>
                      )}
                      {!settings && <div className="text-xs text-muted-foreground mt-1">{t("fullPayload")}</div>}
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </TabsContent>

          {/* Settings Panel (only for admins) */}
          {isAdmin && (
            <TabsContent value="settings" keepMounted>
              <Card className="block p-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-medium">{t("endpointSettings")}</h3>
                  <div className="space-x-2">
                    {!isEditing && (
                      <>
                        <Button onClick={() => setIsEditing(true)}>{t("edit")}</Button>
                        <Button onClick={handleDeleteEndpoint} variant="destructive">
                          {t("delete")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <form onSubmit={form.handleSubmit(handleEndpointUpdate)}>
                    <FormField control={form.control} name="target" label={t("targetUrl")}>
                      {({ value, ...field }) => (
                        <Input {...field} placeholder="https://api.example.com" value={value ?? ""} />
                      )}
                    </FormField>

                    <FormField control={form.control} name="headers" label={t("headersJson")}>
                      {({ value, ...field }) => (
                        <Textarea
                          {...field}
                          rows={5}
                          value={value ?? ""}
                          placeholder='{"Authorization": "Bearer your-token", "Content-Type": "application/json"}'
                        />
                      )}
                    </FormField>

                    <FormField
                      control={form.control}
                      name="methods"
                      label={t("httpMethods")}
                      description={
                        selectedMethods.length === 0
                          ? t("defaultMethods")
                          : t("onlyMethods", { methods: selectedMethods.join(", ") })
                      }
                    >
                      {({ value, onChange, ref: _ref, ...field }) => (
                        <Select multiple items={HTTP_METHOD_OPTIONS} value={value} onValueChange={onChange}>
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

                    <FormField control={form.control} name="include_subpath" label={t("subpath")}>
                      {({ value, onChange, ref: _ref, ...field }) => (
                        <Switch {...field} checked={value} onCheckedChange={onChange} />
                      )}
                    </FormField>

                    <FormField control={form.control} name="cost_per_request" label={t("costPerRequest")}>
                      {({ value, onChange, ref: _ref, ...field }) => (
                        <PrecisionNumberInput
                          {...field}
                          min={0}
                          step={0.01}
                          precision={2}
                          placeholder="0.00"
                          prefix="$"
                          value={value}
                          onValueChange={onChange}
                        />
                      )}
                    </FormField>

                    <FormField
                      control={form.control}
                      name="timeout"
                      label={t("timeoutSeconds")}
                      description={t("timeoutHint")}
                    >
                      {({ value, onChange, ref: _ref, ...field }) => (
                        <PrecisionNumberInput
                          {...field}
                          min={1}
                          step={1}
                          precision={0}
                          placeholder="600"
                          value={value}
                          onValueChange={onChange}
                        />
                      )}
                    </FormField>

                    <FormField control={form.control} name="auth">
                      {({ value, onChange }) => (
                        <PassThroughSecuritySection
                          premiumUser={premiumUser}
                          authEnabled={value}
                          onAuthChange={onChange}
                        />
                      )}
                    </FormField>

                    <div className="mt-4">
                      <PassThroughGuardrailsSection
                        accessToken={accessToken || ""}
                        value={guardrails}
                        onChange={setGuardrails}
                      />
                    </div>

                    <div className="mt-6 flex justify-end gap-2">
                      <Button type="button" variant="outline" onClick={() => setIsEditing(false)}>
                        {t("cancel")}
                      </Button>
                      <Button type="submit">{t("save")}</Button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm font-medium">{t("path")}</p>
                      <div className="font-mono">{endpointData.path}</div>
                    </div>
                    <div>
                      <p className="text-sm font-medium">{t("targetUrl")}</p>
                      <div>{endpointData.target}</div>
                    </div>
                    <div>
                      <p className="text-sm font-medium">{t("subpath")}</p>
                      <Badge variant={endpointData.include_subpath ? "secondary" : "outline"}>
                        {endpointData.include_subpath ? t("yes") : t("no")}
                      </Badge>
                    </div>
                    {endpointData.cost_per_request !== undefined && (
                      <div>
                        <p className="text-sm font-medium">{t("costPerRequest")}</p>
                        <div>${endpointData.cost_per_request}</div>
                      </div>
                    )}
                    {endpointData.timeout !== undefined && endpointData.timeout !== null && (
                      <div>
                        <p className="text-sm font-medium">{t("timeout")}</p>
                        <div>{t("duration", { seconds: endpointData.timeout })}</div>
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-medium">{t("authSetting")}</p>
                      <Badge variant={endpointData.auth ? "secondary" : "outline"}>
                        {endpointData.auth ? t("yes") : t("no")}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-sm font-medium">{t("headers")}</p>
                      {endpointData.headers && Object.keys(endpointData.headers).length > 0 ? (
                        <div className="mt-2">
                          <PasswordField value={endpointData.headers} />
                        </div>
                      ) : (
                        <div className="text-muted-foreground">{t("emptyHeaders")}</div>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            </TabsContent>
          )}
        </div>
      </Tabs>
    </div>
  );
};

export default PassThroughInfoView;
