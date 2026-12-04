"use client";

import { InheritedBudgetHint, type InheritedBudgetGate } from "@/components/shared/InheritedBudgetHint";
import { Meter, MeterIndicator, MeterTrack } from "@/components/shared/Meter";
import { useMessages } from "@/i18n/locale";
import { formatNumberWithCommas, getSpendString } from "@/utils/dataUtils";

const copy = {
  en: {
    unlimited: "· Unlimited",
    teamMemberBudget: "· {spend} of {budget} (team member)",
    budget: "of {budget}",
    teamMemberSpend: "team member spend {spend}",
    meter: "{spend} of {budget}",
  },
  "zh-CN": {
    unlimited: "· 无上限",
    teamMemberBudget: "· {spend} / {budget}（团队成员）",
    budget: "/ {budget}",
    teamMemberSpend: "团队成员支出 {spend}",
    meter: "{spend} / {budget}",
  },
};

interface SpendBudgetCellProps {
  spend: number | null | undefined;
  maxBudget: number | null | undefined;
  teamMemberGate?: InheritedBudgetGate | null;
  inheritedGates?: readonly InheritedBudgetGate[];
  spendDecimals?: number;
  budgetDecimals?: number;
}

const meterTone = (pct: number): "default" | "warning" | "over" => {
  if (pct > 100) return "over";
  if (pct >= 80) return "warning";
  return "default";
};

export function SpendBudgetCell({
  spend,
  maxBudget,
  teamMemberGate = null,
  inheritedGates = [],
  spendDecimals = 4,
  budgetDecimals = 0,
}: SpendBudgetCellProps) {
  const t = useMessages(copy);
  const spendValue = typeof spend === "number" && !Number.isNaN(spend) ? spend : 0;
  const ownBudget = maxBudget ?? null;
  const budget = ownBudget ?? teamMemberGate?.maxBudget ?? null;
  const usesTeamMemberBudget = ownBudget === null && teamMemberGate !== null;
  const memberSpendValue =
    typeof teamMemberGate?.spend === "number" && !Number.isNaN(teamMemberGate.spend) ? teamMemberGate.spend : 0;
  const meterSpendValue = usesTeamMemberBudget ? memberSpendValue : spendValue;
  const hasBudget = typeof budget === "number" && budget > 0;
  const pct = hasBudget ? (meterSpendValue / budget) * 100 : 0;

  const spendText = spendValue > 0 ? getSpendString(spendValue, spendDecimals) : "¥0.00";
  const memberSpendText = memberSpendValue > 0 ? getSpendString(memberSpendValue, spendDecimals) : "¥0.00";
  const budgetText = budget === null ? null : `¥${formatNumberWithCommas(budget, budgetDecimals)}`;
  const budgetLabel =
    budgetText === null
      ? t("unlimited")
      : usesTeamMemberBudget
        ? t("teamMemberBudget", { spend: memberSpendText, budget: budgetText })
        : t("budget", { budget: budgetText });
  const meterSpendText = usesTeamMemberBudget ? t("teamMemberSpend", { spend: memberSpendText }) : spendText;
  const meterValueText = budgetText === null ? "" : t("meter", { spend: meterSpendText, budget: budgetText });

  return (
    <div className="flex min-w-[130px] flex-col gap-1">
      <div className="whitespace-nowrap text-xs">
        <span className="font-medium tabular-nums text-foreground">{spendText}</span>{" "}
        <span className="text-muted-foreground">{budgetLabel}</span>
        {ownBudget === null && <InheritedBudgetHint gates={inheritedGates} />}
      </div>
      {hasBudget && (
        <Meter value={meterSpendValue} max={budget} aria-valuetext={meterValueText}>
          <MeterTrack>
            <MeterIndicator tone={meterTone(pct)} />
          </MeterTrack>
        </Meter>
      )}
    </div>
  );
}
