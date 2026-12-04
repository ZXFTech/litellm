"use client";

import { ColumnDef } from "@tanstack/react-table";
import { Eye, EyeOff, Info, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import React, { useMemo, useState } from "react";

import { CellTooltip, IdentityCell, StatusBadge } from "@/components/shared/table_cells";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cva.config";

import type { passThroughItem } from "./PassThroughSettings";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    configHint: "This endpoint is defined in the config file and cannot be edited or deleted on the dashboard.",
    hide: "Hide headers",
    show: "Show headers",
    all: "ALL",
    open: "Open endpoint actions",
    edit: "Edit",
    delete: "Delete",
    source: "Source",
    config: "Config",
    database: "DB",
    path: "Path",
    target: "Target",
    methods: "Methods",
    methodsHint: "HTTP methods supported by this endpoint",
    auth: "Authentication",
    authHint: "LiteLLM Virtual Key required to call endpoint",
    yes: "Yes",
    no: "No",
    headers: "Headers",
    actions: "Actions",
  },
  "zh-CN": {
    configHint: "此端点定义在配置文件中，无法在管理界面编辑或删除。",
    hide: "隐藏标头",
    show: "显示标头",
    all: "全部",
    open: "打开端点操作菜单",
    edit: "编辑",
    delete: "删除",
    source: "来源",
    config: "配置文件",
    database: "数据库",
    path: "路径",
    target: "目标",
    methods: "方法",
    methodsHint: "此端点支持的 HTTP 方法",
    auth: "认证",
    authHint: "调用此端点需要 LiteLLM 虚拟密钥",
    yes: "是",
    no: "否",
    headers: "标头",
    actions: "操作",
  },
};

function HeaderWithTooltip({ title, tooltip }: { title: string; tooltip: string }) {
  return (
    <div className="flex items-center gap-1">
      <span>{title}</span>
      <CellTooltip content={tooltip} trigger={<Info className="size-3.5 cursor-help text-muted-foreground" />} />
    </div>
  );
}

function HeadersCell({ value }: { value: object }) {
  const t = useMessages(copy);
  const [showHeaders, setShowHeaders] = useState(false);
  const headerString = JSON.stringify(value);

  return (
    <div className="flex items-center gap-2">
      <span className="block max-w-60 truncate font-mono text-xs">{showHeaders ? headerString : "••••••••"}</span>
      <button
        type="button"
        onClick={() => setShowHeaders(!showHeaders)}
        aria-label={showHeaders ? t("hide") : t("show")}
        className="rounded-sm p-1 hover:bg-muted"
      >
        {showHeaders ? (
          <EyeOff className="size-4 text-muted-foreground" />
        ) : (
          <Eye className="size-4 text-muted-foreground" />
        )}
      </button>
    </div>
  );
}

function MethodsCell({ methods }: { methods: string[] | undefined }) {
  const t = useMessages(copy);
  if (!methods || methods.length === 0) {
    return <Badge variant="secondary">{t("all")}</Badge>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {methods.map((method) => (
        <Badge key={method} variant="outline" className="font-mono text-xs font-normal">
          {method}
        </Badge>
      ))}
    </div>
  );
}

interface EndpointRowActionsProps {
  endpoint: passThroughItem;
  onEndpointClick: (endpointId: string) => void;
  onDeleteClick: (endpointId: string) => void;
}

function EndpointRowActions({ endpoint, onEndpointClick, onDeleteClick }: EndpointRowActionsProps) {
  const t = useMessages(copy);
  const endpointId = endpoint.id;
  const isFromConfig = endpoint.is_from_config ?? false;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("open")}
        data-testid={`endpoint-actions-${endpointId || endpoint.path}`}
        className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-muted-foreground")}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          data-testid="endpoint-action-edit"
          disabled={isFromConfig || !endpointId}
          onClick={() => !isFromConfig && endpointId && onEndpointClick(endpointId)}
        >
          <Pencil />
          {t("edit")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          data-testid="endpoint-action-delete"
          disabled={isFromConfig || !endpointId}
          onClick={() => !isFromConfig && endpointId && onDeleteClick(endpointId)}
        >
          <Trash2 />
          {t("delete")}
        </DropdownMenuItem>
        {isFromConfig && (
          <div data-testid="endpoint-config-hint" className="px-2 py-1.5 text-xs text-muted-foreground">
            {t("configHint")}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface PassThroughEndpointsTableColumnsDeps {
  onEndpointClick: (endpointId: string) => void;
  onDeleteClick: (endpointId: string) => void;
}

export const usePassThroughEndpointsTableColumns = ({
  onEndpointClick,
  onDeleteClick,
}: PassThroughEndpointsTableColumnsDeps): ColumnDef<passThroughItem>[] => {
  const t = useMessages(copy);
  return useMemo<ColumnDef<passThroughItem>[]>(
    () => [
      {
        id: "id",
        accessorKey: "id",
        meta: { title: "ID" },
        header: "ID",
        size: 190,
        enableSorting: false,
        cell: ({ row }) => {
          const endpointId = row.original.id;
          if (!endpointId || row.original.is_from_config) {
            return <span className="font-mono text-xs text-muted-foreground">—</span>;
          }
          return (
            <IdentityCell
              title={endpointId}
              titleClassName="font-mono text-xs font-normal"
              onClick={() => onEndpointClick(endpointId)}
            />
          );
        },
      },
      {
        id: "source",
        meta: { title: t("source"), skeleton: "badge" },
        header: t("source"),
        size: 100,
        enableSorting: false,
        cell: ({ row }) => {
          const isFromConfig = row.original.is_from_config ?? false;
          return (
            <StatusBadge tone={isFromConfig ? "neutral" : "info"} label={isFromConfig ? t("config") : t("database")} />
          );
        },
      },
      {
        id: "path",
        accessorKey: "path",
        meta: { title: t("path") },
        header: t("path"),
        size: 200,
        enableSorting: false,
        cell: ({ row }) => (
          <span className="block max-w-60 truncate text-sm font-medium" title={row.original.path}>
            {row.original.path}
          </span>
        ),
      },
      {
        id: "target",
        accessorKey: "target",
        meta: { title: t("target") },
        header: t("target"),
        size: 240,
        enableSorting: false,
        cell: ({ row }) => (
          <span className="block max-w-72 truncate text-sm" title={row.original.target}>
            {row.original.target}
          </span>
        ),
      },
      {
        id: "methods",
        meta: { title: t("methods"), skeleton: "chips" },
        header: () => <HeaderWithTooltip title={t("methods")} tooltip={t("methodsHint")} />,
        size: 150,
        enableSorting: false,
        cell: ({ row }) => <MethodsCell methods={row.original.methods} />,
      },
      {
        id: "auth",
        accessorKey: "auth",
        meta: { title: t("auth"), skeleton: "badge" },
        header: () => <HeaderWithTooltip title={t("auth")} tooltip={t("authHint")} />,
        size: 140,
        enableSorting: false,
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.auth ? "success" : "neutral"}
            label={row.original.auth ? t("yes") : t("no")}
          />
        ),
      },
      {
        id: "headers",
        meta: { title: t("headers") },
        header: t("headers"),
        size: 180,
        enableSorting: false,
        cell: ({ row }) => <HeadersCell value={row.original.headers || {}} />,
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
            <EndpointRowActions
              endpoint={row.original}
              onEndpointClick={onEndpointClick}
              onDeleteClick={onDeleteClick}
            />
          </div>
        ),
      },
    ],
    [onEndpointClick, onDeleteClick, t],
  );
};
