import { backgroundFetchClient } from "@/lib/http/api";
import type { paths } from "@/lib/http/schema";
import { getGlobalLitellmHeaderName } from "../networking";

type DiscoveryResponse = paths["/credentials/model-discovery"]["get"]["responses"][200]["content"]["application/json"];

export type AvailableProviderModel = DiscoveryResponse["data"][number];

export async function loadAvailableProviderModels(credentialName: string, accessToken: string, signal: AbortSignal) {
  const { data } = await backgroundFetchClient.GET("/credentials/model-discovery", {
    params: { query: { credential_name: credentialName } },
    headers: { [getGlobalLitellmHeaderName()]: `Bearer ${accessToken}` },
    signal,
  });
  return data?.data ?? [];
}

export function modelOptionsFromSources(
  liveModels: readonly AvailableProviderModel[] | undefined,
  catalogModels: readonly AvailableProviderModel[] | undefined,
): readonly AvailableProviderModel[] | undefined {
  if (!liveModels) return catalogModels?.length ? catalogModels : undefined;
  if (!catalogModels?.length) return liveModels;
  const catalogById = new Map(catalogModels.map((model) => [model.id, model]));
  return liveModels.map((live) => {
    const catalog = catalogById.get(live.id);
    if (!catalog) return live;
    return {
      ...live,
      input_modalities: live.input_modalities?.length ? live.input_modalities : catalog.input_modalities,
      output_modalities: live.output_modalities?.length ? live.output_modalities : catalog.output_modalities,
    };
  });
}
