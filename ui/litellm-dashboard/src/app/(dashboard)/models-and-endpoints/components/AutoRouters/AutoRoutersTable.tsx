"use client";

import { SortingState } from "@tanstack/react-table";

import { DataTable } from "@/components/shared/DataTable";
import { AutoRouterIcon } from "@/components/shared/table_cells";

import { useAutoRoutersTableColumns } from "./AutoRoutersTableColumns";
import { AutoRouterRow } from "./autoRouterRows";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    empty: "No auto routers yet",
    createHint: "Create an auto router to pick the right model per request instead of pinning one.",
    viewHint: "An auto router picks the right model per request instead of pinning one.",
    loading: "Loading auto routers…",
  },
  "zh-CN": {
    empty: "尚未配置自动路由器",
    createHint: "创建自动路由器，为每个请求选择合适的模型。",
    viewHint: "自动路由器为每个请求选择合适的模型。",
    loading: "正在加载自动路由器…",
  },
};

interface AutoRoutersTableProps {
  routers: AutoRouterRow[];
  isLoading: boolean;
  canModify: boolean;
  onRouterClick: (row: AutoRouterRow) => void;
  onDeleteClick: (row: AutoRouterRow) => void;
}

const PAGE_SIZE_OPTIONS = [10, 25, 50];

const DEFAULT_SORTING: SortingState = [
  { id: "createdAt", desc: true },
  { id: "name", desc: false },
];

function EmptyState({ canModify }: { canModify: boolean }) {
  const t = useMessages(copy);
  return (
    <div className="flex flex-col items-center gap-1 py-6">
      <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-muted">
        <AutoRouterIcon size={20} className="text-muted-foreground" />
      </div>
      <div className="text-sm font-medium text-foreground">{t("empty")}</div>
      <div className="text-sm text-muted-foreground">{canModify ? t("createHint") : t("viewHint")}</div>
    </div>
  );
}

export function AutoRoutersTable({
  routers,
  isLoading,
  canModify,
  onRouterClick,
  onDeleteClick,
}: AutoRoutersTableProps) {
  const t = useMessages(copy);
  const columns = useAutoRoutersTableColumns({ canModify, onRouterClick, onDeleteClick });

  return (
    <DataTable
      data={routers}
      columns={columns}
      getRowId={(router) => router.id}
      sortingMode="client"
      defaultSorting={DEFAULT_SORTING}
      paginationMode="client"
      pageSizeOptions={PAGE_SIZE_OPTIONS}
      isLoading={isLoading}
      loadingMessage={t("loading")}
      noDataMessage={<EmptyState canModify={canModify} />}
      size="compact"
    />
  );
}
