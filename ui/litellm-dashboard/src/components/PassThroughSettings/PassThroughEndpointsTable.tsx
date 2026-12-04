"use client";

import { Waypoints } from "lucide-react";

import { DataTable } from "@/components/shared/DataTable";

import { usePassThroughEndpointsTableColumns } from "./PassThroughEndpointsTableColumns";
import type { passThroughItem } from "./PassThroughSettings";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    empty: "No pass-through endpoints configured",
    emptyHint: "Add a pass-through endpoint to route custom paths.",
    loading: "Loading pass-through endpoints…",
  },
  "zh-CN": {
    empty: "尚未配置透传端点",
    emptyHint: "添加透传端点以路由自定义路径。",
    loading: "正在加载透传端点…",
  },
};

interface PassThroughEndpointsTableProps {
  endpoints: passThroughItem[];
  isLoading: boolean;
  onEndpointClick: (endpointId: string) => void;
  onDeleteClick: (endpointId: string) => void;
}

function EmptyState() {
  const t = useMessages(copy);
  return (
    <div className="flex flex-col items-center gap-1 py-6">
      <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-muted">
        <Waypoints className="size-5 text-muted-foreground" />
      </div>
      <div className="text-sm font-medium text-foreground">{t("empty")}</div>
      <div className="text-sm text-muted-foreground">{t("emptyHint")}</div>
    </div>
  );
}

export function PassThroughEndpointsTable({
  endpoints,
  isLoading,
  onEndpointClick,
  onDeleteClick,
}: PassThroughEndpointsTableProps) {
  const t = useMessages(copy);
  const columns = usePassThroughEndpointsTableColumns({ onEndpointClick, onDeleteClick });

  return (
    <DataTable
      data={endpoints}
      paginationMode="client"
      columns={columns}
      getRowId={(endpoint, index) => endpoint.id || endpoint.path || String(index)}
      isLoading={isLoading}
      loadingMessage={t("loading")}
      noDataMessage={<EmptyState />}
      size="compact"
    />
  );
}
