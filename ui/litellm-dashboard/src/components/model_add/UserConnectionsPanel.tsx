"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { userConnectionsKeys, useUserConnections } from "@/app/(dashboard)/hooks/credentials/useUserConnections";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { userConnectionDeleteCall, UserProviderConnection } from "@/components/networking";
import { Providers } from "@/components/provider_info_helpers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/lib/toast";

import GithubCopilotConnectModal from "./GithubCopilotConnectModal";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    disconnected: "GitHub Copilot disconnected",
    disconnectError: "Failed to disconnect GitHub Copilot",
    title: "Your connections",
    description:
      "Credentials that use your own account. Connect once, and your requests to models on that credential use your own access.",
    credential: "Credential",
    provider: "Provider",
    status: "Status",
    actions: "Actions",
    loading: "Loading connections...",
    loadError: "Could not load your connections.",
    retry: "Retry",
    empty: "No credentials need a personal connection.",
    connected: "Connected as @{user}",
    notConnected: "Not connected",
    disconnect: "Disconnect",
    connect: "Connect",
  },
  "zh-CN": {
    disconnected: "GitHub Copilot 已断开连接",
    disconnectError: "无法断开 GitHub Copilot",
    title: "个人连接",
    description: "连接个人账户后，通过这些凭据访问模型时将使用你的账户权限。",
    credential: "凭据",
    provider: "供应商",
    status: "状态",
    actions: "操作",
    loading: "正在加载连接…",
    loadError: "无法加载个人连接。",
    retry: "重试",
    empty: "没有需要连接个人账户的凭据。",
    connected: "已连接账户 @{user}",
    notConnected: "未连接",
    disconnect: "断开连接",
    connect: "连接",
  },
};

const providerLabel = (provider: string): string =>
  Providers[provider.toUpperCase() as keyof typeof Providers] ??
  Object.entries(Providers).find(([key]) => key.toLowerCase() === provider.toLowerCase())?.[1] ??
  provider;

export default function UserConnectionsPanel() {
  const t = useMessages(copy);
  const { accessToken } = useAuthorized();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useUserConnections();
  const [connectingCredential, setConnectingCredential] = useState<string | null>(null);
  const connections: readonly UserProviderConnection[] = data?.connections ?? [];
  const showEmpty = !isLoading && !isError && connections.length === 0;

  const refreshConnections = useCallback(
    () => queryClient.invalidateQueries({ queryKey: userConnectionsKeys.all }),
    [queryClient],
  );

  const disconnect = async (credentialName: string) => {
    if (!accessToken) {
      return;
    }
    try {
      await userConnectionDeleteCall(accessToken, credentialName);
      toast.success(t("disconnected"));
      setConnectingCredential(null);
      await refreshConnections();
    } catch (error) {
      toast.error(t("disconnectError"));
    }
  };

  return (
    <section className="mx-auto flex w-full flex-col gap-3 p-2">
      <div>
        <h3 className="text-base font-semibold">{t("title")}</h3>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("credential")}</TableHead>
            <TableHead>{t("provider")}</TableHead>
            <TableHead>{t("status")}</TableHead>
            <TableHead className="text-right">{t("actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading && (
            <TableRow>
              <TableCell colSpan={4} className="text-sm text-muted-foreground">
                {t("loading")}
              </TableCell>
            </TableRow>
          )}
          {isError && (
            <TableRow>
              <TableCell colSpan={4} className="text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{t("loadError")}</span>
                  <Button variant="outline" size="sm" onClick={() => refetch()}>
                    {t("retry")}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          )}
          {showEmpty && (
            <TableRow>
              <TableCell colSpan={4} className="text-sm text-muted-foreground">
                {t("empty")}
              </TableCell>
            </TableRow>
          )}
          {connections.map((connection) => (
            <TableRow key={connection.credential_name}>
              <TableCell>{connection.credential_name}</TableCell>
              <TableCell>{providerLabel(connection.provider)}</TableCell>
              <TableCell>
                {connection.connected ? (
                  <Badge>{t("connected", { user: connection.github_login ?? "" })}</Badge>
                ) : (
                  <Badge variant="outline">{t("notConnected")}</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">
                {connection.connected ? (
                  <Button variant="outline" size="sm" onClick={() => disconnect(connection.credential_name)}>
                    {t("disconnect")}
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setConnectingCredential(connection.credential_name)}>
                    {t("connect")}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {connectingCredential !== null && (
        <GithubCopilotConnectModal
          credentialName={connectingCredential}
          onClose={() => setConnectingCredential(null)}
          onConnected={refreshConnections}
          onDisconnect={() => disconnect(connectingCredential)}
        />
      )}
    </section>
  );
}
