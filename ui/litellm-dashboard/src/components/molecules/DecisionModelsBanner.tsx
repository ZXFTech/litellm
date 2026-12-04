import React, { useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";

import { DECISIONS_DOCS_URL, DECISIONS_PROVIDERS_DOCS_URL, SYSTEM_ONE_PLAYGROUND_ROUTE } from "@/lib/decisionModels";
import { uiHref } from "@/utils/uiHref";
import { useMessages } from "@/i18n/locale";

import { Button } from "@/components/ui/button";

const STORAGE_KEY = "hideDecisionModelsBanner";

const messages = {
  en: {
    title: "Decision models are now supported",
    description:
      "Call them at <code>{decisions}</code> or <code>{systemOne}</code>, or try them in the Decisions playground.",
    docs: "How to call them",
    providers: "Supported providers",
    tryModels: "Try decision models",
    dismiss: "Dismiss banner",
  },
  "zh-CN": {
    title: "已支持决策模型",
    description: "通过 <code>{decisions}</code> 或 <code>{systemOne}</code> 调用，也可在决策试验台中试用。",
    docs: "调用方法",
    providers: "支持的供应商",
    tryModels: "试用决策模型",
    dismiss: "关闭横幅",
  },
};

const DecisionModelsBanner: React.FC = () => {
  const t = useMessages(messages);
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem(STORAGE_KEY) === "true";
    }
    return false;
  });

  if (dismissed) {
    return null;
  }

  return (
    <div className="mb-4 flex items-center gap-4 rounded-lg border bg-muted/40 px-4 py-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-full border bg-background">
        <Sparkles className="size-4 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <h4 className="m-0 text-sm font-semibold text-foreground">{t("title")}</h4>
        <p className="m-0 mt-0.5 text-xs text-muted-foreground">
          {t.rich("description", {
            decisions: "/v1/decisions",
            systemOne: "/v1/systemone",
            code: (content) => <code>{content}</code>,
          })}{" "}
          <a href={DECISIONS_DOCS_URL} target="_blank" rel="noopener noreferrer" className="underline">
            {t("docs")}
          </a>
        </p>
      </div>
      <Button
        variant="outline"
        className="shrink-0"
        nativeButton={false}
        role="link"
        render={<a href={DECISIONS_PROVIDERS_DOCS_URL} target="_blank" rel="noopener noreferrer" />}
      >
        {t("providers")}
      </Button>
      <Button
        className="shrink-0"
        nativeButton={false}
        role="link"
        render={<a href={uiHref(SYSTEM_ONE_PLAYGROUND_ROUTE)} />}
      >
        {t("tryModels")}
        <ArrowRight />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => {
          setDismissed(true);
          localStorage.setItem(STORAGE_KEY, "true");
        }}
        className="shrink-0"
        aria-label={t("dismiss")}
      >
        <X />
      </Button>
    </div>
  );
};

export default DecisionModelsBanner;
