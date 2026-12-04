"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useQueryStates } from "nuqs";
import { useState } from "react";
import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { useTeams } from "@/app/(dashboard)/hooks/teams/useTeams";
import { useUISettings } from "@/app/(dashboard)/hooks/uiSettings/useUISettings";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { ADD_MODEL_PREFILL_PARAMS } from "@/app/(dashboard)/models-and-endpoints/addModelPrefill";
import AddModelPanel from "@/app/(dashboard)/models-and-endpoints/panels/AddModelPanel";
import { Segmented } from "@/app/(dashboard)/usage/_components/components/overview/Primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlTab } from "@/hooks/useUrlTab";
import { useVisitedTabs } from "@/hooks/useVisitedTabs";
import { useAppLocale } from "@/i18n/locale";
import { canCreateModels } from "@/utils/modelPermissions";
import { internalUserRoles, isProxyAdminRole } from "@/utils/roles";
import {
  type CatalogModel,
  loadModelMetadata,
  loadProviderCatalog,
  modelCapabilities,
  parameterNames,
} from "./catalog";
import { type Language, capabilityLabel, copy, modeLabel } from "./copy";
import { getProviderParameterInfo } from "./parameterInfo";
import { getReasoningCapabilities } from "./reasoningCapabilities";
import { managementCopy } from "./managementCopy";
import ProviderManagementPanel from "./ProviderManagementPanel";

type View = "parameters" | "json";
type Labels = (typeof copy)[Language];

const PARAMETERS_TAB = "model-parameters";
const API_KEY_TAB = "api-key-management";
const MANAGEMENT_TAB = "provider-management";
const TABS = [PARAMETERS_TAB, API_KEY_TAB, MANAGEMENT_TAB] as const;

function ReasoningDetails({
  reasoning,
  labels,
}: {
  reasoning: ReturnType<typeof getReasoningCapabilities>;
  labels: Labels;
}) {
  const { output, effort } = reasoning;
  const effortStatus = {
    levels: effort.levels.length ? labels.supported : labels.unsupported,
    partial: labels.partial,
    toggle: labels.toggle,
    unsupported: labels.unsupported,
    unknown: labels.unknown,
  }[effort.kind];

  return (
    <dl className="grid divide-y rounded-lg border bg-background sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      <div className="min-w-0 p-3">
        <dt className="text-sm text-muted-foreground">{labels.reasoning}</dt>
        <dd className="mt-1 text-sm font-medium">{labels[reasoning.reasoning]}</dd>
      </div>
      <div className="min-w-0 p-3">
        <dt className="text-sm text-muted-foreground">{labels.thoughtOutput}</dt>
        <dd className="mt-1 space-y-1 text-sm">
          <span className="font-medium">{labels[output.status]}</span>
          {output.fields.length > 0 && (
            <ul className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              {output.fields.map((field) => (
                <li key={field}>
                  <code className="wrap-anywhere">{field}</code>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </div>
      <div className="min-w-0 p-3">
        <dt className="text-sm text-muted-foreground">{labels.effort}</dt>
        <dd className="mt-1 space-y-1 text-sm">
          {effort.levels.length > 0 && (
            <ul className="flex flex-wrap gap-1">
              {effort.levels.map((level) => (
                <li key={level}>
                  <Badge variant="outline">
                    <code>{level}</code>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {(effort.kind !== "levels" || !effort.levels.length) && <p className="font-medium">{effortStatus}</p>}
          {effort.excluded.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {labels.excludes} <code>{effort.excluded.join(", ")}</code>
            </p>
          )}
        </dd>
      </div>
    </dl>
  );
}

function ModelDetails({
  model,
  language,
  view,
  setView,
}: {
  model: CatalogModel;
  language: Language;
  view: View;
  setView: (view: View) => void;
}) {
  const details = useQuery({
    queryKey: ["provider-configuration", "model", model.provider, model.id, model.metadata],
    queryFn: ({ signal }) => loadModelMetadata(model, signal),
  });
  const labels = copy[language];
  const metadata = details.data ?? model.metadata;
  const mode = typeof metadata.mode === "string" ? metadata.mode : undefined;
  const capabilities = modelCapabilities(metadata);
  const reasoning = getReasoningCapabilities(model.provider, metadata, model.id);
  const enabledCapabilities = Object.keys(capabilities).filter(
    (key) =>
      capabilities[key] === true &&
      !["supports_reasoning", "supports_reasoning_content", "supports_thinking_blocks"].includes(key) &&
      !key.endsWith("_reasoning_effort"),
  );
  const parameters = parameterNames(model, metadata).map((name) => {
    const info = getProviderParameterInfo(name, mode, {
      language,
      provider: model.provider,
      model: model.id,
      metadata,
    });
    return {
      name,
      type: info?.type ?? null,
      description: info?.description ?? null,
      options: info?.options ?? null,
      defaultValue: info?.defaultValue ?? null,
      range: info?.range ?? null,
    };
  });
  const configuration = {
    model: model.id,
    provider: model.provider,
    mode: mode ?? null,
    capabilities,
    reasoning,
    parameters,
  };

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold wrap-anywhere">{model.id}</h2>
          {mode && <p className="text-sm text-muted-foreground">{modeLabel(mode, language)}</p>}
        </div>
        <Segmented<View>
          label={labels.detailsFormat}
          value={view}
          options={[
            { value: "parameters", label: labels.parameters },
            { value: "json", label: "JSON" },
          ]}
          onChange={setView}
        />
      </CardHeader>
      <CardContent className="space-y-5">
        {details.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            {labels.loadingModel}
          </p>
        )}
        {details.isError && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              {labels.modelError}
            </p>
            <Button variant="outline" size="sm" onClick={() => void details.refetch()} disabled={details.isFetching}>
              {labels.retry}
            </Button>
          </div>
        )}
        {view === "json" ? (
          <pre
            tabIndex={0}
            aria-label={labels.jsonLabel}
            className="max-h-[32rem] overflow-auto rounded-lg bg-muted p-4 text-xs"
          >
            <code>{JSON.stringify(configuration, null, 2)}</code>
          </pre>
        ) : (
          <>
            <section aria-labelledby="provider-model-capabilities" className="space-y-3">
              <h3 id="provider-model-capabilities" className="font-medium">
                {labels.capabilities}
              </h3>
              <ReasoningDetails reasoning={reasoning} labels={labels} />
              {enabledCapabilities.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {enabledCapabilities.map((capability) => (
                    <Badge variant="secondary" key={capability}>
                      {capabilityLabel(capability, language)}
                    </Badge>
                  ))}
                </div>
              )}
            </section>
            <section aria-labelledby="provider-model-parameters" className="space-y-2">
              <h3 id="provider-model-parameters" className="font-medium">
                {labels.requestParameters}
              </h3>
              {parameters.length ? (
                <Table aria-labelledby="provider-model-parameters">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-16">{labels.parameter}</TableHead>
                      <TableHead className="min-w-20">{labels.type}</TableHead>
                      <TableHead>{labels.purpose}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parameters.map(({ name, type, description, options, defaultValue, range }) => (
                      <TableRow key={name}>
                        <TableCell className="align-top whitespace-normal">
                          <code className="wrap-anywhere">{name}</code>
                        </TableCell>
                        <TableCell className="align-top break-normal whitespace-normal">
                          {type ?? labels.unknown}
                        </TableCell>
                        <TableCell className="align-top whitespace-normal">
                          <p>{description ?? labels.unknown}</p>
                          <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            <div className="flex flex-wrap gap-x-1">
                              <dt className="font-medium">{labels.options}</dt>
                              <dd className="text-muted-foreground wrap-anywhere">
                                {options === null
                                  ? labels.unknown
                                  : options.length
                                    ? options.map(String).join(", ")
                                    : labels.unsupported}
                              </dd>
                            </div>
                            <div className="flex flex-wrap gap-x-1">
                              <dt className="font-medium">{labels.defaultValue}</dt>
                              <dd className="text-muted-foreground wrap-anywhere">
                                {defaultValue === null ? labels.unknown : String(defaultValue)}
                              </dd>
                            </div>
                            <div className="flex flex-wrap gap-x-1">
                              <dt className="font-medium">{labels.range}</dt>
                              <dd className="text-muted-foreground wrap-anywhere">{range ?? labels.unknown}</dd>
                            </div>
                          </dl>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                !details.isPending && <p className="text-sm text-muted-foreground">{labels.noParameters}</p>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function ProviderConfigurationPage() {
  const { accessToken, userId, userRole, isViewOnly } = useAuthorized();
  const { data: teams } = useTeams();
  const { data: uiSettings } = useUISettings();
  const canCreate = canCreateModels(
    { userRole, userID: userId, isViewOnly },
    {
      teams: teams ?? null,
      disabledForInternalUsers:
        internalUserRoles.includes(userRole ?? "") && uiSettings?.values?.disable_model_add_for_internal_users === true,
    },
  );
  const [requestedTab, setRequestedTab] = useUrlTab(TABS, PARAMETERS_TAB);
  const [, setPrefillParams] = useQueryStates(ADD_MODEL_PREFILL_PARAMS);
  const canManageProviders = !isViewOnly && isProxyAdminRole(userRole ?? "");
  const allowedTab = (tab: string) => {
    if (tab === API_KEY_TAB && canCreate) return API_KEY_TAB;
    if (tab === MANAGEMENT_TAB && canManageProviders) return MANAGEMENT_TAB;
    return PARAMETERS_TAB;
  };
  const activeTab = allowedTab(requestedTab);
  const { onTabChange: recordTab, hasVisited } = useVisitedTabs(activeTab);
  const providers = useProviderFields();
  const catalog = useQuery({
    queryKey: ["provider-configuration", "catalog", userId],
    queryFn: ({ signal }) => loadProviderCatalog(signal),
    enabled: Boolean(accessToken) && activeTab === PARAMETERS_TAB,
  });
  const [provider, setProvider] = useState("");
  const [modelId, setModelId] = useState("");
  const [managedProviderId, setManagedProviderId] = useState<string>();
  const [view, setView] = useState<View>("parameters");
  const { locale: language } = useAppLocale();
  const labels = copy[language];
  const models = catalog.data?.get(provider);
  const model = models?.find(({ id }) => id === modelId);

  const providerOptions = [...(catalog.data?.keys() ?? [])]
    .map((id) => ({
      id,
      label:
        providers.data?.find(({ litellm_provider }) => litellm_provider === id)?.provider_display_name ??
        (id === "minimax_image" ? labels.imageProvider : id),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, language));

  const handleTabChange = (tab: string) => {
    setRequestedTab(allowedTab(tab));
    if (activeTab === API_KEY_TAB && tab !== API_KEY_TAB) {
      recordTab(API_KEY_TAB);
      void setPrefillParams(null);
    }
  };

  return (
    <div
      lang={language}
      className="mx-auto flex w-[calc(100%-2rem)] max-w-[1200px] flex-col gap-5 py-6 lg:w-[calc(100%-3rem)] min-[1600px]:w-[calc(100%-4rem)]"
    >
      <h1 className="text-2xl font-semibold tracking-tight">{labels.title}</h1>
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <div className="border-b">
          <TabsList variant="line" aria-label={labels.title}>
            <TabsTrigger value={PARAMETERS_TAB}>{labels.modelParameters}</TabsTrigger>
            {canCreate && <TabsTrigger value={API_KEY_TAB}>{labels.addModel}</TabsTrigger>}
            {canManageProviders && <TabsTrigger value={MANAGEMENT_TAB}>{managementCopy[language].tab}</TabsTrigger>}
          </TabsList>
        </div>
        <TabsContent value={PARAMETERS_TAB} className="space-y-5 pt-4">
          <Card>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <label htmlFor="configured-provider" className="block text-sm font-medium">
                  {labels.provider}
                </label>
                <NativeSelect
                  id="configured-provider"
                  className="w-full sm:w-72"
                  value={provider}
                  disabled={providerOptions.length === 0}
                  onChange={(event) => {
                    setProvider(event.currentTarget.value);
                    setModelId("");
                  }}
                >
                  <NativeSelectOption value="" disabled>
                    {labels.selectProvider}
                  </NativeSelectOption>
                  {providerOptions.map(({ id, label }) => (
                    <NativeSelectOption key={id} value={id}>
                      {label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              {catalog.isPending && (
                <p role="status" className="text-sm text-muted-foreground">
                  {labels.loadingProviders}
                </p>
              )}
              {catalog.isError && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role="alert" className="text-sm text-destructive">
                    {labels.providerError}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void catalog.refetch()}
                    disabled={catalog.isFetching}
                  >
                    {labels.retry}
                  </Button>
                </div>
              )}
              {catalog.isSuccess && !providerOptions.length && (
                <p className="text-sm text-muted-foreground">{labels.noProviders}</p>
              )}
              {models && (
                <section aria-labelledby="provider-models" className="space-y-2">
                  <h2 id="provider-models" className="text-sm font-medium">
                    {labels.models}
                  </h2>
                  {models.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {models.map(({ id }) => (
                        <Button
                          key={id}
                          variant="outline"
                          size="sm"
                          aria-pressed={id === modelId}
                          className="h-auto min-h-8 max-w-full whitespace-normal text-start aria-pressed:border-primary aria-pressed:text-primary"
                          onClick={() => setModelId(id)}
                        >
                          {id === modelId && <Check aria-hidden="true" />}
                          <span className="min-w-0 wrap-anywhere">{id}</span>
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">{labels.noModels}</p>
                  )}
                </section>
              )}
            </CardContent>
          </Card>
          {model ? (
            <ModelDetails model={model} language={language} view={view} setView={setView} />
          ) : (
            models && models.length > 0 && <p className="text-sm text-muted-foreground">{labels.selectModel}</p>
          )}
        </TabsContent>
        {canCreate && (
          <TabsContent value={API_KEY_TAB} className="pt-4" keepMounted={hasVisited(API_KEY_TAB)}>
            <AddModelPanel hideInlineApiKey isActive={activeTab === API_KEY_TAB} />
          </TabsContent>
        )}
        {canManageProviders && (
          <TabsContent value={MANAGEMENT_TAB} className="pt-4">
            <ProviderManagementPanel
              language={language}
              userId={userId}
              selectedId={managedProviderId}
              onSelect={setManagedProviderId}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
