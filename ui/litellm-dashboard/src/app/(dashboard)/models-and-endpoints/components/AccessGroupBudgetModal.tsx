"use client";

import { CircleHelp } from "lucide-react";
import React from "react";
import { z } from "zod";
import BudgetDurationDropdown from "@/components/common_components/budget_duration_dropdown";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/shared/form/FormField";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import NumericalInput from "@/components/shared/numerical_input";
import { Button } from "@/components/ui/button";
import { useZodForm } from "@/lib/forms/useZodForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ModelAccessGroup } from "@/app/(dashboard)/hooks/modelAccessGroups/useModelAccessGroups";
import { SetModelAccessGroupBudgetParams } from "@/app/(dashboard)/hooks/modelAccessGroups/useSetModelAccessGroupBudget";
import { accessGroupBudgetFormValues, buildAccessGroupBudgetBody, hasAnyBudgetValue } from "./accessGroupBudgetPayload";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    atLeastOne: "Set at least one of max budget, soft budget or reset window",
    editTitle: 'Edit budget for "{group}"',
    setTitle: 'Set budget for "{group}"',
    description:
      "Every key granted this access group by name draws from this one budget. A key that reaches the group's models through a wildcard or <code>all-proxy-models</code> is not charged against it.",
    max: "Max Budget (USD)",
    maxHint:
      "Total the whole group may spend. Once its shared spend reaches this, every key that draws from the group is refused",
    soft: "Soft Budget (USD)",
    softHint: "Fires an alert when the group's spend reaches this. Requests keep succeeding",
    reset: "Reset Budget",
    resetHint: "How often the group's spend resets. Leave empty for a budget that never resets",
    leaveBlank:
      "A field left blank keeps whatever the budget already has. Use Clear budget to remove the budget itself.",
    cancel: "Cancel",
    saving: "Saving...",
    save: "Save Budget",
  },
  "zh-CN": {
    atLeastOne: "请至少设置最高预算、软预算或重置周期中的一项",
    editTitle: "编辑“{group}”的预算",
    setTitle: "设置“{group}”的预算",
    description:
      "所有按名称获准访问此组的密钥共用此预算。通过通配符或 <code>all-proxy-models</code> 访问组内模型的密钥不计入此预算。",
    max: "最高预算（USD）",
    maxHint: "访问组可用的总预算。共享支出达到此金额后，组内使用此预算的密钥将无法继续调用。",
    soft: "软预算（USD）",
    softHint: "当访问组支出达到此金额时发出告警，请求仍可继续。",
    reset: "重置预算",
    resetHint: "访问组支出的重置周期。留空时预算不会重置。",
    leaveBlank: "留空的字段保留原值。要移除整项预算，请使用清除预算。",
    cancel: "取消",
    saving: "正在保存…",
    save: "保存预算",
  },
};

const labelWithHint = (label: React.ReactNode, hint: string): React.ReactNode => (
  <>
    {label}
    <Tooltip>
      <TooltipTrigger render={<CircleHelp className="size-3.5 shrink-0 cursor-help text-muted-foreground" />} />
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  </>
);

const budgetSchema = (message: string) =>
  z
    .object({
      max_budget: z.string().optional(),
      soft_budget: z.string().optional(),
      budget_duration: z.string().optional(),
    })
    .refine(hasAnyBudgetValue, {
      message,
      path: ["max_budget"],
    });

interface AccessGroupBudgetModalProps {
  accessGroup: ModelAccessGroup | null;
  isSaving: boolean;
  onCancel: () => void;
  onSubmit: (params: SetModelAccessGroupBudgetParams) => void;
}

const AccessGroupBudgetModal: React.FC<AccessGroupBudgetModalProps> = ({
  accessGroup,
  isSaving,
  onCancel,
  onSubmit,
}) => {
  const t = useMessages(copy);
  const budget = accessGroup?.budget ?? null;
  const form = useZodForm(budgetSchema(t("atLeastOne")), { values: accessGroupBudgetFormValues(budget) });

  return (
    <Dialog open={accessGroup !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>
            {budget
              ? t("editTitle", { group: accessGroup?.access_group ?? "" })
              : t("setTitle", { group: accessGroup?.access_group ?? "" })}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {t.rich("description", { code: (content) => <code>{content}</code> })}
        </p>
        <form onSubmit={form.handleSubmit((values) => onSubmit(buildAccessGroupBudgetBody(values)))} noValidate>
          <TooltipProvider>
            <FieldGroup className="mt-4">
              <FormField control={form.control} name="max_budget" label={labelWithHint(t("max"), t("maxHint"))}>
                {({ ref, value, ...field }) => <NumericalInput {...field} value={value ?? ""} step={0.01} />}
              </FormField>

              <FormField control={form.control} name="soft_budget" label={labelWithHint(t("soft"), t("softHint"))}>
                {({ ref, value, ...field }) => <NumericalInput {...field} value={value ?? ""} step={0.01} />}
              </FormField>

              <FormField
                control={form.control}
                name="budget_duration"
                label={labelWithHint(t("reset"), t("resetHint"))}
              >
                {({ id, value, onChange }) => (
                  <BudgetDurationDropdown
                    id={id}
                    value={value || null}
                    onChange={(next) => onChange(next ?? undefined)}
                  />
                )}
              </FormField>
            </FieldGroup>

            <p className="mt-3 text-xs text-muted-foreground">{t("leaveBlank")}</p>

            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onCancel}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? t("saving") : t("save")}
              </Button>
            </div>
          </TooltipProvider>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AccessGroupBudgetModal;
