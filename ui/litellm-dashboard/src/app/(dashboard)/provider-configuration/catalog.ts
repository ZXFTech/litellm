import { backgroundFetchClient } from "@/lib/http/api";
import { ApiError } from "@/lib/http/client";

type Fields = Record<string, unknown>;

export type CatalogModel = {
  id: string;
  provider: string;
  metadata: Fields;
  inCatalog: boolean;
};

function record(value: unknown): Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function string(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

export function buildProviderCatalog(catalogData: unknown, deploymentsData: unknown) {
  const catalog = record(catalogData);
  const deployments = record(deploymentsData).data;
  const deploymentRows = Array.isArray(deployments)
    ? deployments
    : string(record(record(deployments).litellm_params).model)
      ? [deployments]
      : null;
  if (!deploymentRows) throw new Error("The gateway returned an invalid deployment list.");

  const modelsByProvider = new Map<string, Map<string, CatalogModel>>();
  for (const value of deploymentRows) {
    const deployment = record(value);
    const metadata = record(deployment.model_info);
    const params = record(deployment.litellm_params);
    const id = string(params.model);
    if (!id) continue;
    const separator = id.indexOf("/");
    const provider =
      string(params.custom_llm_provider) ??
      string(metadata.litellm_provider) ??
      string(record(catalog[id]).litellm_provider) ??
      (separator > 0 ? id.slice(0, separator) : undefined);
    if (!provider || provider === "auto_router") continue;
    const models = modelsByProvider.get(provider) ?? new Map<string, CatalogModel>();
    if (!id.includes("*")) {
      const prefix = provider + "/";
      const name = id.startsWith(prefix) ? id.slice(prefix.length) : id;
      models.set(name, { id, provider, metadata, inCatalog: false });
    }
    modelsByProvider.set(provider, models);
  }

  for (const [id, value] of Object.entries(catalog)) {
    const metadata = record(value);
    const provider = string(metadata.litellm_provider);
    if (!provider || id.includes("*")) continue;
    const models = modelsByProvider.get(provider);
    if (!models) continue;
    const prefix = provider + "/";
    const name = id.startsWith(prefix) ? id.slice(prefix.length) : id;
    const existing = models.get(name);
    if (!existing?.inCatalog || id.startsWith(prefix)) {
      models.set(name, { id, provider, metadata, inCatalog: true });
    }
  }

  return new Map(
    [...modelsByProvider].map(([provider, models]) => [
      provider,
      [...models.values()].sort((a, b) => a.id.localeCompare(b.id)),
    ]),
  );
}

export async function loadProviderCatalog(signal: AbortSignal) {
  const [{ data: catalog }, { data: deployments }] = await Promise.all([
    backgroundFetchClient.GET("/public/litellm_model_cost_map", {
      params: { query: { catalog_only: true } },
      signal,
    }),
    backgroundFetchClient.GET("/model/info", { signal }),
  ]);
  return buildProviderCatalog(catalog, deployments);
}

export async function loadModelMetadata(model: CatalogModel, signal: AbortSignal): Promise<Fields> {
  if (!model.inCatalog) return model.metadata;
  try {
    const { data } = await backgroundFetchClient.GET("/utils/model_info", {
      params: { query: { model: model.id, custom_llm_provider: model.provider } },
      signal,
    });
    return { ...model.metadata, ...record(record(data).model_info) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return model.metadata;
    throw error;
  }
}

export function modelCapabilities(metadata: Fields) {
  return Object.fromEntries(
    Object.entries(metadata)
      .filter(([key, value]) => key.startsWith("supports_") && typeof value === "boolean")
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

export function parameterNames(model: CatalogModel, metadata: Fields) {
  if (model.id === "minimax_image/image-01") return ["prompt", "n", "size"];
  if (model.provider === "minimax") {
    if (metadata.mode === "audio_speech") return ["input", "voice", "response_format", "speed"];
    if (metadata.mode === "video_generation") {
      return [
        "prompt",
        "input_reference",
        "seconds",
        "size",
        "resolution",
        "duration",
        "ratio",
        "content",
        "callback_url",
        "aigc_watermark",
        "extra",
        "parameters",
      ];
    }
  }
  if (metadata.mode === "chat") {
    return [...new Set(strings(metadata.supported_openai_params))];
  }
  return [];
}
