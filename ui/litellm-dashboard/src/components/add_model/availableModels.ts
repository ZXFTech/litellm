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
