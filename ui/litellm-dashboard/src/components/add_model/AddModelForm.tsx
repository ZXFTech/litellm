import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { useGuardrails } from "@/app/(dashboard)/hooks/guardrails/useGuardrails";
import { useTags } from "@/app/(dashboard)/hooks/tags/useTags";
import { all_admin_roles, isUserTeamAdminForAnyTeam } from "@/utils/roles";
import { modelCreationScope } from "@/utils/modelPermissions";
import { Switch } from "@/components/ui/switch";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect, type SearchSelectOption } from "@/components/shared/SearchSelect";
import { credentialOptions } from "@/components/shared/credentialOptions";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/Alert";
import { Button } from "@/components/ui/button";
import { ButtonFeedbackIcon } from "@/components/ui/button-feedback-icon";
import { ModelPricing, ModelPricingRecovery, useModelPricingPreview } from "@/components/model_pricing";
import { DEBOUNCE_WAIT_MS } from "@/utils/debounceConstants";
import { useDebouncedValue } from "@tanstack/react-pacer/debouncer";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FormProvider, useWatch, type UseFormReturn } from "react-hook-form";
import TeamDropdown from "../common_components/team_dropdown";
import { requiredRule } from "../common_components/formRules";
import { labelWithHint } from "@/components/shared/form/LabelWithHint";
import {
  MountedFormField,
  MountedFormProvider,
  type MountRegistry,
  type MountedFormValues,
} from "../common_components/MountedFormField";
import type { Team } from "../key_team_helpers/key_list";
import { type CredentialItem, type ProviderCreateInfo, credentialCreateCall, modelAvailableCall } from "../networking";
import CredentialModal from "../model_add/CredentialModal";
import { federatedProviderOf } from "../model_add/credential_federation";
import { buildCredential, type CredentialSubmission } from "../model_add/credential_form_helpers";
import { ProviderLogo } from "../molecules/models/ProviderLogo";
import { Providers, resolveLitellmProviderSlug } from "../provider_info_helpers";
import AccessGroupTagsCombobox from "./AccessGroupTagsCombobox";
import AdvancedSettings from "./advanced_settings";
import ConditionalPublicModelName, { type ModelMapping } from "./conditional_public_model_name";
import LiteLLMModelNameField from "./litellm_model_name";
import ConnectionErrorDisplay, { runModelConnectionTests, type ModelConnectionResults } from "./model_connection_test";
import ProviderSpecificFields from "./provider_specific_fields";
import { authTypesFor } from "./provider_auth_types";
import { MODEL_MODE_LABELS, TEST_MODES } from "./add_model_modes";
import DecisionModelNote from "./DecisionModelNote";
import { type DecisionCatalog } from "@/lib/decisionModels";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { credentialsKeys } from "@/app/(dashboard)/hooks/credentials/useCredentials";
import { extractProxyErrorMessage } from "@/lib/http/client";
import { lookupProviderModels, providerCatalogKey } from "@/lib/providerCatalog";
import { toast } from "@/lib/toast";
import { isProxyAdminRole } from "@/utils/roles";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAppLocale, useMessages } from "@/i18n/locale";
import { addModelMessages } from "./messages";
import { loadAvailableProviderModels, modelOptionsFromSources } from "./availableModels";

interface AddModelFormProps {
  form: UseFormReturn<MountedFormValues>; // For the Add Model tab
  registry: MountRegistry;
  mountedValues: () => MountedFormValues;
  handleOk: () => Promise<boolean>;
  isSubmitting?: boolean;
  isActive?: boolean;
  selectedProvider: string | null;
  setSelectedProvider: (provider: string | null) => void;
  providerModels: string[];
  getPlaceholder: (provider: string) => string;
  showAdvancedSettings: boolean;
  setShowAdvancedSettings: (show: boolean) => void;
  teams: Team[] | null;
  credentials: CredentialItem[];
  credentialsLoading?: boolean;
  credentialsError?: boolean;
  onRetryCredentials?: () => Promise<unknown>;
  hideInlineApiKey?: boolean;
  decisionCatalog: DecisionCatalog;
}

const LoadingButtonIcon = ({ loading }: { loading: boolean }) =>
  loading ? (
    <ButtonFeedbackIcon status="loading" />
  ) : (
    <span aria-hidden="true" data-icon="inline-start" className="size-4 shrink-0" />
  );

const pricingKey = (model: string, alias: string | null | undefined) => JSON.stringify([model, alias ?? ""]);

function configuredJsonFields(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? Object.keys(parsed) : [];
  } catch {
    return [];
  }
}

function isPricingField(name: string) {
  return name.includes("cost_per_") || name.endsWith("_cost") || name === "off_peak_pricing";
}

export function focusFirstInvalidAddModelField(
  form: UseFormReturn<MountedFormValues>,
  fieldNames: readonly string[],
  openAdvancedSettings: (open: boolean) => void,
) {
  const firstInvalid = fieldNames.find((name) => form.getFieldState(name).invalid);
  const field = firstInvalid && document.getElementById(firstInvalid);
  if (!field) return;
  if (field.closest('[data-slot="collapsible-content"][hidden]')) {
    openAdvancedSettings(true);
    requestAnimationFrame(() => field.focus());
    return;
  }
  field.focus();
}

async function retryLookup(fieldId: string, retry: () => Promise<unknown>, setRetrying: (retrying: boolean) => void) {
  setRetrying(true);
  try {
    await retry();
  } finally {
    setRetrying(false);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.getElementById(fieldId)?.focus();
    });
  }
}

const AddModelForm: React.FC<AddModelFormProps> = ({
  form,
  registry,
  mountedValues,
  handleOk,
  isSubmitting = false,
  isActive = true,
  selectedProvider,
  setSelectedProvider,
  providerModels,
  getPlaceholder,
  showAdvancedSettings,
  setShowAdvancedSettings,
  teams,
  credentials,
  credentialsLoading = false,
  credentialsError = false,
  onRetryCredentials,
  hideInlineApiKey = false,
  decisionCatalog,
}) => {
  const t = useMessages(addModelMessages);
  const { locale } = useAppLocale();
  const teamDropdownCopy = {
    placeholder: t("searchTeams"),
    emptyText: t("noTeams"),
    loadingText: t("loadingTeams"),
  };
  const modes =
    locale === "en"
      ? TEST_MODES
      : TEST_MODES.map((mode) => ({ ...mode, label: MODEL_MODE_LABELS[mode.value] ?? mode.label }));
  const [connectionResults, setConnectionResults] = useState<ModelConnectionResults | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [retryingCredentials, setRetryingCredentials] = useState(false);
  const [retryingProviders, setRetryingProviders] = useState(false);
  const connectionRequest = useRef<{ showResults: boolean } | null>(null);
  const testConnectionButton = useRef<HTMLButtonElement>(null);

  const { accessToken, userRole, premiumUser, userId, isViewOnly } = useAuthorized();
  const {
    data: providerMetadata,
    isLoading: isProviderMetadataLoading,
    error: providerMetadataError,
    refetch: retryProviderMetadata,
  } = useProviderFields();
  const { data: guardrailsData } = useGuardrails();
  const guardrailsList = guardrailsData?.guardrails.map((g) => g.guardrail_name);
  const { data: tagsList } = useTags();
  const credentialName = useWatch({ control: form.control, name: "litellm_credential_name" });
  const selectedCredentialName = typeof credentialName === "string" ? credentialName : null;
  const pickedProvider = useWatch({ control: form.control, name: "custom_llm_provider" });
  const modelMappings = useWatch({ control: form.control, name: "model_mappings" });
  const customModelName = useWatch({ control: form.control, name: "custom_model_name" });
  const modelCount = Array.isArray(modelMappings) ? modelMappings.length : 0;
  const apiBase = useWatch({ control: form.control, name: "api_base" });
  const [customPricing, extraParams, modelInfoParams] = useWatch({
    control: form.control,
    name: ["custom_pricing", "litellm_extra_params", "model_info_params"],
  });
  const extraFields = configuredJsonFields(extraParams);
  const hasRouteOverride = extraFields.some(
    (field) =>
      field === "model" ||
      field === "api_base" ||
      field === "custom_llm_provider" ||
      (selectedCredentialName === null ? field === "litellm_credential_name" : field === "api_key"),
  );
  const hasDraftPricing =
    customPricing === true ||
    extraFields.some(isPricingField) ||
    configuredJsonFields(modelInfoParams).some(isPricingField);
  const queryClient = useQueryClient();
  const [isCredentialModalOpen, setIsCredentialModalOpen] = useState(false);
  const [credentialModalAuthTypeId, setCredentialModalAuthTypeId] = useState<string | undefined>();
  const [selectedAuthTypeId, setSelectedAuthTypeId] = useState("");
  const canCreateCredential = isProxyAdminRole(userRole ?? "");
  const availableModels = useQuery({
    queryKey: ["provider-model-discovery", userId, selectedCredentialName, pickedProvider],
    queryFn: ({ signal }) => loadAvailableProviderModels(selectedCredentialName ?? "", accessToken ?? "", signal),
    enabled: false,
    retry: false,
    gcTime: 0,
  });
  const canQueryModels =
    canCreateCredential && !isViewOnly && Boolean(accessToken && pickedProvider && selectedCredentialName);
  const fetchAvailableModels = async () => {
    const result = await availableModels.refetch({ cancelRefetch: false });
    if (
      form.getValues("litellm_credential_name") !== selectedCredentialName ||
      form.getValues("custom_llm_provider") !== pickedProvider
    ) {
      return;
    }
    if (result.isError) {
      toast.error(extractProxyErrorMessage(result.error));
    } else if (result.data) {
      toast.success(
        result.data.length === 0 ? t("noAvailableModels") : t("availableModelCount", { count: result.data.length }),
      );
    }
  };
  const [isFederatedCredentialModalOpen, setIsFederatedCredentialModalOpen] = useState(false);
  const canCreateFederatedCredential =
    isProxyAdminRole(userRole ?? "") && federatedProviderOf(selectedProvider) !== null;
  const selectedAuthType = authTypesFor(selectedProvider).find(({ id }) => id === selectedAuthTypeId);

  const handleCreateCredential = async (submission: CredentialSubmission) => {
    const credential = buildCredential(submission, submission.credential_values);
    try {
      await credentialCreateCall(accessToken, credential);
    } catch (error) {
      toast.error(extractProxyErrorMessage(error));
      return;
    }
    toast.success(t("credentialAdded"));
    setIsCredentialModalOpen(false);
    setIsFederatedCredentialModalOpen(false);
    await queryClient.invalidateQueries({ queryKey: credentialsKeys.all });
    form.setValue("litellm_credential_name", credential.credential_name, { shouldDirty: true });
  };

  const openCredentialModal = (authTypeId?: string) => {
    setCredentialModalAuthTypeId(authTypeId);
    setIsCredentialModalOpen(true);
  };

  const rejectMissingCredential = (): boolean => {
    const missing = selectedAuthType?.credentialOnly === true && !selectedCredentialName;
    if (missing) {
      form.setError("litellm_credential_name", { type: "required", message: t("credentialRequired") });
      document.getElementById("litellm_credential_name")?.focus();
    }
    return missing;
  };

  const handleSubmit = async () =>
    isSubmitting || connectionRequest.current || rejectMissingCredential() ? false : handleOk();

  const handleTestConnection = async () => {
    if (connectionRequest.current || isSubmitting || rejectMissingCredential()) {
      return;
    }
    const request = { showResults: true };
    connectionRequest.current = request;
    setIsTestingConnection(true);
    try {
      const fieldNames = registry.mountedNames().map((name) => (typeof name === "string" ? name : name.join(".")));
      if (!(await form.trigger(fieldNames))) {
        focusFirstInvalidAddModelField(form, fieldNames, setShowAdvancedSettings);
        return;
      }
      const results = await runModelConnectionTests(mountedValues(), accessToken ?? "", locale);
      if (request.showResults && results.some((result) => result.status === "error")) {
        setConnectionResults(results);
      }
    } catch (error) {
      toast.error(extractProxyErrorMessage(error));
    } finally {
      connectionRequest.current = null;
      setIsTestingConnection(false);
    }
  };

  useEffect(() => {
    if (!isActive && connectionRequest.current) {
      connectionRequest.current.showResults = false;
    }
  }, [isActive]);

  const [isTeamOnly, setIsTeamOnly] = useState<boolean>(false);
  const [modelAccessGroups, setModelAccessGroups] = useState<string[]>([]);
  // Team admin specific state
  const [teamAdminSelectedTeam, setTeamAdminSelectedTeam] = useState<string | null>(null);

  useEffect(() => {
    const fetchModelAccessGroups = async () => {
      const response = await modelAvailableCall(accessToken, "", "", false, null, true, true);
      setModelAccessGroups(response["data"].map((model: any) => model["id"]));
    };
    fetchModelAccessGroups();
  }, [accessToken]);

  const sortedProviderMetadata: ProviderCreateInfo[] = useMemo(() => {
    if (!providerMetadata) {
      return [];
    }
    return [...providerMetadata].sort((a, b) => a.provider_display_name.localeCompare(b.provider_display_name));
  }, [providerMetadata]);

  const providerOptions: SearchSelectOption[] = useMemo(
    () =>
      sortedProviderMetadata.map((providerInfo) => ({
        label: providerInfo.provider_display_name,
        value: providerInfo.provider,
        icon: <ProviderLogo provider={providerInfo.provider} className="w-5 h-5" />,
      })),
    [sortedProviderMetadata],
  );

  const pickedLitellmProvider = sortedProviderMetadata.find(
    (providerInfo) => providerInfo.provider === pickedProvider,
  )?.litellm_provider;
  const providerSlug =
    pickedLitellmProvider ?? (selectedProvider ? resolveLitellmProviderSlug(selectedProvider) : null);
  const usesMiniMaxDefaultBase = providerSlug === resolveLitellmProviderSlug(Providers.MiniMax);
  const hiddenInlineFieldKeys = [
    ...(hideInlineApiKey ? ["api_key"] : []),
    ...(usesMiniMaxDefaultBase ? ["api_base"] : []),
  ];
  const catalogScope = useMemo(
    () => ({
      provider: pickedLitellmProvider ?? "",
      api_base:
        !selectedCredentialName && !usesMiniMaxDefaultBase && typeof apiBase === "string"
          ? apiBase.trim() || undefined
          : undefined,
      credential_name: selectedCredentialName ?? undefined,
    }),
    [apiBase, pickedLitellmProvider, selectedCredentialName, usesMiniMaxDefaultBase],
  );
  const pricingAvailable = Boolean(isActive && accessToken && canCreateCredential && catalogScope.provider);
  const hasCustomModelName = typeof customModelName === "string" && Boolean(customModelName.trim());
  const pricingInput = useMemo(() => {
    if (!pricingAvailable || hasRouteOverride || !Array.isArray(modelMappings)) return null;
    const models = (modelMappings as ModelMapping[])
      .filter((mapping) => mapping.litellm_model.trim() && (!mapping.isCustom || hasCustomModelName))
      .map((mapping) => ({ model: mapping.litellm_model, model_name: mapping.public_name.trim() || undefined }));
    return models.length ? { ...catalogScope, models } : null;
  }, [catalogScope, hasCustomModelName, hasRouteOverride, modelMappings, pricingAvailable]);
  const [debouncedPricingInput] = useDebouncedValue(pricingInput, { wait: DEBOUNCE_WAIT_MS });
  const waitingForPricingInput = pricingInput !== debouncedPricingInput;
  const pricing = useModelPricingPreview(waitingForPricingInput ? null : pricingInput, userId);
  const pricingByMapping = useMemo(
    () => new Map(pricing.data?.data.map((row) => [pricingKey(row.model, row.model_name), row])),
    [pricing.data],
  );
  const renderPricing = useCallback(
    (mapping: ModelMapping) => {
      if (mapping.isCustom && !hasCustomModelName) return null;
      if (hasRouteOverride) return <span className="text-xs text-muted-foreground">{t("pricingRouteOverride")}</span>;

      return (
        <ModelPricing
          pricing={pricingByMapping.get(pricingKey(mapping.litellm_model, mapping.public_name.trim()))}
          isPending={waitingForPricingInput || pricing.isPending}
          isError={pricing.isError}
        />
      );
    },
    [
      hasCustomModelName,
      hasRouteOverride,
      pricingByMapping,
      waitingForPricingInput,
      pricing.isPending,
      pricing.isError,
      t,
    ],
  );
  const { data: catalogModels } = useQuery({
    queryKey: [...providerCatalogKey, "lookup", userId, catalogScope],
    queryFn: ({ signal }) => lookupProviderModels(catalogScope, signal),
    enabled: Boolean(accessToken && pickedLitellmProvider),
    retry: false,
  });
  const selectedModelOptions = useMemo(
    () => modelOptionsFromSources(availableModels.data, catalogModels),
    [availableModels.data, catalogModels],
  );

  const credentialSelectOptions: SearchSelectOption[] = useMemo(
    () => credentialOptions(credentials).map((option) => (option.value ? option : { ...option, label: t("none") })),
    [credentials, t],
  );

  const providerForCredential = (name: string | null) => {
    if (!name) return undefined;
    const metadata = credentials.find(({ credential_name }) => credential_name === name)?.credential_info;
    const storedProvider = typeof metadata?.custom_llm_provider === "string" ? metadata.custom_llm_provider.trim() : "";
    if (!storedProvider) return undefined;

    const normalized = storedProvider.toLowerCase();
    const exact = providerMetadata?.find(({ provider }) => provider.toLowerCase() === normalized);
    if (exact) return exact;

    const slug = resolveLitellmProviderSlug(storedProvider);
    const matches = providerMetadata?.filter(({ litellm_provider }) => litellm_provider === slug);
    if (matches?.length === 1) return matches[0];

    const labels = providerMetadata?.filter(
      ({ provider_display_name }) => provider_display_name.toLowerCase() === normalized,
    );
    return labels?.length === 1 ? labels[0] : undefined;
  };

  const applyProviderSelection = (provider: string | null) => {
    const previousProvider = typeof pickedProvider === "string" ? pickedProvider : selectedProvider;
    form.setValue("custom_llm_provider", provider, { shouldDirty: true, shouldValidate: true });
    setSelectedProvider(provider);
    if (provider === previousProvider) return;

    providerMetadata
      ?.find((option) => option.provider === previousProvider)
      ?.credential_fields.forEach(({ key }) => form.setValue(key, undefined));
    form.setValue("model", []);
    form.setValue("model_name", undefined);
    form.setValue("custom_model_name", undefined);
    form.setValue("model_mappings", []);
  };

  const handleProviderChange = (provider: string | null) => {
    const credentialProvider = providerForCredential(selectedCredentialName);
    const nextProvider = providerMetadata?.find((option) => option.provider === provider);
    if (credentialProvider && credentialProvider.litellm_provider !== nextProvider?.litellm_provider) {
      form.setValue("litellm_credential_name", null, { shouldDirty: true });
    }
    applyProviderSelection(provider);
  };

  const handleCredentialChange = (value: string | null) => {
    const name = value || null;
    form.clearErrors("litellm_credential_name");
    form.setValue("litellm_credential_name", name, { shouldDirty: true });
    const provider = providerForCredential(name);
    if (provider) applyProviderSelection(provider.provider);
  };

  const credentialLoadErrorId = credentialsError || retryingCredentials ? "credential-options-error" : undefined;
  const providerLoadErrorId = providerMetadataError || retryingProviders ? "provider-options-error" : undefined;

  const isAdmin = all_admin_roles.includes(userRole);
  const isTeamAdmin = isUserTeamAdminForAnyTeam(teams, userId ?? "");
  // Same owner the Auto-Routers tab uses, so the two creation forms cannot disagree about
  // who has to name a team. This form is only reachable when creation is allowed at all.
  const createScope = modelCreationScope(
    { userRole, userID: userId, isViewOnly },
    { teams, disabledForInternalUsers: false },
  );
  const requiresTeamScope = createScope === "team-required";

  return (
    <>
      <h2 className="mb-4 text-2xl font-semibold text-foreground">{t("addModel")}</h2>

      <FormProvider {...form}>
        <MountedFormProvider value={{ control: form.control, registry }}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit().then((submitted) => {
                if (submitted) {
                  setTeamAdminSelectedTeam(null);
                }
              });
            }}
          >
            <fieldset disabled={isSubmitting} className="min-w-0">
              {requiresTeamScope && (
                <>
                  <MountedFormField
                    label={labelWithHint(t("selectTeam"), t("teamForModel"))}
                    name="team_id"
                    required
                    rules={{ validate: { required: requiredRule(t("selectTeamToContinue")) } }}
                    className="mb-4"
                  >
                    {(control) => (
                      <TeamDropdown
                        {...teamDropdownCopy}
                        id={control.id}
                        aria-required={control["aria-required"] === "true" || undefined}
                        aria-invalid={control["aria-invalid"] === "true" || undefined}
                        aria-describedby={control["aria-describedby"]}
                        value={control.value as string | undefined}
                        onChange={(value) => {
                          control.onChange(value);
                          setTeamAdminSelectedTeam(value);
                        }}
                      />
                    )}
                  </MountedFormField>
                  {!teamAdminSelectedTeam && (
                    <Alert variant="info" className="mb-4">
                      <Info />
                      <AlertTitle>{t("teamSelectionRequired")}</AlertTitle>
                      <AlertDescription>{t("teamAdminSelection")}</AlertDescription>
                    </Alert>
                  )}
                </>
              )}
              {(isAdmin || (isTeamAdmin && teamAdminSelectedTeam)) && (
                <>
                  <MountedFormField
                    label={t("existingCredentials")}
                    name="litellm_credential_name"
                    defaultValue={null}
                    className="mb-4"
                  >
                    {(control) => (
                      <>
                        <SearchSelect
                          inputId={control.id}
                          aria-invalid={control["aria-invalid"]}
                          aria-describedby={
                            [control["aria-describedby"], credentialLoadErrorId].filter(Boolean).join(" ") || undefined
                          }
                          placeholder={credentialsLoading ? t("loadingCredentials") : t("credentialPlaceholder")}
                          options={credentialSelectOptions}
                          disabled={credentialsLoading || isProviderMetadataLoading}
                          value={typeof control.value === "string" ? control.value : null}
                          onValueChange={handleCredentialChange}
                        />
                        {credentialLoadErrorId && (
                          <div className="flex flex-wrap items-center gap-2">
                            <FieldError id={credentialLoadErrorId}>{t("credentialLoadFailed")}</FieldError>
                            {onRetryCredentials && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={retryingCredentials}
                                focusableWhenDisabled
                                aria-busy={retryingCredentials}
                                onClick={() => void retryLookup(control.id, onRetryCredentials, setRetryingCredentials)}
                              >
                                <LoadingButtonIcon loading={retryingCredentials} />
                                {t("retryCredentials")}
                              </Button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </MountedFormField>
                  <MountedFormField
                    label={labelWithHint(t("provider"), t("providerExample"))}
                    name="custom_llm_provider"
                    required
                    rules={{ validate: { required: requiredRule(t("required")) } }}
                    className="mb-4"
                  >
                    {(control) => (
                      <>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <div className="min-w-0 flex-1">
                            <SearchSelect
                              inputId={control.id}
                              aria-required={control["aria-required"]}
                              aria-invalid={control["aria-invalid"]}
                              aria-describedby={
                                [control["aria-describedby"], providerLoadErrorId].filter(Boolean).join(" ") ||
                                undefined
                              }
                              options={providerOptions}
                              emptyText={t("noProviders")}
                              disabled={isProviderMetadataLoading}
                              placeholder={isProviderMetadataLoading ? t("loadingProviders") : t("selectProvider")}
                              value={typeof control.value === "string" ? control.value : null}
                              onValueChange={handleProviderChange}
                            />
                          </div>
                          {canCreateCredential && !isViewOnly && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!canQueryModels || availableModels.isFetching}
                              focusableWhenDisabled={availableModels.isFetching}
                              aria-busy={availableModels.isFetching}
                              onClick={() => void fetchAvailableModels()}
                            >
                              <LoadingButtonIcon loading={availableModels.isFetching} />
                              {t("fetchAvailableModels")}
                            </Button>
                          )}
                        </div>
                        {providerLoadErrorId && (
                          <div className="flex flex-wrap items-center gap-2">
                            <FieldError id={providerLoadErrorId}>{t("providerLoadFailed")}</FieldError>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={retryingProviders}
                              focusableWhenDisabled
                              aria-busy={retryingProviders}
                              onClick={() => void retryLookup(control.id, retryProviderMetadata, setRetryingProviders)}
                            >
                              <LoadingButtonIcon loading={retryingProviders} />
                              {t("retryProviders")}
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </MountedFormField>
                  <LiteLLMModelNameField
                    selectedProvider={selectedProvider}
                    providerModels={providerModels}
                    discoveredModels={selectedModelOptions}
                    forceDiscoveredModelPicker={availableModels.data !== undefined}
                    getPlaceholder={getPlaceholder}
                  />
                  <DecisionModelNote catalog={decisionCatalog} litellmProvider={pickedLitellmProvider} />

                  {/* Conditionally Render "Public Model Name" */}
                  <ConditionalPublicModelName
                    discoveredModels={selectedModelOptions ?? []}
                    renderPricing={pricingAvailable ? renderPricing : undefined}
                  />
                  {pricingInput && hasDraftPricing && (
                    <p className="text-xs text-muted-foreground">{t("pricingDraftSettings")}</p>
                  )}
                  {pricingInput && <ModelPricingRecovery lookup={pricing} />}

                  {/* Select Mode */}
                  <MountedFormField
                    label={t("mode")}
                    name="mode"
                    className="mb-4"
                    help={
                      <>
                        <strong>{t("optional")}</strong>
                        {t("healthCheckMode")}{" "}
                        <a href="https://docs.litellm.ai/docs/proxy/health#health" target="_blank" rel="noreferrer">
                          {t("learnMore")}
                        </a>
                      </>
                    }
                  >
                    {(control) => (
                      <Select
                        items={modes}
                        value={(control.value as string | undefined) ?? null}
                        onValueChange={control.onChange}
                      >
                        <SelectTrigger
                          id={control.id}
                          className="w-full"
                          aria-describedby={control["aria-describedby"]}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {modes.map((mode) => (
                            <SelectItem key={mode.value} value={mode.value}>
                              {mode.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </MountedFormField>

                  {/* Only show provider specific fields if no credentials selected */}
                  {!selectedCredentialName && (
                    <>
                      <ProviderSpecificFields
                        selectedProvider={selectedProvider}
                        hiddenFieldKeys={hiddenInlineFieldKeys.length > 0 ? hiddenInlineFieldKeys : undefined}
                        context="model"
                        onAuthTypeChange={setSelectedAuthTypeId}
                        onCreateCredential={canCreateCredential ? openCredentialModal : undefined}
                      />
                      {canCreateFederatedCredential && (
                        <div className="mb-4 flex flex-col items-start gap-2">
                          <span className="text-sm text-muted-foreground">{t("federationExplanation")}</span>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setIsFederatedCredentialModalOpen(true)}
                          >
                            {t("useFederation")}
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                  <div className="flex items-center my-4">
                    <div className="grow border-t border-border"></div>
                    <span className="px-4 text-muted-foreground text-sm">{t("additionalModelSettings")}</span>
                    <div className="grow border-t border-border"></div>
                  </div>
                  {/* Team-only Model Switch - Only show for proxy admins, not team admins */}
                  {(isAdmin || !isTeamAdmin) && (
                    <Field className="mb-4">
                      <FieldLabel htmlFor="team-byok-enabled">
                        {labelWithHint(t("teamByokModel"), t("teamByokHint"))}
                      </FieldLabel>
                      <SimpleTooltip content={!premiumUser ? t("teamByokPremium") : ""} side="top">
                        <span className="inline-flex">
                          <Switch
                            id="team-byok-enabled"
                            checked={isTeamOnly}
                            onCheckedChange={(checked) => {
                              setIsTeamOnly(checked);
                              if (!checked) {
                                form.setValue("team_id", undefined);
                              }
                            }}
                            disabled={!premiumUser}
                            aria-label={t("teamByokModel")}
                          />
                        </span>
                      </SimpleTooltip>
                    </Field>
                  )}

                  {/* Conditional Team Selection */}
                  {isTeamOnly && !requiresTeamScope && (
                    <MountedFormField
                      label={labelWithHint(t("selectTeam"), t("modelTeamAccess"))}
                      name="team_id"
                      className="mb-4"
                      required={isTeamOnly && !isAdmin}
                      rules={
                        isTeamOnly && !isAdmin ? { validate: { required: requiredRule(t("teamRequired")) } } : undefined
                      }
                    >
                      {(control) => (
                        <TeamDropdown
                          {...teamDropdownCopy}
                          id={control.id}
                          aria-required={control["aria-required"] === "true" || undefined}
                          aria-invalid={control["aria-invalid"] === "true" || undefined}
                          aria-describedby={control["aria-describedby"]}
                          value={control.value as string | undefined}
                          onChange={control.onChange}
                          disabled={!premiumUser}
                        />
                      )}
                    </MountedFormField>
                  )}
                  {isAdmin && (
                    <>
                      <MountedFormField
                        label={labelWithHint(t("modelAccessGroup"), t("modelAccessGroupHint"))}
                        name="model_access_group"
                        className="mb-4"
                      >
                        {(control) => (
                          <AccessGroupTagsCombobox
                            id={control.id}
                            value={control.value as string[] | undefined}
                            onChange={control.onChange}
                            options={modelAccessGroups}
                            ariaInvalid={control["aria-invalid"] ? true : undefined}
                            ariaDescribedBy={control["aria-describedby"]}
                          />
                        )}
                      </MountedFormField>
                    </>
                  )}
                  <AdvancedSettings
                    showAdvancedSettings={showAdvancedSettings}
                    setShowAdvancedSettings={setShowAdvancedSettings}
                    teams={teams}
                    guardrailsList={guardrailsList || []}
                    tagsList={tagsList || {}}
                    accessToken={accessToken || ""}
                  />
                </>
              )}
            </fieldset>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <SimpleTooltip content={t("githubHelp")}>
                <a href="https://github.com/BerriAI/litellm/issues" className="text-sm text-primary hover:underline">
                  {t("needHelp")}
                </a>
              </SimpleTooltip>
              <div className="flex flex-wrap gap-2">
                <Button
                  ref={testConnectionButton}
                  type="button"
                  variant="outline"
                  data-testid="test-connect-btn"
                  onClick={handleTestConnection}
                  disabled={isSubmitting || isTestingConnection}
                  focusableWhenDisabled={isTestingConnection}
                  aria-busy={isTestingConnection}
                >
                  <LoadingButtonIcon loading={isTestingConnection} />
                  {modelCount > 1 ? t("testSelectedConnections", { count: modelCount }) : t("testConnection")}
                </Button>
                <Button
                  data-testid="add-model-btn"
                  type="submit"
                  disabled={isSubmitting || isTestingConnection}
                  focusableWhenDisabled={isSubmitting}
                  aria-busy={isSubmitting}
                >
                  <LoadingButtonIcon loading={isSubmitting} />
                  {t("addModel")}
                </Button>
              </div>
            </div>
          </form>
        </MountedFormProvider>
      </FormProvider>

      {isCredentialModalOpen && (
        <CredentialModal
          open
          mode="add"
          initialProvider={selectedProvider}
          initialAuthTypeId={credentialModalAuthTypeId}
          providerLocked
          onCancel={() => setIsCredentialModalOpen(false)}
          onSubmit={handleCreateCredential}
        />
      )}
      {isFederatedCredentialModalOpen && (
        <CredentialModal
          open
          mode="add"
          initialProvider={selectedProvider}
          initialAuthMethod="federation"
          providerLocked
          onCancel={() => setIsFederatedCredentialModalOpen(false)}
          onSubmit={handleCreateCredential}
        />
      )}
      <Dialog
        open={isActive && connectionResults !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConnectionResults(null);
          }
        }}
      >
        <DialogContent
          finalFocus={testConnectionButton}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[700px]"
        >
          <DialogHeader>
            <DialogTitle>{t("connectionResults")}</DialogTitle>
          </DialogHeader>
          {connectionResults && <ConnectionErrorDisplay results={connectionResults} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConnectionResults(null)}>
              {t("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AddModelForm;
