import { useState } from "react";
import { AlertTriangle, CircleCheck, Copy, ExternalLink, Info } from "lucide-react";
import { createTranslator } from "use-intl/core";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { type AppLocale, useMessages } from "@/i18n/locale";
import { toast } from "@/lib/toast";
import { testConnectionRequest } from "../networking";
import { prepareModelAddRequest } from "./handle_add_model_submit";
import { addModelMessages } from "./messages";

type RawRequest = {
  raw_request_api_base?: string | null;
  raw_request_body?: unknown;
  raw_request_headers?: Record<string, string> | null;
};

type ConnectionResponse = {
  status: string;
  message?: string;
  result?: {
    error?: string;
    raw_request_typed_dict?: RawRequest;
  };
};

type FailedConnection = {
  model: string;
  status: "error";
  error: string;
  request?: RawRequest;
};

type ModelConnectionResult = { model: string; status: "success" } | FailedConnection;

export type ModelConnectionResults = readonly ModelConnectionResult[];

export async function runModelConnectionTests(
  values: Parameters<typeof prepareModelAddRequest>[0],
  accessToken: string,
  locale: AppLocale,
): Promise<ModelConnectionResults> {
  const t = createTranslator({ locale, messages: addModelMessages[locale] });
  const prepared = await prepareModelAddRequest(values, accessToken, null, locale);
  if (!prepared?.length) {
    return [{ model: t("thisModel"), status: "error", error: t(prepared ? "testRequired" : "testPrepareFailed") }];
  }

  const results: ModelConnectionResult[] = [];
  for (const deployment of prepared) {
    const { litellmParamsObj, modelInfoObj, modelName } = deployment;
    const upstreamModel = litellmParamsObj.model;
    const model = modelName || (typeof upstreamModel === "string" ? upstreamModel : t("thisModel"));

    if (typeof upstreamModel === "string" && upstreamModel.endsWith("/*")) {
      results.push({ model, status: "error", error: t("testWildcardUnsupported") });
      continue;
    }

    try {
      const mode = typeof modelInfoObj.mode === "string" ? modelInfoObj.mode : undefined;
      const response: ConnectionResponse = await testConnectionRequest(
        accessToken,
        litellmParamsObj,
        modelInfoObj,
        mode,
      );
      if (response.status === "success") {
        results.push({ model, status: "success" });
      } else {
        results.push({
          model,
          status: "error",
          error: response.result?.error || response.message || t("unknownError"),
          request: response.result?.raw_request_typed_dict,
        });
      }
    } catch (error) {
      results.push({ model, status: "error", error: error instanceof Error ? error.message : t("unknownError") });
    }
  }

  const successful = results.filter((result) => result.status === "success").length;
  if (successful === results.length) {
    toast.success(results.length === 1 ? t("testSuccessToast") : t("testBatchSuccess", { count: successful }));
  } else if (successful > 0) {
    toast.warning(t("testBatchPartial", { successful, failed: results.length - successful }));
  }

  return results;
}

function formatCurlCommand(request?: RawRequest): string | undefined {
  if (!request?.raw_request_api_base) return undefined;

  const body = JSON.stringify(request.raw_request_body, null, 2);
  const headers = Object.entries(request.raw_request_headers ?? {});
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const parts = [
    "curl -X POST " + quote(request.raw_request_api_base),
    ...headers.map(([key, value]) => "-H " + quote(key + ": " + value)),
    ...(headers.some(([key]) => key.toLowerCase() === "content-type") ? [] : ["-H 'Content-Type: application/json'"]),
    ...(body === undefined ? [] : ["-d " + quote(body)]),
  ];

  return parts.join(" \\\n  ");
}

function ConnectionFailure({ result }: { result: FailedConnection }) {
  const t = useMessages(addModelMessages);
  const [showDetails, setShowDetails] = useState(false);
  const errorMessage =
    result.error
      .split("stack trace:")[0]
      .trim()
      .replace(/^litellm\.(.*?)Error: /, "") || t("unknownError");
  const curlCommand = formatCurlCommand(result.request);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-destructive">
        <AlertTriangle aria-hidden="true" className="size-5 shrink-0" />
        <p data-testid="connection-failure-msg" className="min-w-0 break-all font-medium">
          {t("testFailed", { model: result.model })}
        </p>
      </div>
      <p className="break-words text-sm text-destructive">{errorMessage}</p>
      {(curlCommand || errorMessage !== result.error) && (
        <>
          <Button
            type="button"
            variant="link"
            className="h-auto px-0"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((visible) => !visible)}
          >
            {showDetails ? t("hideDetails") : t("showDetails")}
          </Button>
          {showDetails && (
            <div className="space-y-3">
              {errorMessage !== result.error && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("troubleshootingDetails")}</p>
                  <pre className="rounded-md border bg-muted/50 p-3 text-xs whitespace-pre-wrap break-all">
                    {result.error}
                  </pre>
                </div>
              )}
              {curlCommand && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("apiRequest")}</p>
                  <pre className="rounded-md border bg-muted/50 p-3 text-xs whitespace-pre-wrap break-all">
                    {curlCommand}
                  </pre>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(curlCommand);
                        toast.success(t("copied"));
                      } catch {
                        toast.error(t("copyFailed"));
                      }
                    }}
                  >
                    <Copy data-icon="inline-start" />
                    {t("copyClipboard")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ModelConnectionTest({ results }: { results: ModelConnectionResults }) {
  const t = useMessages(addModelMessages);

  return (
    <div className="min-w-0 space-y-4">
      <ul className="space-y-4">
        {results.map((result, index) => (
          <li key={index}>
            {result.status === "success" ? (
              <div className="flex items-center gap-2">
                <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />
                <p data-testid="connection-success-msg" className="min-w-0 break-all font-medium">
                  {t("testSuccess", { model: result.model })}
                </p>
              </div>
            ) : (
              <ConnectionFailure result={result} />
            )}
          </li>
        ))}
      </ul>
      <Separator />
      <Button
        variant="link"
        className="px-0"
        nativeButton={false}
        render={<a href="https://docs.litellm.ai/docs/providers" target="_blank" rel="noopener noreferrer" />}
      >
        <Info data-icon="inline-start" />
        {t("viewDocumentation")}
        <ExternalLink data-icon="inline-end" />
      </Button>
    </div>
  );
}
