import React from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import FuseProfilePresets from "./FuseProfilePresets";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/shared/SearchSelect";
import { MultiSelect } from "@/components/shared/MultiSelect";
import {
  type ComplexityRouterConfigValue,
  type ClassificationFrequency,
  classificationFrequency,
  withClassificationFrequency,
  DEFAULT_CLASSIFIER_TIMEOUT_MS,
} from "./ComplexityRouterConfig";
import {
  forecastTierNames,
  forecastModels,
  getForecastConfigError,
  newCapabilitySettings,
  newFuseSettings,
  type CapabilitySettings,
  type FuseSettings,
} from "./forecast_classifier_config";
import ClassifierReasoningEffortSelect from "./ClassifierReasoningEffortSelect";
import ClassifierCircuitBreakerConfig from "./ClassifierCircuitBreakerConfig";
import ClassifierVisionConfig from "./ClassifierVisionConfig";
import TierModelEffortRows from "./TierModelEffortRows";
import { activeTierRows } from "./tier_rows";
import { setTierModels } from "./tier_set_actions";
import { tierRowLabel, setTierModelParam, setTierModelReasoningEffort } from "./complexity_router_tiers";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    pool: "{tier} routing pool",
    efficientSolver: "Efficient solver",
    capableSolver: "Capable solver",
    selectSolver: "Select {solver}",
    selectPool: "Select {solver} models",
    solverFallback: "Invalid forecasts and classifier failures route to the capable solver",
    slope: "{solver} slope",
    intercept: "{solver} intercept",
    capabilityDescription:
      "Forecasts whether the efficient solver can complete the task using the bundled capability card",
    fuseDescription:
      "Forecasts success for both solvers and selects efficient when the estimated quality gap is within your allowance",
    judge: "Judge model",
    chooseJudge: "Select the judge model",
    probability: "Solve probability threshold",
    probabilityHint: "Minimum estimated chance of whole-task success required to use the efficient solver",
    quality: "Maximum quality gap",
    qualityHint:
      "Allowed difference between capable and efficient success probabilities, from 0 to 1. Tune on held-out tasks from your workload; this estimate is not a measured quality guarantee. A gap of 0 still selects efficient on tied or higher forecasts. Route directly to one model to avoid judging when you do not want model selection",
    options: "Classifier options",
    timeout: "Timeout (ms)",
    timeoutHint: "Allow enough time for the judge to produce its forecast",
    boundary: "Capability boundary step",
    boundaryHint:
      "Added once for uncertain or unmatched tasks and twice for unsupported tasks; the final threshold cannot exceed 1",
    outputTokens: "Classifier output token limit",
    format: "Forecast response format",
    schema: "Strict JSON schema",
    object: "JSON object (for judges without strict schema support)",
    useCalibration: "Use fitted calibration",
    calibrationHint:
      "Optional coefficients fitted for your judge, solvers, and harness. Leave off to use raw forecasts",
    calibrationVersion: "Calibration version",
    efficient: "Efficient",
    capable: "Capable",
    frequency: "How often to classify",
    eachRequest: "Every request",
    userTurn: "Every new user message",
    session: "Once per session",
    fallback: "The classifier uses its bundled prompt and always falls back to the capable solver",
  },
  "zh-CN": {
    pool: "{tier} 路由池",
    efficientSolver: "高效求解模型",
    capableSolver: "高能力求解模型",
    selectSolver: "选择{solver}",
    selectPool: "选择{solver}的模型",
    solverFallback: "预测无效或分类失败时，请求会转给高能力求解模型",
    slope: "{solver}模型的斜率",
    intercept: "{solver}模型的截距",
    capabilityDescription: "根据内置能力档案，预测高效求解模型能否完成任务",
    fuseDescription: "预测两种求解模型的成功率。估计质量差距在允许范围内时，使用高效求解模型",
    judge: "评估模型",
    chooseJudge: "选择评估模型",
    probability: "求解成功率阈值",
    probabilityHint: "使用高效求解模型所需的最低预估任务成功率",
    quality: "最大质量差距",
    qualityHint:
      "两种求解模型预测成功率的允许差距，取值为 0 到 1。请用未参与调优的实际任务验证。此数值为估计值，差距设为 0 时，若高效模型的预测结果持平或更高，仍会选择该模型。只需固定使用一个模型时，可直接路由至该模型",
    options: "分类器选项",
    timeout: "超时时间（毫秒）",
    timeoutHint: "为评估模型预留足够的时间完成预测",
    boundary: "能力阈值增量",
    boundaryHint: "任务不确定或未匹配时加一次。不支持时加两次。最终阈值不得大于 1",
    outputTokens: "分类器输出 token 上限",
    format: "预测响应格式",
    schema: "严格 JSON Schema",
    object: "JSON 对象（适用于不支持严格 Schema 的评估模型）",
    useCalibration: "使用拟合校准",
    calibrationHint: "可选。为评估模型、求解模型和执行环境拟合的系数。关闭时使用原始预测值",
    calibrationVersion: "校准版本",
    efficient: "高效求解",
    capable: "高能力求解",
    frequency: "分类频率",
    eachRequest: "每次请求",
    userTurn: "每条新用户消息",
    session: "每个会话一次",
    fallback: "分类器使用内置提示，并始终以高能力求解模型作为后备",
  },
};

interface Props {
  value: ComplexityRouterConfigValue;
  onChange: (value: ComplexityRouterConfigValue) => void;
  modelOptions: { value: string; label: string }[];
  effortOptionsByModel: Record<string, string[] | null | undefined>;
  section?: "all" | "required" | "advanced";
}

const NumberField = ({
  label,
  value,
  onChange,
  min,
  max,
  step = "any",
  help,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number | "any";
  help?: string;
}) => {
  const id = React.useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))}
      />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  );
};

export const ForecastSolverModels = ({
  value,
  onChange,
  modelOptions,
  effortOptionsByModel,
  fastModeByModel,
  additionalPoolsOnly = false,
}: Props & { fastModeByModel: Record<string, boolean>; additionalPoolsOnly?: boolean }) => {
  const t = useMessages(copy);
  const id = React.useId();
  const names = forecastTierNames(value);
  const additionalRows =
    value.classifier_type === "capability"
      ? activeTierRows(value)
          .filter((row) => !names.includes(row.id) && row.models.length > 0)
          .map((row) => ({ tier: row.id, label: t("pool", { tier: tierRowLabel(row, value.tier_labels) }) }))
      : [];
  const rows = additionalPoolsOnly
    ? additionalRows
    : names.map((tier, index) => ({ tier, label: index === 0 ? t("efficientSolver") : t("capableSolver") }));
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg border p-4 space-y-4">
      {rows.map(({ tier, label }) => {
        const models = forecastModels(value.tiers, tier);
        const setModels = (next: string[]) => onChange(setTierModels(value, tier, next));
        return (
          <div key={tier} className="space-y-2">
            <Label htmlFor={`${id}-${tier}`} className="block text-sm font-semibold">
              {label}
            </Label>
            {value.classifier_type === "llm_v2" ? (
              <SearchSelect
                options={modelOptions}
                inputId={`${id}-${tier}`}
                value={models[0] ?? ""}
                aria-label={label}
                placeholder={t("selectSolver", { solver: label.toLowerCase() })}
                onValueChange={(model) => setModels(model ? [model] : [])}
              />
            ) : (
              <MultiSelect
                options={modelOptions}
                id={`${id}-${tier}`}
                value={models}
                onValueChange={setModels}
                placeholder={t("selectPool", { solver: label.toLowerCase() })}
              />
            )}
            <TierModelEffortRows
              tierLabel={label}
              models={models}
              effortOptionsByModel={Object.fromEntries(
                Object.entries(effortOptionsByModel).map(([model, efforts]) => [model, efforts ?? []]),
              )}
              paramsByModel={value.tier_model_params?.[tier] ?? {}}
              fastModeByModel={fastModeByModel}
              onFastModeChange={(model, enabled) =>
                onChange({
                  ...value,
                  tier_model_params: setTierModelParam(value.tier_model_params, tier, model, [
                    "speed",
                    enabled ? "fast" : undefined,
                  ]),
                })
              }
              onEffortChange={(model, effort) =>
                onChange({
                  ...value,
                  tier_model_params: setTierModelReasoningEffort(value.tier_model_params, tier, model, effort),
                })
              }
            />
          </div>
        );
      })}
      {!additionalPoolsOnly && <p className="text-sm text-muted-foreground">{t("solverFallback")}</p>}
    </div>
  );
};

const CalibrationFields = ({
  label,
  value,
  onChange,
  bounded = false,
}: {
  label: string;
  bounded?: boolean;
  value: { slope: number; intercept: number };
  onChange: (value: { slope: number; intercept: number }) => void;
}) => {
  const t = useMessages(copy);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <NumberField
        label={t("slope", { solver: label })}
        value={value.slope}
        min={0}
        max={bounded ? 20 : undefined}
        onChange={(slope) => onChange({ ...value, slope })}
      />
      <NumberField
        label={t("intercept", { solver: label })}
        value={value.intercept}
        min={bounded ? -20 : undefined}
        max={bounded ? 20 : undefined}
        onChange={(intercept) => onChange({ ...value, intercept })}
      />
    </div>
  );
};

const emptyCoefficients = () => ({ slope: Number.NaN, intercept: Number.NaN });

const ForecastClassifierConfig = ({ value, onChange, modelOptions, effortOptionsByModel, section = "all" }: Props) => {
  const t = useMessages(copy);
  const id = React.useId();
  const isCapability = value.classifier_type === "capability";
  const capability = value.capability_classifier_config ?? newCapabilitySettings();
  const fuse = value.llm_v2_config ?? newFuseSettings();
  const config = isCapability ? capability : fuse;
  const llm = value.classifier_llm_config ?? { model: "", timeout_ms: DEFAULT_CLASSIFIER_TIMEOUT_MS };
  const updateCapability = (next: CapabilitySettings) => onChange({ ...value, capability_classifier_config: next });
  const updateFuse = (next: FuseSettings) => onChange({ ...value, llm_v2_config: next });
  const updateTransport = (patch: { max_output_tokens?: number; response_format?: "json_schema" | "json_object" }) =>
    isCapability ? updateCapability({ ...capability, ...patch }) : updateFuse({ ...fuse, ...patch });
  const setCalibrationVersion = (version: string) => {
    if (isCapability && capability.calibration)
      updateCapability({ ...capability, calibration: { ...capability.calibration, version } });
    if (!isCapability && fuse.calibration) updateFuse({ ...fuse, calibration: { ...fuse.calibration, version } });
  };
  const error = getForecastConfigError(value);
  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground">
        {isCapability ? t("capabilityDescription") : t("fuseDescription")}
      </p>
      {section === "all" && (
        <>
          <div className="space-y-1">
            <Label htmlFor={`${id}-judge`}>{t("judge")}</Label>
            <SearchSelect
              inputId={`${id}-judge`}
              aria-label={t("judge")}
              options={modelOptions}
              value={llm.model}
              placeholder={t("chooseJudge")}
              onValueChange={(model) => {
                if (model === llm.model) return;
                onChange({
                  ...value,
                  classifier_llm_config: { ...llm, model: model ?? "", reasoning_effort: undefined },
                });
              }}
            />
          </div>
        </>
      )}
      {section !== "advanced" && (
        <>
          {isCapability ? (
            <>
              <NumberField
                label={t("probability")}
                value={capability.base_threshold}
                min={0}
                max={1}
                help={t("probabilityHint")}
                onChange={(base_threshold) => updateCapability({ ...capability, base_threshold })}
              />
            </>
          ) : (
            <>
              <FuseProfilePresets value={fuse} onChange={updateFuse} />
              <NumberField
                label={t("quality")}
                value={fuse.max_quality_gap}
                min={0}
                max={1}
                help={t("qualityHint")}
                onChange={(max_quality_gap) => updateFuse({ ...fuse, max_quality_gap })}
              />
            </>
          )}
        </>
      )}
      {section !== "required" && (
        <Collapsible
          open={section === "advanced" ? true : undefined}
          className={section === "advanced" ? undefined : "rounded-lg border"}
        >
          {section === "all" && (
            <CollapsibleTrigger className="group flex w-full items-center gap-2 px-4 py-3 text-left font-medium">
              <ChevronRight className="size-4 transition-transform group-data-panel-open:rotate-90" />
              {t("options")}
            </CollapsibleTrigger>
          )}
          <CollapsibleContent className="space-y-4 px-4 pb-4">
            <ClassifierReasoningEffortSelect
              model={llm.model}
              value={llm.reasoning_effort}
              explicitlySupported={effortOptionsByModel[llm.model]}
              onChange={(reasoning_effort) =>
                onChange({ ...value, classifier_llm_config: { ...llm, reasoning_effort } })
              }
            />
            <NumberField
              label={t("timeout")}
              min={1}
              step={1}
              value={llm.timeout_ms}
              help={t("timeoutHint")}
              onChange={(timeout_ms) => onChange({ ...value, classifier_llm_config: { ...llm, timeout_ms } })}
            />
            <ClassifierCircuitBreakerConfig
              value={llm}
              onChange={(classifier_llm_config) => onChange({ ...value, classifier_llm_config })}
            />
            <ClassifierVisionConfig
              value={llm}
              onChange={(classifier_llm_config) => onChange({ ...value, classifier_llm_config })}
            />
            {isCapability && (
              <NumberField
                label={t("boundary")}
                value={capability.threshold_step ?? 0}
                min={0}
                max={0.5}
                help={t("boundaryHint")}
                onChange={(threshold_step) => updateCapability({ ...capability, threshold_step })}
              />
            )}
            <NumberField
              label={t("outputTokens")}
              min={1}
              step={1}
              value={config.max_output_tokens ?? (isCapability ? 4096 : 1024)}
              onChange={(max_output_tokens) => updateTransport({ max_output_tokens })}
            />
            <div className="space-y-1">
              <Label htmlFor={`${id}-format`}>{t("format")}</Label>
              <SearchSelect
                inputId={`${id}-format`}
                aria-label={t("format")}
                value={config.response_format ?? "json_schema"}
                allowClear={false}
                options={[
                  { value: "json_schema", label: t("schema") },
                  { value: "json_object", label: t("object") },
                ]}
                onValueChange={(response_format) => {
                  if (response_format === "json_schema" || response_format === "json_object")
                    updateTransport({ response_format });
                }}
              />
            </div>
            <div className="space-y-3 rounded-md border p-3">
              <Label>
                <Switch
                  checked={Boolean(config.calibration)}
                  onCheckedChange={(enabled) =>
                    isCapability
                      ? updateCapability({
                          ...capability,
                          calibration: enabled ? { version: "", ...emptyCoefficients() } : undefined,
                        })
                      : updateFuse({
                          ...fuse,
                          calibration: enabled
                            ? {
                                version: "",
                                prompt_version: "llm-v2-1",
                                efficient: emptyCoefficients(),
                                capable: emptyCoefficients(),
                              }
                            : undefined,
                        })
                  }
                />
                {t("useCalibration")}
              </Label>
              <p className="text-xs text-muted-foreground">{t("calibrationHint")}</p>
              {config.calibration && (
                <div className="space-y-1">
                  <Label htmlFor={`${id}-version`}>{t("calibrationVersion")}</Label>
                  <Input
                    id={`${id}-version`}
                    value={config.calibration.version}
                    maxLength={isCapability ? 128 : 512}
                    onChange={(event) => setCalibrationVersion(event.target.value)}
                  />
                </div>
              )}
              {isCapability && capability.calibration && (
                <CalibrationFields
                  label={t("efficient")}
                  bounded
                  value={capability.calibration}
                  onChange={(next) =>
                    updateCapability({
                      ...capability,
                      calibration: { version: capability.calibration?.version ?? "", ...next },
                    })
                  }
                />
              )}
              {!isCapability &&
                fuse.calibration &&
                (["efficient", "capable"] as const).map((role) => (
                  <CalibrationFields
                    key={role}
                    label={role === "efficient" ? t("efficient") : t("capable")}
                    value={fuse.calibration![role]}
                    onChange={(next) => {
                      if (fuse.calibration) updateFuse({ ...fuse, calibration: { ...fuse.calibration, [role]: next } });
                    }}
                  />
                ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
      {section === "all" && (
        <>
          <div className="space-y-1">
            <Label htmlFor={`${id}-frequency`}>{t("frequency")}</Label>
            <SearchSelect
              inputId={`${id}-frequency`}
              aria-label={t("frequency")}
              value={classificationFrequency(value)}
              allowClear={false}
              options={[
                { value: "every_request", label: t("eachRequest") },
                { value: "user_turn", label: t("userTurn") },
                { value: "session", label: t("session") },
              ]}
              onValueChange={(frequency) => {
                if (frequency) onChange(withClassificationFrequency(value, frequency as ClassificationFrequency));
              }}
            />
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">{t("fallback")}</p>
      {section !== "advanced" && error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
};

export default ForecastClassifierConfig;
