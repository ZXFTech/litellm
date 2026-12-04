"use client";

import { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { MoreHorizontal, Trash2, Wallet } from "lucide-react";

import { getBudgetDurationLabel } from "@/components/common_components/budget_duration_dropdown";
import { DataTableSortHeader } from "@/components/shared/DataTable";
import { ModelsCell, SpendBudgetCell } from "@/components/shared/table_cells";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cva.config";
import { ModelAccessGroup } from "@/app/(dashboard)/hooks/modelAccessGroups/useModelAccessGroups";
import { useAppLocale, useMessages } from "@/i18n/locale";

const copy = {
  en: {
    adminOnly: "Only a proxy admin can change an access group budget",
    slashBlocked: "A budget cannot be set on a group whose name contains a slash",
    open: "Open budget actions for {group}",
    edit: "Edit budget",
    set: "Set budget",
    empty: "This access group has no budget to clear",
    clear: "Clear budget",
    group: "Access Group",
    models: "Models",
    deployments: "Deployments",
    spend: "Shared Spend",
    resets: "Resets",
    actions: "Actions",
  },
  "zh-CN": {
    adminOnly: "只有网关管理员可以更改访问组预算",
    slashBlocked: "无法为名称含斜杠的访问组设置预算",
    open: "打开 {group} 的预算操作菜单",
    edit: "编辑预算",
    set: "设置预算",
    empty: "此访问组没有可清除的预算",
    clear: "清除预算",
    group: "访问组",
    models: "模型",
    deployments: "部署",
    spend: "共享支出",
    resets: "重置周期",
    actions: "操作",
  },
};

const budgetDecimals = (maxBudget: number | null | undefined): number =>
  maxBudget != null && maxBudget > 0 && maxBudget < 0.01 ? 5 : 2;

/**
 * A group name is a free-text path segment on the budget routes, so a `/` in it splits the path and
 * no encoding recovers it. Such a group is listed but its budget is unreachable.
 */
export const isBudgetAddressable = (accessGroup: string): boolean => !accessGroup.includes("/");

interface AccessGroupRowActionsProps {
  accessGroup: ModelAccessGroup;
  canWrite: boolean;
  onSetBudget: (accessGroup: ModelAccessGroup) => void;
  onClearBudget: (accessGroup: ModelAccessGroup) => void;
}

function AccessGroupRowActions({ accessGroup, canWrite, onSetBudget, onClearBudget }: AccessGroupRowActionsProps) {
  const t = useMessages(copy);
  const hasBudget = accessGroup.budget != null;
  const blocked = !canWrite
    ? t("adminOnly")
    : isBudgetAddressable(accessGroup.access_group)
      ? undefined
      : t("slashBlocked");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("open", { group: accessGroup.access_group })}
        data-testid={`access-group-actions-${accessGroup.access_group}`}
        className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-muted-foreground")}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          disabled={blocked !== undefined}
          title={blocked}
          data-testid="access-group-action-set-budget"
          onClick={() => onSetBudget(accessGroup)}
        >
          <Wallet />
          {hasBudget ? t("edit") : t("set")}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          disabled={blocked !== undefined || !hasBudget}
          data-testid="access-group-action-clear-budget"
          title={blocked ?? (hasBudget ? undefined : t("empty"))}
          onClick={() => onClearBudget(accessGroup)}
        >
          <Trash2 />
          {t("clear")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface AccessGroupBudgetColumnsDeps {
  canWrite: boolean;
  onSetBudget: (accessGroup: ModelAccessGroup) => void;
  onClearBudget: (accessGroup: ModelAccessGroup) => void;
}

export const useAccessGroupBudgetColumns = ({
  canWrite,
  onSetBudget,
  onClearBudget,
}: AccessGroupBudgetColumnsDeps): ColumnDef<ModelAccessGroup>[] => {
  const t = useMessages(copy);
  const { locale } = useAppLocale();
  return useMemo<ColumnDef<ModelAccessGroup>[]>(
    () => [
      {
        id: "access_group",
        accessorKey: "access_group",
        meta: { title: t("group") },
        header: ({ column }) => <DataTableSortHeader column={column} title={t("group")} />,
        size: 220,
        enableSorting: true,
        cell: ({ row }) => (
          <span className="block max-w-56 truncate font-mono text-xs" title={row.original.access_group}>
            {row.original.access_group}
          </span>
        ),
      },
      {
        id: "models",
        meta: { title: t("models"), skeleton: "chips" },
        header: t("models"),
        size: 280,
        enableSorting: false,
        cell: ({ row }) => <ModelsCell models={row.original.model_names} />,
      },
      {
        id: "deployment_count",
        accessorKey: "deployment_count",
        meta: { title: t("deployments"), numeric: true },
        header: ({ column }) => <DataTableSortHeader column={column} title={t("deployments")} />,
        size: 120,
        enableSorting: true,
        cell: ({ row }) => row.original.deployment_count,
      },
      {
        id: "spend",
        accessorKey: "spend",
        meta: { title: t("spend") },
        header: ({ column }) => <DataTableSortHeader column={column} title={t("spend")} />,
        size: 180,
        enableSorting: true,
        cell: ({ row }) => (
          <SpendBudgetCell
            spend={row.original.spend}
            maxBudget={row.original.budget?.max_budget}
            budgetDecimals={budgetDecimals(row.original.budget?.max_budget)}
          />
        ),
      },
      {
        id: "budget_duration",
        meta: { title: t("resets") },
        header: t("resets"),
        size: 110,
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {getBudgetDurationLabel(row.original.budget?.budget_duration, locale)}
          </span>
        ),
      },
      {
        id: "actions",
        meta: { className: "text-right", headerClassName: "text-right" },
        header: () => <span className="sr-only">{t("actions")}</span>,
        size: 64,
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <AccessGroupRowActions
              accessGroup={row.original}
              canWrite={canWrite}
              onSetBudget={onSetBudget}
              onClearBudget={onClearBudget}
            />
          </div>
        ),
      },
    ],
    [canWrite, onSetBudget, onClearBudget, t, locale],
  );
};
