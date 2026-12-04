"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQueryStates } from "nuqs";
import { useQueryClient } from "@tanstack/react-query";
import AddModelForm, { focusFirstInvalidAddModelField } from "@/components/add_model/AddModelForm";
import { handleAddModelSubmit } from "@/components/add_model/handle_add_model_submit";
import {
  projectMountedValues,
  useMountRegistry,
  type MountedFormValues,
} from "@/components/common_components/MountedFormField";
import { Providers, getPlaceholder, getProviderModels } from "@/components/provider_info_helpers";
import { useModelCostMap } from "@/app/(dashboard)/hooks/models/useModelCostMap";
import { useCredentials } from "@/app/(dashboard)/hooks/credentials/useCredentials";
import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { useTeams } from "@/app/(dashboard)/hooks/teams/useTeams";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { buildDecisionCatalog } from "@/lib/decisionModels";
import { useAppLocale } from "@/i18n/locale";
import { ADD_MODEL_PREFILL_PARAMS } from "../addModelPrefill";

const INITIAL_VALUES: MountedFormValues = { litellm_credential_name: null };

export default function AddModelPanel({
  hideInlineApiKey = false,
  isActive = true,
}: {
  hideInlineApiKey?: boolean;
  isActive?: boolean;
}) {
  const { locale } = useAppLocale();
  const { accessToken } = useAuthorized();
  const form = useForm<MountedFormValues>({ mode: "onChange", defaultValues: INITIAL_VALUES });
  const registry = useMountRegistry();
  const queryClient = useQueryClient();
  const { data: modelCostMapData } = useModelCostMap(true, true);
  const {
    data: credentialsResponse,
    isLoading: credentialsLoading,
    isError: credentialsError,
    refetch: retryCredentials,
  } = useCredentials();
  const { data: teams } = useTeams();
  const [selectedProvider, setSelectedProvider] = useState<string | null>(Providers.Anthropic);
  const [{ provider: prefillProviderSlug, litellm_model: prefillModel }, setPrefillParams] =
    useQueryStates(ADD_MODEL_PREFILL_PARAMS);
  const { data: providerMetadata } = useProviderFields();
  const prefillProvider = useMemo(
    () =>
      prefillProviderSlug === null
        ? null
        : providerMetadata?.find((info) => info.litellm_provider === prefillProviderSlug)?.provider ?? null,
    [prefillProviderSlug, providerMetadata],
  );
  const prefillApplied = useRef<string | null>(null);
  const prefillRevision = useRef(0);

  useEffect(() => {
    if (prefillProviderSlug === null) {
      prefillApplied.current = null;
      return;
    }
    const target = JSON.stringify([prefillProviderSlug, prefillModel]);
    if (prefillApplied.current === target || prefillProvider === null) {
      return;
    }
    prefillApplied.current = target;
    prefillRevision.current += 1;
    setSelectedProvider(prefillProvider);
    const currentProvider = form.getValues("custom_llm_provider");
    if (typeof currentProvider === "string" && currentProvider !== prefillProvider) {
      form.reset({
        ...INITIAL_VALUES,
        custom_llm_provider: prefillProvider,
        model: prefillModel === null ? undefined : [prefillModel],
      });
      return;
    }
    form.setValue("custom_llm_provider", prefillProvider);
    if (prefillModel === null) {
      return;
    }
    form.setValue("model", [prefillModel]);
  }, [form, prefillModel, prefillProvider, prefillProviderSlug]);

  const pickedProvider = useWatch({ control: form.control, name: "custom_llm_provider" });
  const providerModels = useMemo(
    () => (typeof pickedProvider === "string" ? getProviderModels(pickedProvider, modelCostMapData) : []),
    [pickedProvider, modelCostMapData],
  );
  const decisionCatalog = useMemo(() => buildDecisionCatalog(modelCostMapData), [modelCostMapData]);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitInFlight = useRef(false);

  const mountedValues = () => projectMountedValues(registry, form.getValues);

  const handleOk = async (): Promise<boolean> => {
    if (!accessToken || submitInFlight.current) return false;
    submitInFlight.current = true;
    const draftRevision = prefillRevision.current;
    try {
      const fieldNames = registry.mountedNames().map((name) => (typeof name === "string" ? name : name.join(".")));
      const isValid = await form.trigger(fieldNames);
      if (prefillRevision.current !== draftRevision) return false;
      if (!isValid) {
        focusFirstInvalidAddModelField(form, fieldNames, setShowAdvancedSettings);
        return false;
      }

      setIsSubmitting(true);
      const values = mountedValues();
      const result = await handleAddModelSubmit(values, accessToken, null, undefined, locale);
      if (result.status === "failed") return false;

      void queryClient.invalidateQueries({ queryKey: ["models", "list"] });
      if (prefillRevision.current !== draftRevision) return false;
      void setPrefillParams({ provider: null, litellm_model: null });
      if (result.status === "complete") {
        form.reset(INITIAL_VALUES);
        return true;
      }

      const { model, model_mappings: mappings } = values;
      if (Array.isArray(model) && Array.isArray(mappings)) {
        form.setValue("model_mappings", result.failedIndices.map((index) => mappings[index]), { shouldDirty: true });
        form.setValue("model", result.failedIndices.map((index) => model[index]), { shouldDirty: true });
      }
      return false;
    } finally {
      submitInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <AddModelForm
      form={form}
      registry={registry}
      mountedValues={mountedValues}
      handleOk={handleOk}
      isSubmitting={isSubmitting}
      isActive={isActive}
      selectedProvider={selectedProvider}
      setSelectedProvider={setSelectedProvider}
      providerModels={providerModels}
      getPlaceholder={getPlaceholder}
      showAdvancedSettings={showAdvancedSettings}
      setShowAdvancedSettings={setShowAdvancedSettings}
      teams={teams ?? null}
      credentials={credentialsResponse?.credentials || []}
      credentialsLoading={credentialsLoading}
      credentialsError={credentialsError}
      onRetryCredentials={retryCredentials}
      hideInlineApiKey={hideInlineApiKey}
      decisionCatalog={decisionCatalog}
    />
  );
}
