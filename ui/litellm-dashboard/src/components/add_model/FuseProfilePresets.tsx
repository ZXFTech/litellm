import React from "react";
import { $api } from "@/lib/http/api";
import { SearchSelect } from "@/components/shared/SearchSelect";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  fuseProfileFields,
  selectFuseProfile,
  type FuseProfileField,
  type FuseSettings,
} from "./forecast_classifier_config";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    efficient: "Efficient solver profile",
    capable: "Capable solver profile",
    harness: "Harness and budget",
    pending: "Saved preset remains active until replacement text is entered",
    customActive: "Custom text overrides preset",
    preset: "Preset",
    harnessHint: "Tools, execution environment, verification, and budget available to each solver",
    solverHint: "Describe this solver's strengths, limitations, and settings",
    title: "{profile} preset",
    custom: "Custom",
    keepAria: "Keep saved {profile} preset",
    keep: "Keep saved preset",
    catalog: "Catalog version: {version}",
    model: "Model: {model}",
    source: "Source {index}",
    previewFailure: "Preset preview unavailable. The saved reference is preserved",
    description:
      "Choose profiles that match every deployment in each solver group and its actual settings. Profile selection is independent of routing model names. Presets describe the solvers and runtime; they do not set a quality gap or calibration. Validate those separately for your workload, judge, and exact profile versions.",
    loading: "Loading profile presets. Custom editing is available",
    loadError: "Profile presets could not be loaded. Saved references are preserved and Custom editing is available",
  },
  "zh-CN": {
    efficient: "高效求解模型简介",
    capable: "高能力求解模型简介",
    harness: "执行环境和预算",
    pending: "输入替换文本前，已保存的预设仍然生效",
    customActive: "自定义文本覆盖预设",
    preset: "预设",
    harnessHint: "各求解模型可用的工具、执行环境、验证方式和预算",
    solverHint: "描述此求解模型的优势、限制和设置",
    title: "{profile}预设",
    custom: "自定义",
    keepAria: "保留已保存的{profile}预设",
    keep: "保留已保存的预设",
    catalog: "目录版本：{version}",
    model: "模型：{model}",
    source: "来源 {index}",
    previewFailure: "无法预览预设，已保存的引用仍会保留",
    description:
      "选择与各求解组中所有部署及实际设置一致的简介。简介选择独立于路由模型名称。预设描述求解模型和运行环境。质量差距和校准需要针对实际任务、评估模型和具体预设版本分别验证。",
    loading: "正在加载简介预设，你仍可编辑自定义文本",
    loadError: "无法加载简介预设。已保存的引用仍会保留，你也可以编辑自定义文本",
  },
};

const catalogQueryOptions = {
  staleTime: Infinity,
  gcTime: Infinity,
  retry: false,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

const profileLabelKeys = {
  efficient_profile: "efficient",
  capable_profile: "capable",
  harness: "harness",
} as const satisfies Readonly<Record<FuseProfileField, string>>;

type FusePresetEntry = {
  id: string;
  label: string;
  text: string;
  sources: readonly string[];
  model?: string;
};

type FieldProps = {
  id: string;
  field: FuseProfileField;
  value: FuseSettings;
  onChange: (value: FuseSettings) => void;
  presets: readonly FusePresetEntry[] | undefined;
  catalogVersion: string | undefined;
  customWithoutPreview: ReadonlySet<FuseProfileField>;
  setCustomWithoutPreview: React.Dispatch<React.SetStateAction<ReadonlySet<FuseProfileField>>>;
};

function FuseProfilePresetField({
  id,
  field,
  value,
  onChange,
  presets,
  catalogVersion,
  customWithoutPreview,
  setCustomWithoutPreview,
}: FieldProps) {
  const t = useMessages(copy);
  const label = t(profileLabelKeys[field]);
  const presetId = value[`${field}_preset`];
  const preset = presets?.find((entry) => entry.id === presetId);
  const awaitingCustomText = customWithoutPreview.has(field) && value[field] == null && presetId != null;
  const custom = value[field] != null || presetId == null || awaitingCustomText;
  const effectiveText = value[field] ?? preset?.text ?? "";
  const selectionLabel = awaitingCustomText ? t("pending") : custom ? t("customActive") : t("preset");
  const chooseProfile = (selected: string | null) => {
    if (!selected) return;
    const missingPreview = presetId != null && preset == null && value[field] == null;
    if (selected === "custom" && missingPreview) {
      setCustomWithoutPreview((fields) => new Set([...fields, field]));
      return;
    }
    setCustomWithoutPreview((fields) => new Set([...fields].filter((entry) => entry !== field)));
    onChange(selectFuseProfile(value, field, selected === "custom" ? undefined : selected, effectiveText));
  };
  const editProfile = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (customWithoutPreview.has(field) && event.target.value.trim().length > 0) {
      setCustomWithoutPreview((fields) => new Set([...fields].filter((entry) => entry !== field)));
      onChange(selectFuseProfile(value, field, undefined, event.target.value));
      return;
    }
    onChange({ ...value, [field]: event.target.value });
  };
  const keepSavedPreset = () => {
    if (presetId == null) return;
    setCustomWithoutPreview((fields) => new Set([...fields].filter((entry) => entry !== field)));
    onChange(selectFuseProfile(value, field, presetId, ""));
  };
  const placeholder = field === "harness" ? t("harnessHint") : t("solverHint");

  return (
    <div className="space-y-2 min-w-0">
      <Label htmlFor={`${id}-${field}-preset`}>{t("title", { profile: label })}</Label>
      <SearchSelect
        inputId={`${id}-${field}-preset`}
        aria-label={t("title", { profile: label })}
        value={custom ? "custom" : presetId}
        allowClear={false}
        options={[
          { value: "custom", label: t("custom") },
          ...(presets ?? []).map((entry) => ({ value: entry.id, label: entry.label, sublabel: entry.id })),
        ]}
        onValueChange={chooseProfile}
      />
      <Textarea
        aria-label={label}
        value={effectiveText}
        readOnly={!custom}
        maxLength={4000}
        rows={4}
        placeholder={placeholder}
        onChange={editProfile}
      />
      {customWithoutPreview.has(field) && presetId != null && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("keepAria", { profile: label.toLowerCase() })}
          onClick={keepSavedPreset}
        >
          {t("keep")}
        </Button>
      )}
      {presetId && (
        <div className="space-y-1 text-xs text-muted-foreground break-words">
          <p>
            {selectionLabel}: {presetId}
          </p>
          {preset ? (
            <>
              <p>{t("catalog", { version: catalogVersion ?? "" })}</p>
              {preset.model && <p>{t("model", { model: preset.model })}</p>}
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {preset.sources.map((source, index) => (
                  <a key={source} href={source} target="_blank" rel="noopener noreferrer" className="underline">
                    {t("source", { index: index + 1 })}
                  </a>
                ))}
              </div>
            </>
          ) : (
            <p>{t("previewFailure")}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function FuseProfilePresets({
  value,
  onChange,
}: {
  value: FuseSettings;
  onChange: (value: FuseSettings) => void;
}) {
  const t = useMessages(copy);
  const id = React.useId();
  const [customWithoutPreview, setCustomWithoutPreview] = React.useState<ReadonlySet<FuseProfileField>>(
    () => new Set(),
  );
  const { data, isPending, isError } = $api.useQuery(
    "get",
    "/public/complexity_router/fuse_presets",
    {},
    catalogQueryOptions,
  );
  return (
    <div className="space-y-4 min-w-0">
      <p className="text-xs text-muted-foreground">{t("description")}</p>
      {isPending && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("loading")}
        </p>
      )}
      {isError && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("loadError")}
        </p>
      )}
      {fuseProfileFields.map((field) => (
        <FuseProfilePresetField
          key={field}
          id={id}
          field={field}
          value={value}
          onChange={onChange}
          presets={field === "harness" ? data?.harnesses : data?.models}
          catalogVersion={data?.version}
          customWithoutPreview={customWithoutPreview}
          setCustomWithoutPreview={setCustomWithoutPreview}
        />
      ))}
    </div>
  );
}
