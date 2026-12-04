"use client";

import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useQueryStates } from "nuqs";
import { useQueryClient } from "@tanstack/react-query";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { useTeams } from "@/app/(dashboard)/hooks/teams/useTeams";
import { useUISettings } from "@/app/(dashboard)/hooks/uiSettings/useUISettings";
import { useUrlTab } from "@/hooks/useUrlTab";
import { all_admin_roles, internalUserRoles } from "@/utils/roles";
import { autoRouterCreationScope, canCreateModels } from "@/utils/modelPermissions";
import BetaBadge from "@/components/BetaBadge";
import DecisionModelsBanner from "@/components/molecules/DecisionModelsBanner";
import ModelInfoView from "@/components/model_info_view";
import TeamInfoView from "@/components/team/TeamInfo";
import { useModelDetailRouting } from "@/app/(dashboard)/models-and-endpoints/detailNavigation";
import { useModelDashboardData } from "@/app/(dashboard)/models-and-endpoints/useModelDashboardData";
import AllModelsPanel from "@/app/(dashboard)/models-and-endpoints/panels/AllModelsPanel";
import AutoRoutersTabPanel from "@/app/(dashboard)/models-and-endpoints/panels/AutoRoutersTabPanel";
import AddModelPanel from "@/app/(dashboard)/models-and-endpoints/panels/AddModelPanel";
import LlmCredentialsPanel from "@/app/(dashboard)/models-and-endpoints/panels/LlmCredentialsPanel";
import PassThroughPanel from "@/app/(dashboard)/models-and-endpoints/panels/PassThroughPanel";
import HealthStatusPanel from "@/app/(dashboard)/models-and-endpoints/panels/HealthStatusPanel";
import ModelRetrySettingsPanel from "@/app/(dashboard)/models-and-endpoints/panels/ModelRetrySettingsPanel";
import ModelGroupAliasPanel from "@/app/(dashboard)/models-and-endpoints/panels/ModelGroupAliasPanel";
import AccessGroupBudgetsPanel from "@/app/(dashboard)/models-and-endpoints/panels/AccessGroupBudgetsPanel";
import PriceDataPanel from "@/app/(dashboard)/models-and-endpoints/panels/PriceDataPanel";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppLocale, useMessages } from "@/i18n/locale";
import { ADD_MODEL_PREFILL_PARAMS } from "./addModelPrefill";

const MODEL_TAB_SLUGS = [
  "llm-credentials",
  "api-key-management",
  "add",
  "auto-routers",
  "pass-through",
  "health",
  "retry-settings",
  "model-group-alias",
  "access-group-budgets",
  "price-data",
] as const;

type ModelTabSlug = (typeof MODEL_TAB_SLUGS)[number];

const BASE_TAB_KEY = "all-models";

const TAB_KEYS = [BASE_TAB_KEY, ...MODEL_TAB_SLUGS] as const;

const modelManagementMessages = {
  en: {
    "llm-credentials": "LLM Credentials",
    "api-key-management": "添加模型（credential）",
    add: "Add Model(api key)",
    "auto-routers": "Auto-Routers",
    "pass-through": "Pass-Through Endpoints",
    health: "Health Status",
    "retry-settings": "Model Retry Settings",
    "model-group-alias": "Model Group Alias",
    "access-group-budgets": "Model Access Group Budgets",
    "price-data": "Price Data Reload",
    title: "Model Management",
    adminDescription: "Add and manage models for the proxy",
    memberDescription: "View your models and manage routers for teams that allow it.",
    deployed: "Deployed Models",
    yours: "Your Models",
    refreshed: "Last Refreshed: {time}",
    refresh: "Refresh models",
  },
  "zh-CN": {
    "llm-credentials": "模型凭据",
    "api-key-management": "添加模型（credential）",
    add: "添加模型（API Key）",
    "auto-routers": "自动路由",
    "pass-through": "透传端点",
    health: "健康状态",
    "retry-settings": "模型重试设置",
    "model-group-alias": "模型组别名",
    "access-group-budgets": "模型访问组预算",
    "price-data": "重新加载价格数据",
    title: "模型管理",
    adminDescription: "添加和管理网关模型",
    memberDescription: "查看你的模型并管理有权限的团队路由。",
    deployed: "已部署模型",
    yours: "你的模型",
    refreshed: "上次刷新：{time}",
    refresh: "刷新模型",
  },
};

const renderPanel = (key: string) => {
  switch (key) {
    case BASE_TAB_KEY:
      return <AllModelsPanel />;
    case "auto-routers":
      return <AutoRoutersTabPanel />;
    case "add":
      return <AddModelPanel />;
    case "api-key-management":
      return <AddModelPanel hideInlineApiKey />;
    case "llm-credentials":
      return <LlmCredentialsPanel />;
    case "pass-through":
      return <PassThroughPanel />;
    case "health":
      return <HealthStatusPanel />;
    case "retry-settings":
      return <ModelRetrySettingsPanel />;
    case "model-group-alias":
      return <ModelGroupAliasPanel />;
    case "access-group-budgets":
      return <AccessGroupBudgetsPanel />;
    case "price-data":
      return <PriceDataPanel />;
    default:
      return null;
  }
};

export default function ModelsAndEndpointsPage() {
  const { locale } = useAppLocale();
  const t = useMessages(modelManagementMessages);
  const { accessToken, userRole, userId: userID, premiumUser, isViewOnly } = useAuthorized();
  const { data: teams } = useTeams();
  const { data: uiSettings } = useUISettings();
  const queryClient = useQueryClient();
  const { modelId, teamId, close } = useModelDetailRouting();
  const { availableModelAccessGroups, allModelsOnProxy } = useModelDashboardData();

  const [requestedTab, setRequestedTab] = useUrlTab(TAB_KEYS, BASE_TAB_KEY);
  const [, setPrefillParams] = useQueryStates(ADD_MODEL_PREFILL_PARAMS);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const isInternalUser = userRole && internalUserRoles.includes(userRole);
  const canCreate = canCreateModels(
    { userRole, userID, isViewOnly },
    {
      teams: teams ?? null,
      disabledForInternalUsers:
        isInternalUser === true && uiSettings?.values?.disable_model_add_for_internal_users === true,
    },
  );
  const isAdmin = all_admin_roles.includes(userRole);
  const canViewAutoRouters =
    autoRouterCreationScope(
      { userRole, userID, isViewOnly },
      { teams: teams ?? null, disabledForInternalUsers: false },
    ) !== "forbidden";

  const visibleSlugs = useMemo<Array<"" | ModelTabSlug>>(
    () => [
      "",
      // effectiveSessionRole reports proxy_admin_viewer as "Admin", so isAdmin alone would show a
      // viewer these write-only panels; only the raw-role isViewOnly separates them. Health Status
      // stays: it is the bucket's one read view, and viewers keep read parity with admins.
      ...(!isViewOnly && (isAdmin || isInternalUser) ? (["llm-credentials"] as const) : []),
      ...(canCreate ? (["api-key-management", "add"] as const) : []),
      ...(isAdmin || canViewAutoRouters ? (["auto-routers"] as const) : []),
      ...(isAdmin && !isViewOnly ? (["pass-through"] as const) : []),
      ...(isAdmin ? (["health"] as const) : []),
      ...(isAdmin && !isViewOnly
        ? (["retry-settings", "model-group-alias", "access-group-budgets", "price-data"] as const)
        : []),
    ],
    [canCreate, canViewAutoRouters, isAdmin, isInternalUser, isViewOnly],
  );

  const visibleKeys: readonly string[] = visibleSlugs.map((slug) => slug || BASE_TAB_KEY);
  const activeKey = visibleKeys.includes(requestedTab) ? requestedTab : BASE_TAB_KEY;

  const handleTabChange = (key: string) => {
    const next = TAB_KEYS.find((tabKey) => tabKey === key);
    if (next === undefined) {
      return;
    }
    setRequestedTab(next);
    void setPrefillParams({ provider: null, litellm_model: null });
  };

  const allModelsLabel = t(isAdmin ? "deployed" : "yours");
  const tabLabel = (slug: "" | ModelTabSlug): React.ReactNode => {
    if (!slug) return allModelsLabel;
    if (slug === "auto-routers" || slug === "access-group-budgets") {
      return (
        <span className="flex items-center gap-2">
          {t(slug)} <BetaBadge />
        </span>
      );
    }
    return t(slug);
  };

  const handleRefreshClick = () => {
    setLastRefreshed(new Date());
    queryClient.invalidateQueries({ queryKey: ["models", "list"] });
  };

  const invalidateModels = () => queryClient.invalidateQueries({ queryKey: ["models", "list"] });

  if (teamId) {
    return (
      <div className="w-full h-full">
        <TeamInfoView
          teamId={teamId}
          onClose={close}
          accessToken={accessToken}
          is_team_admin={userRole === "Admin" && !isViewOnly}
          is_proxy_admin={userRole === "Admin" && !isViewOnly}
          userModels={allModelsOnProxy}
          editTeam={false}
          onUpdate={invalidateModels}
          premiumUser={premiumUser}
        />
      </div>
    );
  }

  return (
    <div className="mx-4">
      <div className="mt-2 flex w-full flex-col gap-2 p-8">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">{t("title")}</h2>
            {isAdmin ? (
              <p className="text-sm text-muted-foreground">{t("adminDescription")}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{t("memberDescription")}</p>
            )}
          </div>
        </div>

        {!isViewOnly && <DecisionModelsBanner />}

        {modelId ? (
          <ModelInfoView
            modelId={modelId}
            onClose={close}
            accessToken={accessToken}
            userID={userID}
            userRole={userRole}
            isViewOnly={isViewOnly}
            onModelUpdate={invalidateModels}
            modelAccessGroups={availableModelAccessGroups}
          />
        ) : (
          <Tabs value={activeKey} onValueChange={handleTabChange}>
            <div className="flex min-w-0 flex-nowrap items-center gap-3 border-b">
              <div className="no-scrollbar scroll-fade-e -mb-1.5 min-w-0 flex-1 overflow-x-auto pb-1.5">
                <TabsList variant="line" className="w-max justify-start">
                  {visibleSlugs.map((slug) => {
                    const key = slug || BASE_TAB_KEY;
                    return (
                      <TabsTrigger key={key} value={key} className="flex-none">
                        {tabLabel(slug)}
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
              </div>
              <div className="flex shrink-0 items-center gap-2 pb-1">
                {lastRefreshed && (
                  <span className="text-xs text-muted-foreground">
                    {t("refreshed", {
                      time: lastRefreshed.toLocaleTimeString(locale === "zh-CN" ? locale : undefined, {
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                    })}
                  </span>
                )}
                <Button variant="ghost" size="icon-sm" onClick={handleRefreshClick} aria-label={t("refresh")}>
                  <RefreshCw />
                </Button>
              </div>
            </div>
            {visibleSlugs.map((slug) => {
              const key = slug || BASE_TAB_KEY;
              return (
                <TabsContent key={key} value={key} className="pt-4">
                  {renderPanel(key)}
                </TabsContent>
              );
            })}
          </Tabs>
        )}
      </div>
    </div>
  );
}
