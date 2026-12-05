import { useAppLocale, useMessages } from "@/i18n/locale";
import { addModelMessages } from "./messages";
import React, { useEffect, useMemo, useRef } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useFormContext, useWatch } from "react-hook-form";
import { DataTable } from "@/components/shared/DataTable";
import { Input } from "@/components/ui/input";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { formatModelModalities } from "@/lib/formatModelModalities";
import { validatorRules } from "../common_components/formRules";
import { MountedFormField, type MountedFormValues } from "../common_components/MountedFormField";
import { Providers, resolveLitellmProviderSlug } from "../provider_info_helpers";
import type { AvailableProviderModel } from "./availableModels";

export interface ModelMapping {
  public_name: string;
  litellm_model: string;
  isCustom?: true;
}

type MappingRow = ModelMapping & {
  inputProps: Pick<React.ComponentProps<"input">, "id" | "aria-invalid" | "aria-describedby">;
};

interface ConditionalPublicModelNameProps {
  readonly discoveredModels?: readonly AvailableProviderModel[];
  readonly renderPricing?: (mapping: ModelMapping) => React.ReactNode;
}

const litellmModelId = (model: string, provider: unknown) => (provider === Providers.Azure ? `azure/${model}` : model);
const missingPublicName = (mapping: ModelMapping) => !mapping.public_name?.trim();

const modelMappingsRule = (required: string, invalidNames: string) => ({
  validator: async (_: unknown, value: unknown) => {
    if (!value || (value as ModelMapping[]).length === 0) {
      throw new Error(required);
    }
    if ((value as ModelMapping[]).some(missingPublicName)) {
      throw new Error(invalidNames);
    }
  },
});

const tooltipCodeClassName = "rounded-sm bg-background/20 px-1 py-0.5 font-mono text-xs";

const ANTHROPIC_1M_HEADERS = JSON.stringify({ extra_headers: { "anthropic-beta": "context-1m-2025-08-07" } }, null, 2);

const PublicModelNameHeader = () => {
  const t = useMessages(addModelMessages);
  const tags = {
    strong: (chunks: React.ReactNode) => <strong>{chunks}</strong>,
    code: (chunks: React.ReactNode) => <code className={tooltipCodeClassName}>{chunks}</code>,
  };
  return (
    <span className="flex items-center">
      {t("publicModelName")}
      <SimpleTooltip
        content={
          <div className="flex flex-col gap-2 text-left font-normal">
            <div>{t("publicNameDescription")}</div>
            <div>{t.rich("publicNameExample", tags)}</div>
            <div>{t.rich("publicNameUsage", tags)}</div>
            <div>{t.rich("publicNameResult", tags)}</div>
          </div>
        }
        width="500px"
      />
    </span>
  );
};

const LiteLLMModelNameHeader = () => {
  const t = useMessages(addModelMessages);
  return (
    <span className="flex items-center">
      {t("liteLLMModelName")}
      <SimpleTooltip content={<div>{t("upstreamModelName")}</div>} width="360px" />
    </span>
  );
};

const PublicNameInput: React.FC<{ readonly index: number; readonly mapping: MappingRow }> = ({ index, mapping }) => {
  const t = useMessages(addModelMessages);
  const form = useFormContext<MountedFormValues>();
  const selectedProvider = useWatch({ control: form.control, name: "custom_llm_provider" });

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const typed = event.target.value;
    const litellmParams = form.getValues("litellm_extra_params") as string | undefined;
    const wantsAnthropic1m =
      selectedProvider === Providers.Anthropic && typed.endsWith("-1m") && (litellmParams ?? "").trim() === "";

    if (wantsAnthropic1m) {
      form.setValue("litellm_extra_params", ANTHROPIC_1M_HEADERS);
    }

    const publicName = wantsAnthropic1m ? typed.slice(0, -"-1m".length) : typed;
    const current = (form.getValues("model_mappings") as ModelMapping[]) ?? [];
    form.setValue(
      "model_mappings",
      current.map((entry, mappingIndex) => (mappingIndex === index ? { ...entry, public_name: publicName } : entry)),
      { shouldDirty: true, shouldValidate: form.getFieldState("model_mappings").invalid },
    );
  };

  return (
    <Input
      {...mapping.inputProps}
      aria-label={`${t("publicModelName")} (${mapping.litellm_model}${mapping.isCustom ? `, ${t("customModelLabel")}` : ""})`}
      aria-required
      value={mapping.public_name}
      onChange={handleChange}
    />
  );
};

/**
 * Module-level so the header and cell renderers keep a stable identity: React treats a renderer
 * declared inside the component as a new element type on every render and remounts the input,
 * which drops focus after each keystroke.
 */
const columns: ColumnDef<MappingRow>[] = [
  {
    id: "public_name",
    accessorKey: "public_name",
    header: PublicModelNameHeader,
    cell: ({ row }) => <PublicNameInput index={row.index} mapping={row.original} />,
  },
  {
    id: "litellm_model",
    accessorKey: "litellm_model",
    header: LiteLLMModelNameHeader,
  },
];

const ConditionalPublicModelName: React.FC<ConditionalPublicModelNameProps> = ({ discoveredModels, renderPricing }) => {
  const t = useMessages(addModelMessages);
  const { locale } = useAppLocale();
  const form = useFormContext<MountedFormValues>();

  const modelValue = useWatch({ control: form.control, name: "model" });
  const selectedModels = useMemo(() => {
    if (Array.isArray(modelValue)) return modelValue as string[];
    if (typeof modelValue === "string" && modelValue) return [modelValue];
    return [];
  }, [modelValue]);
  const customModelName = useWatch({ control: form.control, name: "custom_model_name" }) as string | undefined;
  const previousCustomName = useRef<string | undefined>(undefined);
  const showPublicModelName = !selectedModels.includes("all-wildcard");
  const selectedProvider = useWatch({ control: form.control, name: "custom_llm_provider" });
  const mappingColumns = useMemo<ColumnDef<MappingRow>[]>(() => {
    const modelsById = new Map(discoveredModels?.map((model) => [model.id, model]));
    const providerPrefix =
      typeof selectedProvider === "string" ? `${resolveLitellmProviderSlug(selectedProvider)}/` : null;
    const findModel = (modelId: string) => {
      const exact = modelsById.get(modelId);
      if (exact || !providerPrefix || !modelId.startsWith(providerPrefix)) return exact;

      return modelsById.get(modelId.slice(providerPrefix.length));
    };

    const modalityColumns: ColumnDef<MappingRow>[] =
      discoveredModels === undefined
        ? []
        : [
            {
              id: "input_modalities",
              header: t("inputModalities"),
              cell: ({ row }) =>
                formatModelModalities(findModel(row.original.litellm_model)?.input_modalities, locale, t("unknownModality")),
            },
            {
              id: "output_modalities",
              header: t("outputModalities"),
              cell: ({ row }) =>
                formatModelModalities(findModel(row.original.litellm_model)?.output_modalities, locale, t("unknownModality")),
            },
          ];
    const pricingColumns: ColumnDef<MappingRow>[] = renderPricing
      ? [
          {
            id: "pricing",
            header: t("pricingPreview"),
            meta: { numeric: true },
            cell: ({ row }) => renderPricing(row.original),
          },
        ]
      : [];
    return [...columns, ...modalityColumns, ...pricingColumns];
  }, [discoveredModels, selectedProvider, locale, t, renderPricing]);

  useEffect(() => {
    const current = (form.getValues("model_mappings") as ModelMapping[] | undefined) ?? [];
    const existing = new Map(
      current.filter((mapping) => !mapping.isCustom).map((mapping) => [mapping.litellm_model, mapping]),
    );
    const existingCustom = current.find((mapping) => mapping.isCustom);
    const oldCustomName = previousCustomName.current ?? "custom";
    const activeModels = showPublicModelName ? selectedModels : [];
    const untrackedCustom = (name: string) =>
      name === "custom" || !activeModels.includes(name)
        ? existing.get(litellmModelId(name, selectedProvider))
        : undefined;
    const next = activeModels.map<ModelMapping>((selection) => {
      if (selection !== "custom") {
        const id = litellmModelId(selection, selectedProvider);
        return existing.get(id) ?? { public_name: selection, litellm_model: id };
      }

      const name = customModelName || selection;
      const id = litellmModelId(name, selectedProvider);
      const previous = existingCustom ?? untrackedCustom(name) ?? untrackedCustom(oldCustomName);
      if (previous?.isCustom && previous.litellm_model === id) return previous;
      return {
        public_name:
          previous && (previous.litellm_model === id || previous.public_name !== oldCustomName)
            ? previous.public_name
            : name,
        litellm_model: id,
        isCustom: true,
      };
    });
    previousCustomName.current = activeModels.includes("custom") ? customModelName : undefined;
    if (next.length !== current.length || next.some((mapping, index) => mapping !== current[index])) {
      form.setValue("model_mappings", next);
    }
  }, [selectedModels, customModelName, selectedProvider, showPublicModelName, form]);

  if (!showPublicModelName) return null;

  return (
    <MountedFormField
      name="model_mappings"
      label={
        <span className="flex items-center">
          {t("modelMappings")}
          <SimpleTooltip content={t("modelMappingsHint")} />
        </span>
      }
      required
      rules={{ validate: validatorRules(modelMappingsRule(t("requiredMapping"), t("invalidMappingNames"))) }}
      className="mb-4"
    >
      {(control) => {
        const mappings = (control.value as ModelMapping[] | undefined) ?? [];
        const focusIndex = Math.max(0, mappings.findIndex(missingPublicName));
        const rows = mappings.map<MappingRow>((mapping, index) => {
          const invalid = control["aria-invalid"] && missingPublicName(mapping);
          return {
            ...mapping,
            inputProps: {
              id: index === focusIndex ? control.id : undefined,
              "aria-invalid": invalid || undefined,
              "aria-describedby": invalid ? control["aria-describedby"] : undefined,
            },
          };
        });
        return (
          <DataTable
            aria-label={t("modelMappings")}
            aria-describedby={control["aria-describedby"]}
            data={rows}
            columns={mappingColumns}
            getRowId={(row) => (row.isCustom ? "custom" : `model:${row.litellm_model}`)}
            size="compact"
          />
        );
      }}
    </MountedFormField>
  );
};

export default ConditionalPublicModelName;
