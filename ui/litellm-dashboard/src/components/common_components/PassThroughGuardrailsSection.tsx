import React from "react";
import { CircleHelp, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/Alert";

import GuardrailSelector from "../guardrails/GuardrailSelector";
import { TagsInput } from "@/app/(dashboard)/guardrails/_components/content_filter/TagsInput";
import { Field, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    title: "Guardrails",
    description:
      "Configure guardrails to enforce policies on requests and responses. Guardrails are opt-in for passthrough endpoints.",
    fieldTargeting: "Field-Level Targeting",
    learn: "(Learn More)",
    fieldHint:
      "Optionally specify which fields to check. If left empty, the entire request/response is sent to the guardrail.",
    common: "Common Examples:",
    single: "- Single field",
    documents: "- All text in documents array",
    messages: "- All message contents",
    select: "Select Guardrails",
    selectHint:
      "Choose which guardrails should run on this endpoint. Org/team/key level guardrails will also be included.",
    optional: "Field Targeting (Optional)",
    empty: "💡 Tip: Leave empty to check entire payload",
    request: "Request Fields (pre_call)",
    requestHint: "Specify which request fields to check",
    examples: "Examples:",
    requestPlaceholder: "Type field name or use + buttons above (e.g., query, documents[*].text)",
    response: "Response Fields (post_call)",
    responseHint: "Specify which response fields to check",
    responsePlaceholder: "Type field name or use + buttons above (e.g., results[*].text)",
  },
  "zh-CN": {
    title: "护栏",
    description: "为请求和响应配置护栏。透传端点需要手动启用护栏。",
    fieldTargeting: "按字段检测",
    learn: "（了解更多）",
    fieldHint: "可选，指定要检查的字段。留空时，护栏会检查完整请求或响应。",
    common: "常见示例：",
    single: "- 单个字段",
    documents: "- documents 数组中的所有文本",
    messages: "- 所有消息内容",
    select: "选择护栏",
    selectHint: "选择此端点要运行的护栏。组织、团队和密钥级别的护栏也会生效。",
    optional: "按字段检测（可选）",
    empty: "留空时检查全部内容",
    request: "请求字段（pre_call）",
    requestHint: "指定要检查的请求字段",
    examples: "示例：",
    requestPlaceholder: "输入字段名或使用上方的加号按钮，例如 query、documents[*].text",
    response: "响应字段（post_call）",
    responseHint: "指定要检查的响应字段",
    responsePlaceholder: "输入字段名或使用上方的加号按钮，例如 results[*].text",
  },
};

type GuardrailFields = { request_fields?: string[]; response_fields?: string[] };
type GuardrailSettings = Record<string, GuardrailFields | null>;

interface PassThroughGuardrailsSectionProps {
  accessToken: string;
  value?: GuardrailSettings;
  onChange?: (guardrails: GuardrailSettings) => void;
  disabled?: boolean;
}

const labelWithHint = (label: React.ReactNode, hint: React.ReactNode): React.ReactNode => (
  <>
    {label}
    <Tooltip>
      <TooltipTrigger render={<CircleHelp className="size-3.5 shrink-0 cursor-help text-muted-foreground" />} />
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  </>
);

const PassThroughGuardrailsSection: React.FC<PassThroughGuardrailsSectionProps> = ({
  accessToken,
  value = {},
  onChange,
  disabled = false,
}) => {
  const t = useMessages(copy);
  const selectedGuardrails = Object.keys(value);

  const emit = (next: GuardrailSettings) => {
    onChange?.(next);
  };

  const handleGuardrailChange = (guardrails: string[]) => {
    emit(Object.fromEntries(guardrails.map((name) => [name, value[name] ?? null])));
  };

  const handleFieldChange = (guardrailName: string, fieldType: keyof GuardrailFields, fields: string[]) => {
    const updated: GuardrailFields = {
      ...(value[guardrailName] ?? {}),
      [fieldType]: fields.length > 0 ? fields : undefined,
    };
    const isEmpty = !updated.request_fields && !updated.response_fields;
    emit({ ...value, [guardrailName]: isEmpty ? null : updated });
  };

  const appendField = (guardrailName: string, fieldType: keyof GuardrailFields, field: string) => {
    handleFieldChange(guardrailName, fieldType, [...(value[guardrailName]?.[fieldType] ?? []), field]);
  };

  return (
    <TooltipProvider>
      <Card className="block p-6">
        <h3 className="mb-2 text-lg font-semibold text-foreground">{t("title")}</h3>
        <p className="mb-6 text-sm text-muted-foreground">{t("description")}</p>

        <Alert variant="info" className="mb-4">
          <Info />
          <AlertTitle>
            {t("fieldTargeting")}{" "}
            <a
              href="https://docs.litellm.ai/docs/proxy/pass_through_guardrails#field-level-targeting"
              target="_blank"
              rel="noopener noreferrer"
              className="text-info underline hover:text-info/80"
            >
              {t("learn")}
            </a>
          </AlertTitle>
          <AlertDescription>
            <div className="space-y-2">
              <div>{t("fieldHint")}</div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="font-medium">{t("common")}</div>
                <div>
                  • <code className="rounded-sm bg-muted px-1">query</code> {t("single")}
                </div>
                <div>
                  • <code className="rounded-sm bg-muted px-1">documents[*].text</code> {t("documents")}
                </div>
                <div>
                  • <code className="rounded-sm bg-muted px-1">messages[*].content</code> {t("messages")}
                </div>
              </div>
            </div>
          </AlertDescription>
        </Alert>

        <Field>
          <FieldLabel htmlFor="pass-through-guardrails">{labelWithHint(t("select"), t("selectHint"))}</FieldLabel>
          <GuardrailSelector
            accessToken={accessToken}
            value={selectedGuardrails}
            onChange={handleGuardrailChange}
            disabled={disabled}
          />
        </Field>

        {selectedGuardrails.length > 0 && (
          <div className="mt-6 space-y-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-medium text-foreground">{t("optional")}</div>
              <div className="text-xs text-muted-foreground">{t("empty")}</div>
            </div>
            {selectedGuardrails.map((guardrailName) => (
              <Card key={guardrailName} className="block bg-muted/50 p-4">
                <div className="mb-3 text-sm font-medium text-foreground">{guardrailName}</div>
                <div className="space-y-3">
                  <Field>
                    <div className="flex items-center justify-between">
                      <FieldLabel htmlFor={`${guardrailName}-request-fields`} className="text-xs text-muted-foreground">
                        {labelWithHint(
                          t("request"),
                          <div>
                            <div className="mb-1 font-medium">{t("requestHint")}</div>
                            <div className="space-y-1 text-xs">
                              <div>{t("examples")}</div>
                              <div>• query</div>
                              <div>• documents[*].text</div>
                              <div>• messages[*].content</div>
                            </div>
                          </div>,
                        )}
                      </FieldLabel>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={disabled}
                          onClick={() => appendField(guardrailName, "request_fields", "query")}
                        >
                          + query
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={disabled}
                          onClick={() => appendField(guardrailName, "request_fields", "documents[*]")}
                        >
                          + documents[*]
                        </Button>
                      </div>
                    </div>
                    <TagsInput
                      id={`${guardrailName}-request-fields`}
                      placeholder={t("requestPlaceholder")}
                      value={value[guardrailName]?.request_fields ?? []}
                      onValueChange={(fields) => handleFieldChange(guardrailName, "request_fields", fields)}
                      tokenSeparators={[","]}
                      disabled={disabled}
                    />
                  </Field>
                  <Field>
                    <div className="flex items-center justify-between">
                      <FieldLabel
                        htmlFor={`${guardrailName}-response-fields`}
                        className="text-xs text-muted-foreground"
                      >
                        {labelWithHint(
                          t("response"),
                          <div>
                            <div className="mb-1 font-medium">{t("responseHint")}</div>
                            <div className="space-y-1 text-xs">
                              <div>{t("examples")}</div>
                              <div>• results[*].text</div>
                              <div>• choices[*].message.content</div>
                            </div>
                          </div>,
                        )}
                      </FieldLabel>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={disabled}
                          onClick={() => appendField(guardrailName, "response_fields", "results[*]")}
                        >
                          + results[*]
                        </Button>
                      </div>
                    </div>
                    <TagsInput
                      id={`${guardrailName}-response-fields`}
                      placeholder={t("responsePlaceholder")}
                      value={value[guardrailName]?.response_fields ?? []}
                      onValueChange={(fields) => handleFieldChange(guardrailName, "response_fields", fields)}
                      tokenSeparators={[","]}
                      disabled={disabled}
                    />
                  </Field>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Card>
    </TooltipProvider>
  );
};

export default PassThroughGuardrailsSection;
