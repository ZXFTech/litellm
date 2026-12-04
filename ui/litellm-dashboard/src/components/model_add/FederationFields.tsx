import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { labelWithHint } from "@/components/shared/form/LabelWithHint";
import { isMaskedSecret } from "@/utils/maskedSecretUtils";
import { MountedFormField, type MountedFieldControlProps } from "../common_components/MountedFormField";
import {
  FEDERATION_CORE_FIELDS,
  MAX_ISSUER_TTL_SECONDS,
  identitySourceById,
  identitySourceOptions,
  validateFederationValueStored,
  validateIdentityTokenReference,
  validateIssuerTtlSeconds,
  type IdentitySourceId,
} from "./anthropic_federation";
import type { FederatedSelection } from "./credential_federation";
import { requiredFederationValue, validateMaskedValueUntouched, type FederationField } from "./federation_field";
import { OPENAI_FEDERATION_FIELDS } from "./openai_federation";
import { useAppLocale, useMessages } from "@/i18n/locale";

const copy = {
  en: {
    stored: "Stored: {value}",
    proxyDefault: "Proxy default",
    source: "Identity Source",
    sourceHint: "Where the proxy gets the identity token it exchanges with Anthropic for an access token.",
    unrecognizedHint:
      "This form does not offer the stored identity source. Saving keeps it and its settings as stored. Pick another source to replace it.",
    envHint: "The proxy reads ANTHROPIC_IDENTITY_TOKEN_FILE or ANTHROPIC_IDENTITY_TOKEN from its own environment.",
    openAIHint:
      "The proxy exchanges the identity token for an OpenAI access token only when OPENAI_API_KEY is unset in its environment. Otherwise it sends that key instead.",
    required: "Required",
  },
  "zh-CN": {
    stored: "已保存：{value}",
    proxyDefault: "网关默认值",
    source: "身份令牌来源",
    sourceHint: "网关从此来源获取身份令牌，并向 Anthropic 换取访问令牌。",
    unrecognizedHint: "此表单未提供当前保存的身份来源。保存时会保留原设置，也可选择其他来源替换。",
    envHint: "网关从运行环境中读取 ANTHROPIC_IDENTITY_TOKEN_FILE 或 ANTHROPIC_IDENTITY_TOKEN。",
    openAIHint: "网关在环境中未配置 OPENAI_API_KEY 时，才会使用身份令牌换取 OpenAI 访问令牌。已配置时会发送该密钥。",
    required: "必填",
  },
};

type FieldValidator = (value: unknown, formValues: Record<string, unknown>) => string | true;

interface FederationFieldsProps {
  selection: FederatedSelection;
  onIdentitySourceChange: (identitySource: IdentitySourceId) => void;
  storedValues: Record<string, unknown>;
}

const IDENTITY_SOURCE_SELECT_ID = "anthropic_federation_identity_source";
const STORED_VALUE_MESSAGE_FIELD_KEY = FEDERATION_CORE_FIELDS[0].key;

const identitySourceZh = {
  token_file: "身份令牌文件",
  secret_reference: "身份令牌的机密引用",
  internal_issuer: "LiteLLM 签发的令牌（内部签发者）",
  keycloak: "Keycloak 客户端凭据",
  environment: "网关环境变量",
};

const fieldCopyZh: Readonly<Record<string, Pick<FederationField, "label" | "tooltip">>> = {
  anthropic_federation_rule_id: {
    label: "联合规则 ID",
    tooltip:
      "Claude 控制台的设置 > 工作负载身份中，以 fdrl_ 开头的联合规则 ID。已设置 ANTHROPIC_FEDERATION_RULE_ID 时可留空。",
  },
  anthropic_organization_id: {
    label: "组织 ID",
    tooltip: "联合规则所属的 Anthropic 组织 ID，可在规则详情中查看。已设置 ANTHROPIC_ORGANIZATION_ID 时可留空。",
  },
  anthropic_service_account_id: {
    label: "服务账户 ID",
    tooltip: "联合规则目标服务账户的 svac_ ID，Anthropic 将此字段列为必填。",
  },
  anthropic_federation_workspace_id: {
    label: "工作区 ID",
    tooltip: "联合规则用于多个工作区时，指定要签发令牌的 wrkspc_ ID，或填写 default。",
  },
  anthropic_identity_token_file: {
    label: "身份令牌文件",
    tooltip: "令牌文件在网关主机上的绝对路径，例如挂载的 Kubernetes 服务账户令牌。文件必须位于允许的凭据目录下。",
  },
  anthropic_identity_token: {
    label: "身份令牌引用",
    tooltip:
      "网关每次交换时解析的 oidc/ 机密引用，例如 oidc/env/VAR_NAME、oidc/github/<audience> 或 oidc/google/<audience>。不能输入原始令牌。",
  },
  anthropic_issuer_url: {
    label: "签发者 URL",
    tooltip: "联合规则中注册的签发者 URL。网关将其填入令牌的 iss 声明。",
  },
  anthropic_issuer_subject: {
    label: "主体",
    tooltip: "联合规则匹配的 sub 声明。",
  },
  anthropic_issuer_audience: {
    label: "受众",
    tooltip: "可选。用于联合规则需要检查的 aud 声明。",
  },
  anthropic_issuer_ttl_seconds: {
    label: "令牌有效期（秒）",
    tooltip: `可选。签名令牌的有效期为 1 到 ${MAX_ISSUER_TTL_SECONDS} 秒。留空时使用网关默认值。`,
  },
  anthropic_issuer_signing_key_ref: {
    label: "签名密钥引用",
    tooltip: "网关用于签名的 PEM 私钥引用，例如 os.environ/VAR_NAME。请填写引用路径。",
  },
  anthropic_keycloak_token_url: {
    label: "Keycloak 令牌 URL",
    tooltip: "网关用于请求身份令牌的 Keycloak 域端点。",
  },
  anthropic_keycloak_client_id: {
    label: "Keycloak 客户端 ID",
    tooltip: "网关用于认证的客户端 ID。",
  },
  anthropic_keycloak_client_secret_ref: {
    label: "客户端机密引用",
    tooltip: "客户端机密的引用，例如 os.environ/VAR_NAME。请填写引用路径。",
  },
  anthropic_keycloak_auth_method: {
    label: "客户端认证方式",
    tooltip: "可选。向 Keycloak 传递客户端机密的方式。留空时使用 client_secret_basic。",
  },
  anthropic_keycloak_scope: {
    label: "权限范围",
    tooltip: "可选。申请令牌时请求的权限范围。",
  },
  openai_identity_provider_id: {
    label: "身份提供方 ID",
    tooltip: "在 OpenAI 组织中注册并信任令牌签发者的工作负载身份提供方。已设置 OPENAI_IDENTITY_PROVIDER_ID 时可留空。",
  },
  openai_service_account_id: {
    label: "服务账户 ID",
    tooltip:
      "已验证身份所对应的 OpenAI 服务账户。账户所属项目决定模型访问权限。已设置 OPENAI_SERVICE_ACCOUNT_ID 时可留空。",
  },
  openai_identity_token_file: {
    label: "身份令牌文件",
    tooltip:
      "令牌文件在网关主机上的绝对路径，例如挂载的 Kubernetes 服务账户令牌。已设置 OPENAI_IDENTITY_TOKEN_FILE 时可留空。",
  },
};

const anthropicValidators = (
  field: FederationField,
  identitySource: IdentitySourceId,
): Readonly<Record<string, FieldValidator>> => ({
  ...(field.key === STORED_VALUE_MESSAGE_FIELD_KEY ? { stored: validateFederationValueStored(identitySource) } : {}),
  ...(field.key === "anthropic_identity_token" ? { reference: validateIdentityTokenReference } : {}),
  ...(field.control === "integer" ? { ttl: validateIssuerTtlSeconds } : {}),
});

const FederationFieldControl = ({ field, control }: { field: FederationField; control: MountedFieldControlProps }) => {
  const t = useMessages(copy);
  if (field.control === "select") {
    const items = [
      ...(isMaskedSecret(control.value)
        ? [{ value: String(control.value), label: t("stored", { value: String(control.value) }) }]
        : []),
      ...(field.options ?? []).map((option) => ({ value: option, label: option })),
    ];
    return (
      <Select
        items={items}
        value={typeof control.value === "string" && control.value !== "" ? control.value : null}
        onValueChange={(value) => control.onChange(value ?? "")}
      >
        <SelectTrigger id={control.id} onBlur={control.onBlur} className="w-full">
          <SelectValue placeholder={t("proxyDefault")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={null}>{t("proxyDefault")}</SelectItem>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <Input
      id={control.id}
      value={control.value === undefined || control.value === null ? "" : String(control.value)}
      onChange={control.onChange}
      onBlur={control.onBlur}
      placeholder={field.placeholder}
      inputMode={field.control === "integer" ? "numeric" : undefined}
      aria-invalid={control["aria-invalid"]}
    />
  );
};

interface FederationFieldInputProps {
  field: FederationField;
  storedValue: unknown;
  validators?: Readonly<Record<string, FieldValidator>>;
}

function FederationFieldInput({ field, storedValue, validators }: FederationFieldInputProps) {
  const t = useMessages(copy);
  const { locale } = useAppLocale();
  const display = locale === "zh-CN" ? fieldCopyZh[field.key] ?? field : field;
  return (
    <MountedFormField
      label={labelWithHint(display.label, display.tooltip)}
      name={field.key}
      required={field.required}
      rules={{
        validate: {
          ...(field.required
            ? { required: (value: unknown) => requiredFederationValue(value) === true || t("required") }
            : {}),
          ...validators,
          masked: validateMaskedValueUntouched(storedValue),
        },
      }}
      className="mb-4"
    >
      {(control) => <FederationFieldControl field={field} control={control} />}
    </MountedFormField>
  );
}

interface AnthropicFederationFieldsProps {
  identitySource: IdentitySourceId;
  onIdentitySourceChange: (identitySource: IdentitySourceId) => void;
  storedValues: Record<string, unknown>;
}

function AnthropicFederationFields({
  identitySource,
  onIdentitySourceChange,
  storedValues,
}: AnthropicFederationFieldsProps) {
  const t = useMessages(copy);
  const { locale } = useAppLocale();
  const identitySourceItems = identitySourceOptions(storedValues, (value) => t("stored", { value })).map(
    ({ value, label }) => ({
      value,
      label: locale === "zh-CN" && value !== "unrecognized" ? identitySourceZh[value] : label,
    }),
  );
  const renderField = (field: FederationField) => (
    <FederationFieldInput
      key={field.key}
      field={field}
      storedValue={storedValues[field.key]}
      validators={anthropicValidators(field, identitySource)}
    />
  );

  return (
    <>
      {FEDERATION_CORE_FIELDS.map(renderField)}
      <div className="mb-4 flex flex-col gap-2">
        <label htmlFor={IDENTITY_SOURCE_SELECT_ID} className="text-sm font-medium">
          {labelWithHint(t("source"), t("sourceHint"))}
        </label>
        <Select
          items={identitySourceItems}
          value={identitySource}
          onValueChange={(value) => onIdentitySourceChange(value as IdentitySourceId)}
        >
          <SelectTrigger id={IDENTITY_SOURCE_SELECT_ID} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {identitySourceItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {identitySource === "unrecognized" && <p className="text-sm text-muted-foreground">{t("unrecognizedHint")}</p>}
        {identitySource === "environment" && <p className="text-sm text-muted-foreground">{t("envHint")}</p>}
      </div>
      {identitySourceById(identitySource).fields.map(renderField)}
    </>
  );
}

function OpenAIFederationFields({ storedValues }: { storedValues: Record<string, unknown> }) {
  const t = useMessages(copy);
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">{t("openAIHint")}</p>
      {OPENAI_FEDERATION_FIELDS.map((field) => (
        <FederationFieldInput key={field.key} field={field} storedValue={storedValues[field.key]} />
      ))}
    </>
  );
}

export default function FederationFields({ selection, onIdentitySourceChange, storedValues }: FederationFieldsProps) {
  switch (selection.provider) {
    case "anthropic":
      return (
        <AnthropicFederationFields
          identitySource={selection.identitySource}
          onIdentitySourceChange={onIdentitySourceChange}
          storedValues={storedValues}
        />
      );
    case "openai":
      return <OpenAIFederationFields storedValues={storedValues} />;
  }
}
