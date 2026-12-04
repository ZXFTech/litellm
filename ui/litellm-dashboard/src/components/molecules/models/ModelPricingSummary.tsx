import { ModelData, ModelInfo } from "@/components/model_dashboard/types";
import { Badge } from "@/components/ui/badge";
import { useMessages } from "@/i18n/locale";
import { formatPerSecondCost } from "@/utils/dataUtils";

type PricingFields = Pick<
  ModelData,
  "input_cost" | "output_cost" | "output_cost_per_second" | "output_cost_per_second_tiers"
> & { model_info?: Pick<ModelInfo, "pricing_overrides"> };

const messages = {
  en: {
    inherited: "Follows the model cost map",
    custom: "Custom pricing",
    overrides: "Overrides the model cost map for {fields}",
    input: "Input: ${cost}/1M tokens",
    output: "Output: ${cost}/1M tokens",
    perSecond: "Output: {cost}",
    tier: "Output ({resolution}): {cost}",
  },
  "zh-CN": {
    inherited: "使用模型价格表",
    custom: "自定义价格",
    overrides: "覆盖模型价格表中的 {fields}",
    input: "输入：${cost}/百万 token",
    output: "输出：${cost}/百万 token",
    perSecond: "输出：{cost}",
    tier: "输出（{resolution}）：{cost}",
  },
};

function PricingSource({ overrides }: { overrides: string[] | undefined }) {
  const t = useMessages(messages);
  if (overrides === undefined) return null;
  if (overrides.length === 0) {
    return <p className="mt-2 text-xs text-muted-foreground">{t("inherited")}</p>;
  }
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      <Badge variant="outline" className="mr-1">
        {t("custom")}
      </Badge>
      {t("overrides", { fields: overrides.join(", ") })}
    </p>
  );
}

export function ModelPricingSummary({ model }: { model: PricingFields }) {
  const t = useMessages(messages);
  const perSecond = model.output_cost_per_second;
  const hasPerSecond = perSecond != null;
  const showInput = model.input_cost != null && (!hasPerSecond || Number(model.input_cost) > 0);
  const showOutput = model.output_cost != null && (!hasPerSecond || Number(model.output_cost) > 0);

  if (!showInput && !showOutput && !hasPerSecond) {
    return <p className="mt-2 text-sm text-muted-foreground">-</p>;
  }

  return (
    <div className="mt-2">
      {showInput && <p className="text-sm">{t("input", { cost: String(model.input_cost) })}</p>}
      {showOutput && <p className="text-sm">{t("output", { cost: String(model.output_cost) })}</p>}
      {hasPerSecond && <p className="text-sm">{t("perSecond", { cost: formatPerSecondCost(perSecond) })}</p>}
      {(model.output_cost_per_second_tiers ?? []).map(({ resolution, cost }) => (
        <p key={resolution} className="text-sm">
          {t("tier", { resolution, cost: formatPerSecondCost(cost) })}
        </p>
      ))}
      <PricingSource overrides={model.model_info?.pricing_overrides} />
    </div>
  );
}
