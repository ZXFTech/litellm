import React from "react";
import { useMessages } from "@/i18n/locale";

import { autoRouterCopy } from "./autoRouterCopy";
import { type ComplexityRouterConfigValue, usesLlmClassifier } from "./ComplexityRouterConfig";
import { restrictedBy } from "./TierRestrictions";

const TierConfigIntro: React.FC<{ value: ComplexityRouterConfigValue }> = ({ value }) => {
  const t = useMessages(autoRouterCopy);
  return (
    <div className="mb-4 space-y-2 text-sm text-muted-foreground">
      <p>{t("tierIntro")}</p>
      <p className="text-xs">
        {restrictedBy(value, "displayNames")?.reason ?? t("tierDisplayNames")}
        {!value.custom_tier_set && usesLlmClassifier(value.classifier_type) && t("tierJudgeNames")}
      </p>
    </div>
  );
};

export default TierConfigIntro;
