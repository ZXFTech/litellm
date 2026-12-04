import { backgroundFetchClient } from "@/lib/http/api";
import type { paths } from "@/lib/http/schema";

type ProvidersPath = paths["/provider-catalog/providers"];
type ModelsPath = paths["/provider-catalog/providers/{provider_id}/models"];
type ProviderPath = paths["/provider-catalog/providers/{provider_id}"];
type ModelPath = paths["/provider-catalog/providers/{provider_id}/models/{model_id}"];
type SyncPath = paths["/provider-catalog/providers/{provider_id}/sync"];
type LookupPath = paths["/provider-catalog/models"];

export type ProviderProfile = ProvidersPath["get"]["responses"][200]["content"]["application/json"]["data"][number];
export type CatalogModelDetails = ModelsPath["get"]["responses"][200]["content"]["application/json"]["data"][number];
export type SaveProvider = ProviderPath["put"]["requestBody"]["content"]["application/json"]["profile"];
export type SaveCatalogModel = ModelPath["put"]["requestBody"]["content"]["application/json"];
export type SyncRun = SyncPath["get"]["responses"][200]["content"]["application/json"]["data"][number];

export const providerCatalogKey = ["provider-catalog"] as const;

export async function lookupProviderModels(query: LookupPath["get"]["parameters"]["query"], signal: AbortSignal) {
  const { data } = await backgroundFetchClient.GET("/provider-catalog/models", { params: { query }, signal });
  return data?.data ?? [];
}

export async function listProviders(signal: AbortSignal) {
  const { data } = await backgroundFetchClient.GET("/provider-catalog/providers", { signal });
  return data?.data ?? [];
}

export async function listProviderModels(providerId: string, signal: AbortSignal) {
  const { data } = await backgroundFetchClient.GET("/provider-catalog/providers/{provider_id}/models", {
    params: { path: { provider_id: providerId } },
    signal,
  });
  return data?.data ?? [];
}

export async function saveProvider(providerId: string, body: SaveProvider) {
  const { data } = await backgroundFetchClient.PUT("/provider-catalog/providers/{provider_id}", {
    params: { path: { provider_id: providerId } },
    body: { profile: body },
  });
  return data;
}

export async function saveCatalogModel(providerId: string, modelId: string, body: SaveCatalogModel) {
  const { data } = await backgroundFetchClient.PUT("/provider-catalog/providers/{provider_id}/models/{model_id}", {
    params: { path: { provider_id: providerId, model_id: modelId } },
    body,
  });
  return data;
}

export async function listSyncRuns(providerId: string, signal: AbortSignal) {
  const { data } = await backgroundFetchClient.GET("/provider-catalog/providers/{provider_id}/sync", {
    params: { path: { provider_id: providerId } },
    signal,
  });
  return data?.data ?? [];
}

export async function requestProviderSync(providerId: string) {
  const { data } = await backgroundFetchClient.POST("/provider-catalog/providers/{provider_id}/sync", {
    params: { path: { provider_id: providerId } },
  });
  return data;
}
