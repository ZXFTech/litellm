import { ChevronDown } from "lucide-react";
import React, { useState } from "react";
import { useComplexityScorerDefaults } from "@/app/(dashboard)/hooks/autoRouter/useComplexityScorerDefaults";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { type ComplexityRouterConfigValue, heuristicScoringRole } from "./ComplexityRouterConfig";
import {
  dimensionLabel,
  effectiveDimensionWeights,
  rebalanceDimensionWeights,
  type WeightEdit,
} from "./heuristic_scoring_knobs";
import CustomDimensionRows from "./CustomDimensionRows";
import { customDimensionsError } from "./custom_dimensions";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    tierTitle: "Tier boundaries",
    tierBlurb:
      "The weighted score each tier starts at. Scores run from -1 to 1, and short or conversational prompts score below 0, so a negative boundary is a valid way to lift trivial traffic into a higher tier.",
    tokenTitle: "Token thresholds",
    tokenBlurb:
      "Estimated prompt length, in tokens, that pushes the token count dimension to its floor or ceiling. Lengths between the two score neutral.",
    weightsTitle: "Dimension weights",
    weightsBlurb:
      "Changing a weight rebalances the other built-in and custom weights to total 1.00. Save stores those values. Untouched routers keep their existing weights.",
    simpleMedium: "Simple to Medium",
    mediumComplex: "Medium to Complex",
    complexReasoning: "Complex to Reasoning",
    short: "Short below",
    long: "Long above",
    codePresence: "Code presence",
    reasoningMarkers: "Reasoning markers",
    technicalTerms: "Technical terms",
    tokenCount: "Token count",
    simpleIndicators: "Simple indicators",
    multiStepPatterns: "Multi-step patterns",
    questionComplexity: "Question complexity",
    decreasing:
      "These boundaries decrease, so every tier between them is unreachable and its traffic routes elsewhere.",
    overlap: "The short threshold is not below the long one, so no prompt length scores neutral on length.",
    advanced: "Advanced scoring",
    overrideCount: "{count, plural, one {# override} other {# overrides}}",
    optional:
      "Every knob below is optional. Left untouched, the router follows the shipped defaults, so it picks up any recalibration of them rather than staying pinned to the numbers shown here.",
    loading: "Loading the shipped defaults...",
    loadFailure:
      "Could not load the shipped defaults, so only values this router already overrides are shown. Saving still works, and an untouched knob keeps following the defaults.",
    retry: "Retry",
    total: "total {value}",
    restoreWeights: "Restore default weights",
    reset: "Reset to defaults",
    weight: "{label} weight",
    floor: "Reasoning override floor",
    floorHint:
      "Two or more reasoning markers promote a request to the reasoning tier, but only once its weighted score reaches this floor.",
    followsBoundary: "Left untouched, it tracks the Simple to Medium boundary.",
    currentBoundary: "Left untouched, it tracks the Simple to Medium boundary, currently {value}.",
    promoteZero: "Set it to 0 to promote on the markers alone.",
    minimum: "Minimum score",
  },
  "zh-CN": {
    tierTitle: "档位阈值",
    tierBlurb:
      "各档位的最低加权得分。分数范围为 -1 到 1。简短或对话式提示可能低于 0，因此可用负阈值将此类请求分至较高档位。",
    tokenTitle: "Token 阈值",
    tokenBlurb: "按 token 数估算提示长度。低于下限或高于上限时，此维度分别取最低或最高分，区间内计中性分。",
    weightsTitle: "评分维度权重",
    weightsBlurb: "调整任一权重时，其他内置和自定义权重会重新分配，使总和保持为 1.00。保存后应用新权重。",
    simpleMedium: "简单至中等",
    mediumComplex: "中等至复杂",
    complexReasoning: "复杂至推理",
    short: "短提示上限",
    long: "长提示下限",
    codePresence: "是否包含代码",
    reasoningMarkers: "推理标记",
    technicalTerms: "技术术语",
    tokenCount: "Token 数量",
    simpleIndicators: "简单任务指标",
    multiStepPatterns: "多步骤模式",
    questionComplexity: "问题复杂度",
    decreasing: "这些阈值没有从低到高排列。两者之间的档位无法命中，请求会路由到其他档位。",
    overlap: "短提示阈值不低于长提示阈值，任何提示长度都不会获得中性分。",
    advanced: "高级评分",
    overrideCount: "{count} 项覆盖",
    optional: "以下参数均为可选。未修改时，路由器使用内置默认值，并随默认值重新校准。",
    loading: "正在加载内置默认值…",
    loadFailure: "无法加载内置默认值，仅显示此路由器已覆盖的参数。仍可保存，未修改的参数继续使用默认值。",
    retry: "重试",
    total: "合计 {value}",
    restoreWeights: "恢复默认权重",
    reset: "恢复默认设置",
    weight: "{label}权重",
    floor: "提升至推理档位的最低分",
    floorHint: "请求包含两个或更多推理标记，且加权得分达到此最低值时，才会提升至推理档位。",
    followsBoundary: "未设置时，使用简单至中等档位的阈值。",
    currentBoundary: "未设置时，使用简单至中等档位的阈值，当前值为 {value}。",
    promoteZero: "设为 0 时，仅依据推理标记提升档位。",
    minimum: "最低分",
  },
};

export type KnobGroup = "tier_boundaries" | "token_thresholds" | "dimension_weights";

interface GroupSpec {
  group: KnobGroup;
  title: keyof typeof copy.en;
  blurb: keyof typeof copy.en;
  min: number;
  max?: number;
  step: number;
  withSlider: boolean;
  labels: Readonly<Record<string, keyof typeof copy.en>>;
}

const OVERRIDE_FLOOR_ID = "reasoning-override-min-score";

const GROUPS: GroupSpec[] = [
  {
    group: "tier_boundaries",
    title: "tierTitle",
    blurb: "tierBlurb",
    min: -1,
    max: 1,
    step: 0.01,
    withSlider: false,
    labels: {
      simple_medium: "simpleMedium",
      medium_complex: "mediumComplex",
      complex_reasoning: "complexReasoning",
    },
  },
  {
    group: "token_thresholds",
    title: "tokenTitle",
    blurb: "tokenBlurb",
    min: 0,
    step: 1,
    withSlider: false,
    labels: { simple: "short", complex: "long" },
  },
  {
    group: "dimension_weights",
    title: "weightsTitle",
    blurb: "weightsBlurb",
    min: 0,
    max: 1,
    step: 0.01,
    withSlider: true,
    labels: {
      codePresence: "codePresence",
      reasoningMarkers: "reasoningMarkers",
      technicalTerms: "technicalTerms",
      tokenCount: "tokenCount",
      simpleIndicators: "simpleIndicators",
      multiStepPatterns: "multiStepPatterns",
      questionComplexity: "questionComplexity",
    },
  },
];

/** Why a group is currently misconfigured, or null. Never blocks the save: a router written this way in
 *  config.yaml would otherwise be uneditable here for every unrelated change. */
const warn = (group: KnobGroup, values: Record<string, number>): "decreasing" | "overlap" | null => {
  if (
    group === "tier_boundaries" &&
    (values.simple_medium > values.medium_complex || values.medium_complex > values.complex_reasoning)
  )
    return "decreasing";
  if (group === "token_thresholds" && values.simple >= values.complex) return "overlap";
  return null;
};

interface HeuristicScoringConfigProps {
  value: ComplexityRouterConfigValue;
  onChange: (value: ComplexityRouterConfigValue) => void;
}

const HeuristicScoringConfig: React.FC<HeuristicScoringConfigProps> = ({ value, onChange }) => {
  const t = useMessages(copy);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<{ id: string; raw: string } | null>(null);
  const { data: defaults, isPending, isError, refetch } = useComplexityScorerDefaults();

  // The panel owns its own visibility: the scorer does not run at all when an LLM classifier
  // falls back to the default model, so there is nothing here to configure.
  const scorerRuns = heuristicScoringRole(value) !== "never";
  const customEnabled = heuristicScoringRole(value) === "decides";
  const customRows = customEnabled ? value.custom_dimensions : undefined;
  const [weightError, setWeightError] = useState<string | null>(null);
  const rowError = customDimensionsError(customRows);
  const changeWeights = (edit: WeightEdit) => {
    const result = rebalanceDimensionWeights(defaults?.dimension_weights, value.dimension_weights, customRows, edit);
    if (!result.ok) {
      setWeightError(result.error);
      return;
    }
    setWeightError(null);
    onChange({ ...value, dimension_weights: result.dimension_weights, custom_dimensions: result.custom_dimensions });
  };

  // What an untouched override floor follows: the boundary in effect, override included, not the shipped one.
  const trackedFloor: number | undefined = { ...defaults?.tier_boundaries, ...value.tier_boundaries }.simple_medium;

  const overrides =
    GROUPS.filter((spec) => value[spec.group] !== undefined).length +
    (value.reasoning_override_min_score !== undefined ? 1 : 0);

  // min/max are inert on a text input, and a plain number input renders Number("0.") as "0" so a decimal
  // cannot be typed. Hence the local draft plus an explicit clamp here.
  const commit = (spec: GroupSpec, effective: Record<string, number>, key: string, raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(parsed)) return;
    if (spec.group === "dimension_weights") {
      changeWeights({ type: "set", target: { kind: "builtin", id: key }, weight: parsed });
      return;
    }
    const clamped = Math.min(spec.max ?? Infinity, Math.max(spec.min, parsed));
    onChange({
      ...value,
      [spec.group]: { ...effective, [key]: spec.step === 1 ? Math.round(clamped) : clamped },
    });
  };

  const commitOverrideFloor = (raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(parsed)) return;
    onChange({ ...value, reasoning_override_min_score: Math.min(1, Math.max(-1, parsed)) });
  };

  if (!scorerRuns) return null;

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="mt-4">
      <CollapsibleTrigger render={<button type="button" className="flex w-full items-center gap-2 text-left" />}>
        <ChevronDown
          className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
        <span className="text-sm font-medium">{t("advanced")}</span>
        {overrides > 0 && (
          <Badge variant="secondary" data-testid="advanced-scoring-override-count">
            {t("overrideCount", { count: overrides })}
          </Badge>
        )}
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="mt-3 space-y-6 pl-6">
          <p className="text-xs text-muted-foreground">{t("optional")}</p>

          {isPending ? (
            <p className="text-xs text-muted-foreground">{t("loading")}</p>
          ) : (
            <>
              {isError && (
                <div className="flex items-start gap-2" role="alert">
                  <p className="text-xs font-medium text-destructive">{t("loadFailure")}</p>
                  <Button type="button" variant="link" size="xs" onClick={() => void refetch()}>
                    {t("retry")}
                  </Button>
                </div>
              )}
              {GROUPS.map((spec) => {
                const shipped = defaults?.[spec.group] ?? value[spec.group] ?? {};
                const effective: Record<string, number> =
                  spec.group === "dimension_weights"
                    ? effectiveDimensionWeights(shipped, value.dimension_weights)
                    : { ...shipped, ...value[spec.group] };
                const total =
                  Object.values(effective).reduce((sum, weight) => sum + weight, 0) +
                  (customRows ?? []).reduce((sum, row) => sum + row.weight, 0);
                const problem = warn(spec.group, effective);
                const overridden =
                  value[spec.group] !== undefined || (spec.withSlider && value.custom_dimensions !== undefined);
                const resettable = spec.withSlider || overridden;
                const scoringError = spec.withSlider ? weightError || rowError : null;
                return (
                  <section key={spec.group} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{t(spec.title)}</span>
                        {/* Only a known dimension set has a meaningful total; summing the overrides
                            alone would state a total that is not the router's. */}
                        {spec.withSlider && defaults !== undefined && (
                          <span className="text-xs text-muted-foreground" data-testid="dimension-weight-total">
                            {t("total", { value: total.toFixed(2) })}
                          </span>
                        )}
                      </div>
                      {resettable && (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          disabled={!overridden}
                          onClick={() => {
                            setWeightError(null);
                            onChange({
                              ...value,
                              [spec.group]: undefined,
                              ...(spec.withSlider && { custom_dimensions: undefined }),
                            });
                          }}
                        >
                          {spec.withSlider ? t("restoreWeights") : t("reset")}
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{t(spec.blurb)}</p>

                    {Object.keys(effective).map((key) => {
                      const id = `${spec.group}-${key}`;
                      const labelKey = spec.labels[key];
                      const label = labelKey ? t(labelKey) : dimensionLabel(key);
                      return (
                        <div key={key} className="flex items-center gap-3">
                          <Label htmlFor={id} className="w-44 text-xs font-normal">
                            {label}
                          </Label>
                          {spec.withSlider && (
                            <Slider
                              min={spec.min}
                              max={spec.max}
                              step={spec.step}
                              disabled={defaults === undefined}
                              value={[effective[key]]}
                              onValueChange={(next) =>
                                commit(spec, effective, key, String(Array.isArray(next) ? next[0] : next))
                              }
                              className="flex-1"
                              aria-label={t("weight", { label })}
                            />
                          )}
                          <Input
                            id={id}
                            type="text"
                            inputMode="decimal"
                            className={spec.withSlider ? "w-24" : "w-28"}
                            disabled={spec.withSlider && defaults === undefined}
                            value={draft?.id === id ? draft.raw : Number(effective[key].toPrecision(6)).toString()}
                            onChange={(event) => {
                              setDraft({ id, raw: event.target.value });
                              commit(spec, effective, key, event.target.value);
                            }}
                            onBlur={() => setDraft(null)}
                          />
                        </div>
                      );
                    })}

                    {spec.withSlider && customEnabled && (
                      <CustomDimensionRows
                        rows={customRows ?? []}
                        disabled={defaults === undefined}
                        onChange={(rows) => onChange({ ...value, custom_dimensions: rows })}
                        onWeight={(id, weight) =>
                          changeWeights({ type: "set", target: { kind: "custom", id }, weight })
                        }
                        onAdd={() =>
                          changeWeights({
                            type: "add",
                            row: { id: crypto.randomUUID(), name: "", weight: 0.1, scoring_mode: "match_count" },
                          })
                        }
                        onRemove={(id) => changeWeights({ type: "remove", id })}
                      />
                    )}
                    {scoringError && (
                      <p className="text-xs text-destructive" role="alert">
                        {scoringError}
                      </p>
                    )}
                    {problem && (
                      <p className="text-xs font-medium text-destructive" role="alert">
                        {t(problem)}
                      </p>
                    )}
                  </section>
                );
              })}

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{t("floor")}</span>
                  {value.reasoning_override_min_score !== undefined && (
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={() => onChange({ ...value, reasoning_override_min_score: undefined })}
                    >
                      {t("reset")}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("floorHint")}{" "}
                  {trackedFloor === undefined
                    ? t("followsBoundary")
                    : t("currentBoundary", { value: trackedFloor.toFixed(2) })}{" "}
                  {t("promoteZero")}
                </p>
                <div className="flex items-center gap-3">
                  <Label htmlFor={OVERRIDE_FLOOR_ID} className="w-44 text-xs font-normal">
                    {t("minimum")}
                  </Label>
                  <Input
                    id={OVERRIDE_FLOOR_ID}
                    type="text"
                    inputMode="decimal"
                    className="w-28"
                    placeholder={trackedFloor === undefined ? undefined : trackedFloor.toFixed(2)}
                    value={
                      draft?.id === OVERRIDE_FLOOR_ID ? draft.raw : value.reasoning_override_min_score?.toString() ?? ""
                    }
                    onChange={(event) => {
                      setDraft({ id: OVERRIDE_FLOOR_ID, raw: event.target.value });
                      commitOverrideFloor(event.target.value);
                    }}
                    onBlur={() => setDraft(null)}
                  />
                </div>
              </section>
            </>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};

export default HeuristicScoringConfig;
