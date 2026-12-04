import React from "react";
import { ArrowRight, Info } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { getProxyBaseUrl } from "./networking";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    title: "Route Preview",
    description: "How your requests will be routed",
    basic: "Basic routing:",
    own: "Your endpoint",
    target: "Forwards to",
    withSubpaths: "With subpaths:",
    ownSubpath: "Your endpoint + subpath",
    appendPath: "Any path after {path} will be appended to the target URL",
    subpathHelp:
      "<strong>Not seeing the routing you wanted?</strong> Try enabling - Include Subpaths - above - this allows subroutes like <code>/api/v1/models</code> to be forwarded automatically.",
  },
  "zh-CN": {
    title: "路由预览",
    description: "查看请求的转发方式",
    basic: "基本路由：",
    own: "你的端点",
    target: "转发至",
    withSubpaths: "包含子路径时：",
    ownSubpath: "你的端点与子路径",
    appendPath: "{path} 后的任意路径都会附加到目标 URL",
    subpathHelp:
      "<strong>路由结果不符合预期？</strong> 可以在上方开启「包含子路径」，自动转发 <code>/api/v1/models</code> 等子路径。",
  },
};

interface RoutePreviewProps {
  pathValue: string;
  targetValue: string;
  includeSubpath: boolean;
}

const Endpoint = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 flex-1 rounded-lg border bg-muted/40 p-3">
    <div className="mb-2 text-sm text-muted-foreground">{label}</div>
    <code className="block overflow-x-auto font-mono text-sm text-foreground">{children}</code>
  </div>
);

const RoutePreview: React.FC<RoutePreviewProps> = ({ pathValue, targetValue, includeSubpath }) => {
  const t = useMessages(copy);
  const proxyBaseUrl = getProxyBaseUrl();

  if (!pathValue || !targetValue) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div>
          <h4 className="mb-3 text-base font-semibold">{t("basic")}</h4>
          <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-center">
            <Endpoint label={t("own")}>{`${proxyBaseUrl}${pathValue}`}</Endpoint>
            <ArrowRight className="size-5 shrink-0 self-center text-muted-foreground max-sm:rotate-90" />
            <Endpoint label={t("target")}>{targetValue}</Endpoint>
          </div>
        </div>

        {includeSubpath ? (
          <div>
            <h4 className="mb-3 text-base font-semibold">{t("withSubpaths")}</h4>
            <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-center">
              <Endpoint label={t("ownSubpath")}>
                {`${proxyBaseUrl}${pathValue}`}
                <span className="text-primary">/v1/text-to-image/base/model</span>
              </Endpoint>
              <ArrowRight className="size-5 shrink-0 self-center text-muted-foreground max-sm:rotate-90" />
              <Endpoint label={t("target")}>
                {targetValue}
                <span className="text-primary">/v1/text-to-image/base/model</span>
              </Endpoint>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{t("appendPath", { path: pathValue })}</p>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            <p>
              {t.rich("subpathHelp", {
                strong: (content) => <span className="font-medium">{content}</span>,
                code: (content) => (
                  <code className="rounded-sm bg-primary/10 px-1 py-0.5 font-mono text-xs">{content}</code>
                ),
              })}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default RoutePreview;
