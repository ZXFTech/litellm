"use client";

import { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { CredentialItem } from "@/components/networking";
import { getProviderLogoAndName } from "@/components/provider_info_helpers";
import { DataTableSortHeader } from "@/components/shared/DataTable";
import { credentialLabel } from "@/components/shared/credentialOptions";
import { IdentityCell, StatusBadge } from "@/components/shared/table_cells";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cva.config";
import { copyToClipboard } from "@/utils/dataUtils";

import { inferAuthMethod } from "./credential_federation";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    federation: "Workload identity federation",
    openActions: "Open credential actions",
    fromConfig: "Defined in config.yaml. Edit the file to change or delete it.",
    edit: "Edit",
    copied: "Credential name copied",
    copy: "Copy credential name",
    delete: "Delete",
    name: "Credential Name",
    provider: "Provider",
    source: "Source",
    config: "Config",
    database: "DB",
    actions: "Actions",
  },
  "zh-CN": {
    federation: "工作负载身份联合",
    openActions: "打开凭据操作菜单",
    fromConfig: "此凭据定义在 config.yaml 中。如需修改或删除，请编辑该文件。",
    edit: "编辑",
    copied: "已复制凭据名称",
    copy: "复制凭据名称",
    delete: "删除",
    name: "凭据名称",
    provider: "供应商",
    source: "来源",
    config: "配置文件",
    database: "数据库",
    actions: "操作",
  },
};

function CredentialProviderCell({ provider, federated }: { provider: string | undefined; federated: boolean }) {
  const t = useMessages(copy);
  if (!provider) {
    return <span className="text-sm text-muted-foreground">-</span>;
  }
  const { displayName, logo } = getProviderLogoAndName(provider);
  return (
    <div className="flex items-center gap-2">
      {logo ? (
        <img
          src={logo}
          alt=""
          className="size-4 shrink-0"
          onError={(event) => {
            (event.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
      ) : null}
      <span className="truncate text-sm">{displayName || provider}</span>
      {federated && <Badge variant="secondary">{t("federation")}</Badge>}
    </div>
  );
}

interface CredentialRowActionsProps {
  credential: CredentialItem;
  onEdit: (credential: CredentialItem) => void;
  onDelete: (credential: CredentialItem) => void;
}

function CredentialRowActions({ credential, onEdit, onDelete }: CredentialRowActionsProps) {
  const t = useMessages(copy);
  const configOwned = credential.source === "config";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("openActions")}
        data-testid={`credential-actions-${credential.credential_name}`}
        className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-muted-foreground")}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {configOwned && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel data-testid="credential-config-owned-hint">{t("fromConfig")}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          data-testid="credential-action-edit"
          disabled={configOwned}
          onClick={() => onEdit(credential)}
        >
          <Pencil />
          {t("edit")}
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="credential-action-copy"
          onClick={() => void copyToClipboard(credential.credential_name, t("copied"))}
        >
          <Copy />
          {t("copy")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          data-testid="credential-action-delete"
          disabled={configOwned}
          onClick={() => onDelete(credential)}
        >
          <Trash2 />
          {t("delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface CredentialsTableColumnsDeps {
  canModifyCredentials: boolean;
  onEdit: (credential: CredentialItem) => void;
  onDelete: (credential: CredentialItem) => void;
}

export const useCredentialsTableColumns = ({
  canModifyCredentials,
  onEdit,
  onDelete,
}: CredentialsTableColumnsDeps): ColumnDef<CredentialItem>[] => {
  const t = useMessages(copy);
  return useMemo(() => {
    const dataColumns: ColumnDef<CredentialItem>[] = [
      {
        id: "credential_name",
        accessorFn: credentialLabel,
        meta: { title: t("name") },
        header: ({ column }) => <DataTableSortHeader column={column} title={t("name")} />,
        size: 260,
        enableSorting: true,
        cell: ({ row }) => (
          <IdentityCell
            title={credentialLabel(row.original)}
            subtitle={row.original.display_name ? row.original.credential_name : undefined}
            className="max-w-72"
            titleClassName="font-medium"
          />
        ),
      },
      {
        id: "provider",
        accessorKey: "credential_info.custom_llm_provider",
        meta: { title: t("provider") },
        header: t("provider"),
        size: 320,
        enableSorting: false,
        cell: ({ row }) => (
          <CredentialProviderCell
            provider={row.original.credential_info?.custom_llm_provider}
            federated={inferAuthMethod(row.original.credential_values) === "federation"}
          />
        ),
      },
      {
        id: "source",
        accessorFn: (row) => row.source ?? "db",
        meta: { title: t("source") },
        header: t("source"),
        size: 140,
        enableSorting: false,
        cell: ({ row }) =>
          row.original.source === "config" ? (
            <StatusBadge tone="neutral" label={t("config")} />
          ) : (
            <StatusBadge tone="info" label={t("database")} />
          ),
      },
    ];

    if (!canModifyCredentials) {
      return dataColumns;
    }

    return [
      ...dataColumns,
      {
        id: "actions",
        meta: { className: "text-right", headerClassName: "text-right" },
        header: () => <span className="sr-only">{t("actions")}</span>,
        size: 64,
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <CredentialRowActions credential={row.original} onEdit={onEdit} onDelete={onDelete} />
          </div>
        ),
      },
    ];
  }, [canModifyCredentials, onEdit, onDelete, t]);
};
