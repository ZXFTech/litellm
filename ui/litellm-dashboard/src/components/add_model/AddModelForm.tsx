import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { useGuardrails } from "@/app/(dashboard)/hooks/guardrails/useGuardrails";
import { useTags } from "@/app/(dashboard)/hooks/tags/useTags";
import { all_admin_roles, isUserTeamAdminForAnyTeam } from "@/utils/roles";
import { modelCreationScope } from "@/utils/modelPermissions";
import { Switch } from "@/components/ui/switch";
import { Field, FieldLabel } from "@/components/ui/field";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect, type SearchSelectOption } from "@/components/shared/SearchSelect";
import { credentialOptions } from "@/components/shared/credentialOptions";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/Alert";
import { Button } from "@/components/ui/button";
import React, { useEffect, useMemo, useState } from "react";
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
import { resolveLitellmProviderSlug } from "../provider_info_helpers";
import AccessGroupTagsCombobox from "./AccessGroupTagsCombobox";
import AdvancedSettings from "./advanced_settings";
import ConditionalPublicModelName from "./conditional_public_model_name";
import LiteLLMModelNameField from "./litellm_model_name";
import ConnectionErrorDisplay from "./model_connection_test";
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
  selectedProvider: string | null;
  setSelectedProvider: (provider: string | null) => void;
  providerModels: string[];
  getPlaceholder: (provider: string) => string;
  showAdvancedSettings: boolean;
  setShowAdvancedSettings: (show: boolean) => void;
  teams: Team[] | null;
  credentials: CredentialItem[];
  hideInlineApiKey?: boolean;
  decisionCatalog: DecisionCatalog;
}

const connectionTestModelName = (values: MountedFormValues): string | undefined => {
  const named = values.model_name || values.model;
  if (Array.isArray(named)) {
    return named.join(", ");
  }
  return typeof named === "string" ? named : undefined;
};

const AddModelForm: React.FC<AddModelFormProps> = ({
  form,
  registry,
  mountedValues,
  handleOk,
  selectedProvider,
  setSelectedProvider,
  providerModels,
  getPlaceholder,
  showAdvancedSettings,
  setShowAdvancedSettings,
  teams,
  credentials,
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
  const [testMode, setTestMode] = useState<string>("chat");
  const [isResultModalVisible, setIsResultModalVisible] = useState<boolean>(false);
  const [isTestingConnection, setIsTestingConnection] = useState<boolean>(false);
  // Using a unique ID to force the ConnectionErrorDisplay to remount and run a fresh test
  const [connectionTestId, setConnectionTestId] = useState<string>("");

  const { accessToken, userRole, premiumUser, userId, isViewOnly } = useAuthorized();
  const {
    data: providerMetadata,
    isLoading: isProviderMetadataLoading,
    error: providerMetadataError,
  } = useProviderFields();
  const { data: guardrailsData } = useGuardrails();
  const guardrailsList = guardrailsData?.guardrails.map((g) => g.guardrail_name);
  const { data: tagsList } = useTags();
  const credentialName = useWatch({ control: form.control, name: "litellm_credential_name" });
  const selectedCredentialName = typeof credentialName === "string" ? credentialName : null;
  const pickedProvider = useWatch({ control: form.control, name: "custom_llm_provider" });
  const apiBase = useWatch({ control: form.control, name: "api_base" });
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
      toast.error(t("credentialRequired"));
    }
    return missing;
  };

  const handleSubmit = async () => (rejectMissingCredential() ? false : handleOk());

  const handleTestConnection = async () => {
    if (rejectMissingCredential() || !(await form.trigger(registry.mountedNames() as string[]))) {
      return;
    }
    setIsTestingConnection(true);
    setConnectionTestId(`test-${Date.now()}`);
    setIsResultModalVisible(true);
  };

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
  const catalogScope = {
    provider: pickedLitellmProvider ?? "",
    api_base: !selectedCredentialName && typeof apiBase === "string" ? apiBase.trim() || undefined : undefined,
    credential_name: selectedCredentialName ?? undefined,
  };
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
    form.setValue("litellm_credential_name", name, { shouldDirty: true });
    const provider = providerForCredential(name);
    if (provider) applyProviderSelection(provider.provider);
  };

  const providerMetadataErrorText = providerMetadataError
    ? providerMetadataError instanceof Error
      ? providerMetadataError.message
      : t("providerLoadFailed")
    : null;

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

      <Card>
        <CardContent>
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
                <>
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
                          <SearchSelect
                            inputId={control.id}
                            placeholder={t("credentialPlaceholder")}
                            options={credentialSelectOptions}
                            disabled={isProviderMetadataLoading}
                            value={typeof control.value === "string" ? control.value : null}
                            onValueChange={handleCredentialChange}
                          />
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
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="min-w-0 flex-1">
                              <SearchSelect
                                inputId={control.id}
                                options={providerOptions}
                                emptyText={providerMetadataErrorText ?? t("noProviders")}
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
                                onClick={() => void availableModels.refetch()}
                              >
                                {availableModels.isFetching ? t("fetchingModels") : t("fetchAvailableModels")}
                              </Button>
                            )}
                          </div>
                        )}
                      </MountedFormField>
                      {availableModels.isError && (
                        <p role="alert" className="mb-3 text-sm text-destructive">
                          {extractProxyErrorMessage(availableModels.error)}
                        </p>
                      )}
                      {availableModels.isSuccess && (
                        <p role="status" className="mb-3 text-sm text-muted-foreground">
                          {availableModels.data.length === 0
                            ? t("noAvailableModels")
                            : t("availableModelCount", { count: availableModels.data.length })}
                        </p>
                      )}
                      <LiteLLMModelNameField
                        selectedProvider={selectedProvider}
                        providerModels={providerModels}
                        discoveredModels={selectedModelOptions}
                        forceDiscoveredModelPicker={availableModels.data !== undefined}
                        getPlaceholder={getPlaceholder}
                      />
                      <DecisionModelNote catalog={decisionCatalog} litellmProvider={pickedLitellmProvider} />

                      {/* Conditionally Render "Public Model Name" */}
                      <ConditionalPublicModelName discoveredModels={selectedModelOptions ?? []} />

                      {/* Select Mode */}
                      <MountedFormField label={t("mode")} name="mode" className="mb-1">
                        {(control) => (
                          <Select
                            items={modes}
                            value={(control.value as string | undefined) ?? null}
                            onValueChange={(value: string | null) => {
                              control.onChange(value);
                              setTestMode(value ?? "");
                            }}
                          >
                            <SelectTrigger id={control.id} className="w-full" aria-label={t("mode")}>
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
                      <div className="grid grid-cols-12">
                        <div className="col-span-5" />
                        <div className="col-span-5">
                          <p className="text-sm mb-5 mt-1">
                            <strong>{t("optional")}</strong>
                            {t("healthCheckMode")}{" "}
                            <a
                              href="https://docs.litellm.ai/docs/proxy/health#health"
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary hover:underline"
                            >
                              {t("learnMore")}
                            </a>
                          </p>
                        </div>
                      </div>

                      {/* Only show provider specific fields if no credentials selected */}
                      {!selectedCredentialName && (
                        <>
                          <ProviderSpecificFields
                            selectedProvider={selectedProvider}
                            hiddenFieldKeys={hideInlineApiKey ? ["api_key"] : undefined}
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
                          <FieldLabel>{labelWithHint(t("teamByokModel"), t("teamByokHint"))}</FieldLabel>
                          <SimpleTooltip content={!premiumUser ? t("teamByokPremium") : ""} side="top">
                            <span className="inline-flex">
                              <Switch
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
                            isTeamOnly && !isAdmin
                              ? { validate: { required: requiredRule(t("teamRequired")) } }
                              : undefined
                          }
                        >
                          {(control) => (
                            <TeamDropdown
                              {...teamDropdownCopy}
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
                  <div className="flex justify-between items-center mb-4">
                    <SimpleTooltip content={t("githubHelp")}>
                      <a
                        href="https://github.com/BerriAI/litellm/issues"
                        className="text-sm text-primary hover:underline"
                      >
                        {t("needHelp")}
                      </a>
                    </SimpleTooltip>
                    <div className="space-x-2">
                      <Button
                        variant="outline"
                        data-testid="test-connect-btn"
                        onClick={handleTestConnection}
                        disabled={isTestingConnection}
                        aria-busy={isTestingConnection}
                      >
                        {t("testConnection")}
                      </Button>
                      <Button data-testid="add-model-btn" type="submit">
                        {t("addModel")}
                      </Button>
                    </div>
                  </div>
                </>
              </form>
            </MountedFormProvider>
          </FormProvider>
        </CardContent>
      </Card>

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
      {/* Test Connection Results Modal */}
      <Dialog
        open={isResultModalVisible}
        onOpenChange={(open) => {
          if (!open) {
            setIsResultModalVisible(false);
            setIsTestingConnection(false);
          }
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[700px]">
          <DialogHeader>
            <DialogTitle>{t("connectionResults")}</DialogTitle>
          </DialogHeader>
          {/* Only render the ConnectionErrorDisplay when modal is visible and we have a test ID */}
          {isResultModalVisible && (
            <ConnectionErrorDisplay
              // The key prop tells React to create a fresh component instance when it changes
              key={connectionTestId}
              formValues={mountedValues()}
              accessToken={accessToken}
              testMode={testMode}
              modelName={connectionTestModelName(form.getValues())}
              onClose={() => {
                setIsResultModalVisible(false);
                setIsTestingConnection(false);
              }}
              onTestComplete={() => setIsTestingConnection(false)}
            />
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsResultModalVisible(false);
                setIsTestingConnection(false);
              }}
            >
              {t("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AddModelForm;
