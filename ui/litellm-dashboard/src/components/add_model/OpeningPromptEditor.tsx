import { useAppLocale, useMessages } from "@/i18n/locale";
import { routerPromptMessages } from "./routerPromptMessages";
import React, { useEffect, useState } from "react";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { getAutoRouterAssembledPromptCall } from "@/components/networking";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { TierRow, tierDefinitionsFromRows } from "./tier_rows";
import {
  CLASSIFICATION_RUBRIC_DESCRIPTIONS,
  ClassificationRubric,
  ComplexityTierLabels,
} from "./ComplexityRouterConfig";

export type OpeningPromptTierSource =
  | { kind: "custom"; tierRows: readonly TierRow[] }
  | {
      kind: "builtIn";
      tierLabels?: ComplexityTierLabels;
      classificationRubric: ClassificationRubric;
      rubricRestriction?: string;
    };

/**
 * Everything the dialog can change, emitted together. The rubric rides the same payload as the two
 * text sections because the parent rebuilds its whole config value from one spread: two callbacks
 * fired in one tick would each start from the same stale value, so the second would drop the first.
 */
export interface OpeningPromptSelection {
  classificationPrompt: string | undefined;
  classificationExamples: string | undefined;
  classificationRubric?: ClassificationRubric;
}

interface OpeningPromptEditorProps {
  classificationPrompt: string | undefined;
  classificationExamples: string | undefined;
  onChange: (value: OpeningPromptSelection) => void;
  tierSource: OpeningPromptTierSource;
  contextWindowSize: number;
}

const CUSTOM_PLACEHOLDER = `Classify the request into exactly one tier for a payments engineering team.

Weigh what the request actually asks for, not how it is worded.`;

const BUILT_IN_PLACEHOLDER = `Classify the complexity of a user request into exactly one tier.

Judge the intellectual difficulty of answering correctly, not how short, long, or technical-sounding the request is.`;

const CHINESE_RUBRICS: typeof CLASSIFICATION_RUBRIC_DESCRIPTIONS = {
  legacy: {
    label: "旧版（未校准）",
    description:
      "加入校准示例前的分类标准，不含示范用例。早期路由器使用此标准，以保持层级判断和费用行为。常规工程请求可能较多落到成本最高的层级。",
  },
  agentic: {
    label: "智能体",
    description:
      "将常规安装、构建、多文件编辑和标准调试归为中等层级，以减少常规工程任务被分配到成本最高的层级。适用于智能体、终端、编程助手或混合流量。",
  },
  chat: {
    label: "对话",
    description: "移除工程示例，适用于只处理对话请求的路由器。",
  },
  business: {
    label: "业务",
    description:
      "使用业务和销售示例及对应层级定义。常规撰写和总结归为中等，数据分析归为复杂，只有需要权衡冲突目标的决策归为推理。适用于销售、客户支持和市场拓展。",
  },
};

const OpeningPromptEditor: React.FC<OpeningPromptEditorProps> = ({
  classificationPrompt,
  classificationExamples,
  onChange,
  tierSource,
  contextWindowSize,
}) => {
  const t = useMessages(routerPromptMessages);
  const { locale } = useAppLocale();
  const rubrics = locale === "en" ? CLASSIFICATION_RUBRIC_DESCRIPTIONS : CHINESE_RUBRICS;
  const { accessToken } = useAuthorized();
  const [isOpen, setIsOpen] = useState(false);
  const [instructionDraft, setInstructionDraft] = useState("");
  const [exampleDraft, setExampleDraft] = useState("");
  const [rubricDraft, setRubricDraft] = useState<ClassificationRubric | undefined>(undefined);
  const [preview, setPreview] = useState<
    { status: "loading" } | { status: "error" } | { status: "ready"; text: string }
  >({ status: "loading" });
  const isOverridden = Boolean(classificationPrompt?.trim() || classificationExamples?.trim());
  const customTiers = tierSource.kind === "custom";
  const description = customTiers
    ? t(isOverridden ? "customOverridden" : "customDefault")
    : t(isOverridden ? "builtInOverridden" : "builtInDefault");

  // Depended on individually rather than through tierSource, whose object identity a parent render
  // rebuilds every time: the effect writes state, so an identity dep would refetch on its own write.
  const tierRows = tierSource.kind === "custom" ? tierSource.tierRows : undefined;
  const tierLabels = tierSource.kind === "builtIn" ? tierSource.tierLabels : undefined;
  const savedRubric = tierSource.kind === "builtIn" ? tierSource.classificationRubric : undefined;
  // The dialog previews the rubric being considered, so the picker edits a draft the same way the two
  // text sections do. Writing straight through would survive Cancel and change the live classifier.
  const classificationRubric = isOpen ? rubricDraft ?? savedRubric : savedRubric;
  const rubricSummary = savedRubric === undefined ? null : rubrics[savedRubric];
  // The trigger names what is saved; the dialog describes what is being previewed, so the two read
  // from different rubrics while a pick is still a draft.
  const draftRubricSummary = classificationRubric === undefined ? null : rubrics[classificationRubric];

  useEffect(() => {
    if (!isOpen || !accessToken) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const text = await getAutoRouterAssembledPromptCall(
          accessToken,
          contextWindowSize,
          tierRows ? { tierDefinitions: tierDefinitionsFromRows(tierRows) } : { tierLabels, classificationRubric },
          { classificationPrompt: instructionDraft, classificationExamples: exampleDraft },
        );
        if (!stale) setPreview({ status: "ready", text });
      } catch {
        if (!stale) setPreview({ status: "error" });
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    accessToken,
    contextWindowSize,
    tierRows,
    tierLabels,
    classificationRubric,
    instructionDraft,
    exampleDraft,
  ]);

  const openEditor = () => {
    setInstructionDraft(classificationPrompt ?? "");
    setExampleDraft(classificationExamples ?? "");
    setRubricDraft(savedRubric);
    setPreview({ status: "loading" });
    setIsOpen(true);
  };

  const handleSave = () => {
    onChange({
      ...(savedRubric !== undefined && { classificationRubric: rubricDraft ?? savedRubric }),
      classificationPrompt: instructionDraft.trim() || undefined,
      classificationExamples: exampleDraft.trim() || undefined,
    });
    setIsOpen(false);
  };

  return (
    <div>
      {rubricSummary && (
        <p className="mb-1 text-xs text-muted-foreground">
          {t(isOverridden ? "withCustomOpening" : "withRubric", { rubric: rubricSummary.label })}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={openEditor}>
          {t(isOverridden ? "editPrompt" : "customizePrompt")}
        </Button>
        {isOverridden && (
          <Button
            type="button"
            size="sm"
            variant="link"
            onClick={() =>
              onChange({
                ...(savedRubric !== undefined && { classificationRubric: savedRubric }),
                classificationPrompt: undefined,
                classificationExamples: undefined,
              })
            }
          >
            {t("reset")}
          </Button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{t("classifierPrompt")}</DialogTitle>
          </DialogHeader>

          {tierSource.kind === "builtIn" && (
            <div>
              <label className="text-sm font-medium" htmlFor="base-classification-rubric">
                {t("baseRubric")}
              </label>
              <Select
                items={Object.entries(rubrics).map(([rubric, description]) => ({
                  value: rubric,
                  label: description.label,
                }))}
                value={classificationRubric ?? tierSource.classificationRubric}
                onValueChange={(rubric: ClassificationRubric | null) => rubric && setRubricDraft(rubric)}
                disabled={Boolean(tierSource.rubricRestriction)}
              >
                <SelectTrigger id="base-classification-rubric" aria-label={t("baseRubric")} className="mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  align="start"
                  data-testid="base-rubric-menu"
                  style={{ width: "24rem", maxWidth: "calc(100vw - 2rem)" }}
                >
                  {Object.entries(rubrics).map(([rubric, description]) => (
                    <SelectItem key={rubric} value={rubric}>
                      {description.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                {tierSource.rubricRestriction ?? draftRubricSummary?.description}
              </p>
            </div>
          )}

          <p className="text-sm text-muted-foreground">{t(customTiers ? "customExplainer" : "builtInExplainer")}</p>

          <div className="mt-3 space-y-4">
            <div>
              <label className="text-sm font-medium" htmlFor="classification-instructions">
                {t("classificationInstructions")}
              </label>
              <p className="mt-1 text-xs text-muted-foreground">{t("classificationHelp")}</p>
              <Textarea
                id="classification-instructions"
                value={instructionDraft}
                onChange={(e) => setInstructionDraft(e.target.value)}
                rows={5}
                placeholder={customTiers ? CUSTOM_PLACEHOLDER : BUILT_IN_PLACEHOLDER}
                aria-label={t("classificationInstructions")}
                className="mt-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-sm font-medium" htmlFor="calibration-examples">
                {t("calibrationExamples")}
              </label>
              <p className="mt-1 text-xs text-muted-foreground">{t("calibrationHelp")}</p>
              <Textarea
                id="calibration-examples"
                value={exampleDraft}
                onChange={(e) => setExampleDraft(e.target.value)}
                rows={6}
                placeholder={'- "what is the capital of France?" -> SIMPLE'}
                aria-label={t("calibrationExamples")}
                className="mt-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="mt-3">
            <p className="text-xs font-medium">{t("routerSends")}</p>
            {preview.status === "loading" && (
              <p className="mt-1 text-xs text-muted-foreground">{t("loadingAssembled")}</p>
            )}
            {preview.status === "error" && <p className="mt-1 text-xs text-muted-foreground">{t("assembledFailed")}</p>}
            {preview.status === "ready" && (
              <pre
                aria-label={t("assembledPrompt")}
                className="mt-1 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap text-muted-foreground"
              >
                {preview.text}
              </pre>
            )}
          </div>

          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" onClick={handleSave}>
              {t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OpeningPromptEditor;
