"use client";

import { SortingState } from "@tanstack/react-table";
import { Inbox } from "lucide-react";
import React, { useState } from "react";

import DeleteResourceModal from "@/components/common_components/DeleteResourceModal";
import { DataTable } from "@/components/shared/DataTable";
import { toast } from "@/lib/toast";
import { isProxyAdminRole } from "@/utils/roles";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { ModelAccessGroup, useModelAccessGroups } from "@/app/(dashboard)/hooks/modelAccessGroups/useModelAccessGroups";
import { useDeleteModelAccessGroupBudget } from "@/app/(dashboard)/hooks/modelAccessGroups/useDeleteModelAccessGroupBudget";
import {
  SetModelAccessGroupBudgetParams,
  useSetModelAccessGroupBudget,
} from "@/app/(dashboard)/hooks/modelAccessGroups/useSetModelAccessGroupBudget";
import AccessGroupBudgetModal from "@/app/(dashboard)/models-and-endpoints/components/AccessGroupBudgetModal";
import { useAccessGroupBudgetColumns } from "@/app/(dashboard)/models-and-endpoints/components/AccessGroupBudgetColumns";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    empty: "No model access groups yet",
    emptyHint: "Put a deployment in an access group from its model settings, then give the group a shared budget here.",
    saved: 'Budget saved for "{group}"',
    cleared: 'Budget cleared for "{group}"',
    description:
      "A model access group can carry one budget that every key granted the group by name draws from together. Keys that reach the group's models through a wildcard or all-proxy-models are not charged against it.",
    loading: "Loading model access groups…",
    clear: "Clear Budget",
    clearConfirm:
      "Are you sure you want to clear this access group's budget? The recorded shared spend is cleared with it, and the group's models stay available.",
    group: "Access Group",
    maxBudget: "Max Budget",
  },
  "zh-CN": {
    empty: "尚未配置模型访问组",
    emptyHint: "在模型设置中将部署加入访问组，然后在此为该组设置共享预算。",
    saved: "已保存“{group}”的预算",
    cleared: "已清除“{group}”的预算",
    description:
      "按名称获准访问同一模型访问组的所有密钥共用一份预算。通过通配符或 all-proxy-models 访问该组模型的密钥不计入此预算。",
    loading: "正在加载模型访问组…",
    clear: "清除预算",
    clearConfirm: "确定清除此访问组的预算吗？已记录的共享支出会一并清除，组内模型仍可使用。",
    group: "访问组",
    maxBudget: "最高预算",
  },
};

const DEFAULT_SORTING: SortingState = [{ id: "access_group", desc: false }];

function EmptyState() {
  const t = useMessages(copy);
  return (
    <div className="flex flex-col items-center gap-1 py-6">
      <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-muted">
        <Inbox className="size-5 text-muted-foreground" />
      </div>
      <div className="text-sm font-medium text-foreground">{t("empty")}</div>
      <div className="text-sm text-muted-foreground">{t("emptyHint")}</div>
    </div>
  );
}

export default function AccessGroupBudgetsPanel() {
  const t = useMessages(copy);
  const { userRole } = useAuthorized();
  const { data: accessGroups, isLoading } = useModelAccessGroups();
  const setBudget = useSetModelAccessGroupBudget();
  const clearBudget = useDeleteModelAccessGroupBudget();

  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORTING);
  const [editing, setEditing] = useState<ModelAccessGroup | null>(null);
  const [clearing, setClearing] = useState<ModelAccessGroup | null>(null);

  const canWrite = isProxyAdminRole(userRole ?? "");
  const columns = useAccessGroupBudgetColumns({ canWrite, onSetBudget: setEditing, onClearBudget: setClearing });

  const handleSubmit = (params: SetModelAccessGroupBudgetParams) => {
    if (!editing) return;
    const accessGroup = editing.access_group;
    setBudget.mutate(
      { accessGroup, params },
      {
        onSuccess: () => {
          toast.success(t("saved", { group: accessGroup }));
          setEditing(null);
        },
      },
    );
  };

  const handleConfirmClear = () => {
    if (!clearing) return;
    const accessGroup = clearing.access_group;
    clearBudget.mutate(accessGroup, {
      onSuccess: () => {
        toast.success(t("cleared", { group: accessGroup }));
        setClearing(null);
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("description")}</p>

      <DataTable
        data={accessGroups ?? []}
        paginationMode="client"
        columns={columns}
        getRowId={(group) => group.access_group}
        sortingMode="client"
        sorting={sorting}
        onSortingChange={setSorting}
        isLoading={isLoading}
        loadingMessage={t("loading")}
        noDataMessage={<EmptyState />}
        size="compact"
      />

      <AccessGroupBudgetModal
        accessGroup={editing}
        isSaving={setBudget.isPending}
        onCancel={() => setEditing(null)}
        onSubmit={handleSubmit}
      />

      <DeleteResourceModal
        isOpen={clearing !== null}
        title={t("clear")}
        message={t("clearConfirm")}
        resourceInformationTitle={t("group")}
        resourceInformation={[
          { label: t("group"), value: clearing?.access_group ?? null, code: true },
          { label: t("maxBudget"), value: clearing?.budget?.max_budget?.toString() ?? null },
        ]}
        onCancel={() => setClearing(null)}
        onOk={handleConfirmClear}
        confirmLoading={clearBudget.isPending}
      />
    </div>
  );
}
