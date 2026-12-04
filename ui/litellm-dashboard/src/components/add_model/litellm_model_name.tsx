import { useMessages } from "@/i18n/locale";
import { addModelMessages } from "./messages";
import React from "react";
import { MultiSelect } from "@/components/shared/MultiSelect";
import { useFormContext, useWatch } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { requiredRule } from "../common_components/formRules";
import { labelWithHint } from "@/components/shared/form/LabelWithHint";
import { MountedFormField, type MountedFormValues } from "../common_components/MountedFormField";
import { Providers } from "../provider_info_helpers";
import type { AvailableProviderModel } from "./availableModels";

interface LiteLLMModelNameFieldProps {
  selectedProvider: string | null;
  providerModels: string[];
  discoveredModels?: readonly AvailableProviderModel[];
  forceDiscoveredModelPicker?: boolean;
  getPlaceholder: (provider: string) => string;
}

const LiteLLMModelNameField: React.FC<LiteLLMModelNameFieldProps> = ({
  selectedProvider,
  providerModels,
  discoveredModels,
  forceDiscoveredModelPicker = false,
  getPlaceholder,
}) => {
  const t = useMessages(addModelMessages);
  const form = useFormContext<MountedFormValues>();
  const modelValue = useWatch({ control: form.control, name: "model" });
  const selectedModels = Array.isArray(modelValue) ? modelValue : [modelValue];
  const modelOptions = discoveredModels
    ? discoveredModels.map(({ id, name }) => ({ label: id, value: id, description: name !== id ? name : undefined }))
    : providerModels.map((model) => ({ label: model, value: model }));
  const usesTextEntry =
    selectedProvider === Providers.Azure ||
    selectedProvider === Providers.OpenAI_Compatible ||
    selectedProvider === Providers.Ollama;

  return (
    <>
      <MountedFormField
        name="model"
        label={labelWithHint(t("modelNames"), t("upstreamModelName"))}
        required
        rules={{
          validate: {
            required: requiredRule(
              selectedProvider === Providers.Azure ? t("deploymentNameRequired") : t("modelsRequired"),
            ),
          },
        }}
        className="mb-0"
      >
        {(control) => {
          const typedModel = typeof control.value === "string" ? control.value : "";
          const showPicker =
            (!typedModel || forceDiscoveredModelPicker) &&
            (discoveredModels !== undefined || (!usesTextEntry && modelOptions.length > 0));
          const pickedModels = Array.isArray(control.value) ? control.value : typedModel ? [typedModel] : [];
          return showPicker ? (
            <MultiSelect
              id={control.id}
              placeholder={t("pickModels")}
              emptyText={t("noModelsFound")}
              descriptionPosition={discoveredModels ? "inline" : "below"}
              value={pickedModels}
              onValueChange={(value: string[]) => {
                control.onChange(value);
                if (value.includes("all-wildcard")) form.setValue("model_name", undefined);
              }}
              options={[
                {
                  label: t("customModel"),
                  value: "custom",
                },
                {
                  label: t("wildcardModels", { provider: selectedProvider ?? t("genericProvider") }),
                  value: "all-wildcard",
                },
                ...modelOptions,
              ]}
              className="w-full"
              aria-required={control["aria-required"]}
              aria-invalid={control["aria-invalid"]}
              aria-describedby={control["aria-describedby"]}
            />
          ) : (
            <Input
              id={control.id}
              value={(control.value as string | undefined) ?? ""}
              onChange={control.onChange}
              onBlur={control.onBlur}
              aria-required={control["aria-required"]}
              aria-invalid={control["aria-invalid"]}
              aria-describedby={control["aria-describedby"]}
              placeholder={selectedProvider === null ? t("providerFirst") : getPlaceholder(selectedProvider)}
            />
          );
        }}
      </MountedFormField>

      {selectedModels.includes("custom") && (
        <MountedFormField
          name="custom_model_name"
          required
          rules={{ validate: { required: requiredRule(t("customModelRequired")) } }}
          className="mt-2"
        >
          {(control) => (
            <Input
              id={control.id}
              aria-label={t("customModelLabel")}
              aria-required={control["aria-required"]}
              aria-invalid={control["aria-invalid"]}
              aria-describedby={control["aria-describedby"]}
              value={(control.value as string | undefined) ?? ""}
              onBlur={control.onBlur}
              placeholder={selectedProvider === Providers.Azure ? t("enterAzureName") : t("enterCustomModel")}
              onChange={control.onChange}
            />
          )}
        </MountedFormField>
      )}
      <div className="grid grid-cols-24">
        <p className="col-start-11 col-span-14 text-sm mb-3 mt-1">
          {selectedProvider === Providers.Azure ? t("azureModelNameUsage") : t("upstreamModelName")}
        </p>
      </div>
    </>
  );
};

export default LiteLLMModelNameField;
