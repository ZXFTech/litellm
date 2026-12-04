"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { Segmented } from "@/app/(dashboard)/usage/_components/components/overview/Primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  type CatalogModel,
  loadModelMetadata,
  loadProviderCatalog,
  modelCapabilities,
  parameterNames,
  strings,
} from "./catalog";
import { getProviderParameterInfo } from "./parameterInfo";

const VIEW_OPTIONS = [
  { value: "parameters", label: "Parameters" },
  { value: "json", label: "JSON" },
] as const;

type View = (typeof VIEW_OPTIONS)[number]["value"];

const LOCAL_IMAGE_PARAMETERS = {
  prompt: { type: "string", description: "Describes the image. Use at most 1,500 characters." },
  n: { type: "integer", description: "Number of images. This deployment accepts only 1." },
  size: { type: "string", description: "Width x height. Each dimension must be a multiple of 8 between 512 and 2048." },
};

function parameterInfo(name: string, model: CatalogModel, mode?: string) {
  if (model.id === "minimax_image/image-01" && Object.hasOwn(LOCAL_IMAGE_PARAMETERS, name)) {
    return LOCAL_IMAGE_PARAMETERS[name as keyof typeof LOCAL_IMAGE_PARAMETERS];
  }
  return (
    getProviderParameterInfo(name, mode) ?? {
      type: "Unspecified",
      description: "Purpose not documented by the gateway.",
    }
  );
}

function ModelDetails({ model, view, setView }: { model: CatalogModel; view: View; setView: (view: View) => void }) {
  const details = useQuery({
    queryKey: ["provider-configuration", "model", model.provider, model.id, model.metadata],
    queryFn: ({ signal }) => loadModelMetadata(model, signal),
  });
  const metadata = details.data ?? model.metadata;
  const mode = typeof metadata.mode === "string" ? metadata.mode : undefined;
  const capabilities = modelCapabilities(metadata);

  const reasoningEfforts = Array.isArray(metadata.reasoning_effort_levels)
    ? strings(metadata.reasoning_effort_levels)
    : null;
  const enabledCapabilities = Object.keys(capabilities).filter(
    (key) => capabilities[key] === true && (reasoningEfforts === null || !key.endsWith("_reasoning_effort")),
  );
  const parameters = parameterNames(model, metadata).map((name) => ({ name, ...parameterInfo(name, model, mode) }));
  const configuration = {
    model: model.id,
    provider: model.provider,
    mode: mode ?? null,
    capabilities,
    reasoning_effort_levels: reasoningEfforts,
    parameters,
  };

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold wrap-anywhere">{model.id}</h2>
          {mode && <p className="text-sm text-muted-foreground">{mode.replaceAll("_", " ")}</p>}
        </div>
        <Segmented label="Model details format" value={view} options={VIEW_OPTIONS} onChange={setView} />
      </CardHeader>
      <CardContent className="space-y-5">
        {details.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading model details…
          </p>
        )}
        {details.isError && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              Could not load the full model details.
            </p>
            <Button variant="outline" size="sm" onClick={() => void details.refetch()} disabled={details.isFetching}>
              Retry
            </Button>
          </div>
        )}
        {view === "json" ? (
          <pre
            tabIndex={0}
            aria-label="Model configuration JSON"
            className="max-h-[32rem] overflow-auto rounded-lg bg-muted p-4 text-xs"
          >
            <code>{JSON.stringify(configuration, null, 2)}</code>
          </pre>
        ) : (
          <>
            <section aria-labelledby="provider-model-capabilities" className="space-y-2">
              <h3 id="provider-model-capabilities" className="font-medium">
                Capabilities
              </h3>
              {enabledCapabilities.length ? (
                <div className="flex flex-wrap gap-2">
                  {enabledCapabilities.map((capability) => (
                    <Badge variant="secondary" key={capability}>
                      {capability.slice(9).replaceAll("_", " ")}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No additional capabilities are listed for this model.</p>
              )}
              {reasoningEfforts && reasoningEfforts.length > 0 && (
                <p className="text-sm text-muted-foreground">Reasoning effort levels: {reasoningEfforts.join(", ")}</p>
              )}
            </section>
            <section aria-labelledby="provider-model-parameters" className="space-y-2">
              <h3 id="provider-model-parameters" className="font-medium">
                Request parameters
              </h3>
              {parameters.length ? (
                <Table aria-labelledby="provider-model-parameters">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Parameter</TableHead>
                      <TableHead className="min-w-20">Type</TableHead>
                      <TableHead>Purpose</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parameters.map(({ name, type, description }) => (
                      <TableRow key={name}>
                        <TableCell className="whitespace-normal">
                          <code className="wrap-anywhere">{name}</code>
                        </TableCell>
                        <TableCell className="break-normal whitespace-normal">{type}</TableCell>
                        <TableCell className="whitespace-normal">{description}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                !details.isPending && (
                  <p className="text-sm text-muted-foreground">
                    The gateway does not list request parameters for this model and API mode.
                  </p>
                )
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function ProviderConfigurationPage() {
  const { accessToken, userId } = useAuthorized();
  const providers = useProviderFields();
  const catalog = useQuery({
    queryKey: ["provider-configuration", "catalog", userId],
    queryFn: ({ signal }) => loadProviderCatalog(signal),
    enabled: Boolean(accessToken),
  });
  const [provider, setProvider] = useState("");
  const [modelId, setModelId] = useState("");
  const [view, setView] = useState<View>("parameters");
  const models = catalog.data?.get(provider);
  const model = models?.find(({ id }) => id === modelId);

  const providerOptions = [...(catalog.data?.keys() ?? [])]
    .map((id) => ({
      id,
      label:
        providers.data?.find(({ litellm_provider }) => litellm_provider === id)?.provider_display_name ??
        (id === "minimax_image" ? "MiniMax Image" : id),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Provider Configuration</h1>
      <Card>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="configured-provider" className="block text-sm font-medium">
              Provider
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
                Select a provider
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
              Loading providers…
            </p>
          )}
          {catalog.isError && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-destructive">
                Could not load the provider catalog.
              </p>
              <Button variant="outline" size="sm" onClick={() => void catalog.refetch()} disabled={catalog.isFetching}>
                Retry
              </Button>
            </div>
          )}
          {catalog.isSuccess && !providerOptions.length && (
            <p className="text-sm text-muted-foreground">No model providers are configured.</p>
          )}
          {models && (
            <section aria-labelledby="provider-models" className="space-y-2">
              <h2 id="provider-models" className="text-sm font-medium">
                Models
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
                <p className="text-sm text-muted-foreground">No models are listed for this provider.</p>
              )}
            </section>
          )}
        </CardContent>
      </Card>
      {model ? (
        <ModelDetails model={model} view={view} setView={setView} />
      ) : (
        models &&
        models.length > 0 && <p className="text-sm text-muted-foreground">Select a model to view its configuration.</p>
      )}
    </div>
  );
}
