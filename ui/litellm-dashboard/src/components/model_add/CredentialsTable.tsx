"use client";

import { SortingState } from "@tanstack/react-table";
import { KeyRound } from "lucide-react";
import React, { useState } from "react";

import { CredentialItem } from "@/components/networking";
import { DataTable } from "@/components/shared/DataTable";

import { useCredentialsTableColumns } from "./CredentialsTableColumns";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    emptyTitle: "No credentials configured",
    emptyMessage: "Add a credential to connect an AI provider.",
    loading: "Loading credentials…",
  },
  "zh-CN": {
    emptyTitle: "尚未配置凭据",
    emptyMessage: "添加凭据以连接 AI 供应商。",
    loading: "正在加载凭据…",
  },
};

interface CredentialsTableProps {
  credentials: CredentialItem[];
  canModifyCredentials: boolean;
  onEdit: (credential: CredentialItem) => void;
  onDelete: (credential: CredentialItem) => void;
  isLoading?: boolean;
}

const DEFAULT_SORTING: SortingState = [{ id: "credential_name", desc: false }];

function EmptyState() {
  const t = useMessages(copy);
  return (
    <div className="flex flex-col items-center gap-1 py-6">
      <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-muted">
        <KeyRound className="size-5 text-muted-foreground" />
      </div>
      <div className="text-sm font-medium text-foreground">{t("emptyTitle")}</div>
      <div className="text-sm text-muted-foreground">{t("emptyMessage")}</div>
    </div>
  );
}

const CredentialsTable: React.FC<CredentialsTableProps> = ({
  credentials,
  canModifyCredentials,
  onEdit,
  onDelete,
  isLoading = false,
}) => {
  const t = useMessages(copy);
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORTING);

  const columns = useCredentialsTableColumns({ canModifyCredentials, onEdit, onDelete });

  return (
    <DataTable
      data={credentials}
      paginationMode="client"
      columns={columns}
      getRowId={(credential, index) => credential.credential_name || String(index)}
      sortingMode="client"
      sorting={sorting}
      onSortingChange={setSorting}
      isLoading={isLoading}
      loadingMessage={t("loading")}
      noDataMessage={<EmptyState />}
      size="compact"
    />
  );
};

export default CredentialsTable;
