import PriceDataReload from "@/components/price_data_reload";
import React from "react";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { useQueryClient } from "@tanstack/react-query";
import { modelCostMapKeys } from "../../hooks/models/useModelCostMap";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    title: "Price Data Management",
    description: "Manage model pricing data and configure automatic reload schedules",
    reload: "Reload Price Data",
  },
  "zh-CN": {
    title: "价格数据管理",
    description: "管理模型价格数据并配置自动重载计划",
    reload: "重新加载价格数据",
  },
};

const PriceDataManagementTab = () => {
  const t = useMessages(copy);
  const { accessToken } = useAuthorized();
  const queryClient = useQueryClient();

  return (
    <div>
      <div className="p-6">
        <div className="mb-6">
          <h2 className="text-lg font-semibold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <PriceDataReload
          accessToken={accessToken}
          onReloadSuccess={() => {
            queryClient.invalidateQueries({ queryKey: modelCostMapKeys.all });
          }}
          buttonText={t("reload")}
          size="middle"
          type="primary"
          className="w-full"
        />
      </div>
    </div>
  );
};

export default PriceDataManagementTab;
