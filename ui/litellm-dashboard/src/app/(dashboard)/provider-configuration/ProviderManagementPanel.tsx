import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useCredentials } from "@/app/(dashboard)/hooks/credentials/useCredentials";
import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatModelModalities } from "@/lib/formatModelModalities";
import { ApiError, extractProxyErrorMessage } from "@/lib/http/client";
import { toast } from "@/lib/toast";
import {
  listProviders,
  listProviderModels,
  listSyncRuns,
  providerCatalogKey,
  requestProviderSync,
  type CatalogModelDetails,
  type ProviderProfile,
  type SyncRun,
} from "@/lib/providerCatalog";
import { CatalogModelEditor, ProviderEditor } from "./ProviderCatalogEditors";
import type { Language } from "./copy";
import { managementCopy, type ManagementLabels } from "./managementCopy";

function QueryError({ error, retry, labels }: { error: unknown; retry: () => void; labels: ManagementLabels }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm text-destructive">
        {extractProxyErrorMessage(error)}
      </p>
      <Button type="button" size="sm" variant="outline" onClick={retry}>
        {labels.retry}
      </Button>
    </div>
  );
}

function CatalogTable({ label, busy, children }: { label: string; busy: boolean; children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    const table = tableRef.current;
    if (!viewport || !table || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      setScrollable(
        viewport.scrollWidth > viewport.clientWidth + 1 || viewport.scrollHeight > viewport.clientHeight + 1,
      );
    });
    observer.observe(viewport);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);

  return (
    <Table
      ref={tableRef}
      aria-label={label}
      aria-busy={busy}
      containerProps={{
        ref: viewportRef,
        role: scrollable ? "region" : undefined,
        "aria-label": scrollable ? label : undefined,
        tabIndex: scrollable ? 0 : undefined,
        className:
          "max-h-[max(16rem,min(55vh,32rem))] overflow-auto scroll-pt-10 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
      }}
    >
      {children}
    </Table>
  );
}

const isActive = ({ status }: SyncRun) => status === "queued" || status === "running";
const isAccessDenied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403);

function ProviderDetails({
  profile,
  language,
  userId,
  onEdit,
}: {
  profile: ProviderProfile;
  language: Language;
  userId: string | null | undefined;
  onEdit: (opener: HTMLElement) => void;
}) {
  const labels = managementCopy[language];
  const queryClient = useQueryClient();
  const upstreamHelpId = useId();
  const [modelEditor, setModelEditor] = useState<"new" | CatalogModelDetails | null>(null);
  const modelsKey = [...providerCatalogKey, "models", userId, profile.id] as const;
  const historyKey = [...providerCatalogKey, "history", userId, profile.id] as const;
  const manualSyncKey = [...historyKey, "manual"] as const;
  const models = useQuery({
    queryKey: modelsKey,
    queryFn: ({ signal }) => listProviderModels(profile.id, signal),
  });
  const history = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) => listSyncRuns(profile.id, signal),
    refetchInterval: (query) =>
      query.state.data?.some(isActive) ? 1500 : profile.sync_interval_minutes ? 30000 : false,
  });
  const sync = useMutation({
    mutationKey: manualSyncKey,
    mutationFn: async () => {
      const run = await requestProviderSync(profile.id);
      if (!run) throw new Error(labels.failed);
      return run;
    },
    onSuccess: (run) => {
      queryClient.setQueryData<SyncRun[]>(historyKey, (prior) => [
        run,
        ...(prior ?? []).filter(({ id }) => id !== run.id),
      ]);
      void queryClient.invalidateQueries({ queryKey: historyKey });
    },
  });
  const manualSync = useMutationState({
    filters: { mutationKey: manualSyncKey, exact: true },
    select: ({ state: { data, status, error } }) => ({
      status,
      error,
      runId: data && typeof data === "object" && "id" in data && typeof data.id === "string" ? data.id : undefined,
    }),
  }).at(-1);
  const latestCompletedRun = history.data?.find((run) => !isActive(run))?.id;
  useEffect(() => {
    if (latestCompletedRun) void queryClient.invalidateQueries({ queryKey: providerCatalogKey });
  }, [latestCompletedRun, queryClient]);

  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });
  const date = (when: string) => dateFormat.format(new Date(when));
  const modelsDenied = isAccessDenied(models.error);
  const historyDenied = isAccessDenied(history.error);
  const visibleModels = modelsDenied ? undefined : models.data;
  const runs = historyDenied ? undefined : history.data;
  const manualRun = runs?.find(({ id }) => id === manualSync?.runId);
  const activeRun = manualRun && isActive(manualRun) ? manualRun : runs?.find(isActive);
  const latestRun = runs?.[0];
  const resultRun = manualRun ?? (latestRun?.status === "failed" ? latestRun : undefined);
  const busy = manualSync?.status === "pending" || sync.isPending || Boolean(activeRun);
  const syncError = manualSync?.error
    ? extractProxyErrorMessage(manualSync.error)
    : resultRun?.status === "failed"
      ? resultRun.error || labels.failed
      : null;
  const syncSuccess =
    resultRun?.status === "succeeded"
      ? resultRun.model_count == null
        ? labels.succeeded
        : labels.syncResult(resultRun.model_count)
      : "";
  const syncProgress = activeRun ? labels[activeRun.status] : labels.syncSubmitting;
  const syncFeedback = busy ? syncProgress : syncError ?? syncSuccess;
  const onSaved = () => {
    setModelEditor(null);
    void queryClient.invalidateQueries({ queryKey: providerCatalogKey });
    toast.success(labels.saved);
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle>{profile.name}</CardTitle>
          <div className="flex max-w-full flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={(event) => onEdit(event.currentTarget)}>
                {labels.editProvider}
              </Button>
              <Button
                type="button"
                onClick={() => sync.mutate()}
                disabled={!profile.credential_name || busy || historyDenied}
                aria-busy={busy}
              >
                {labels.syncNow}
              </Button>
            </div>
            <p
              role="status"
              className={`wrap-anywhere text-sm empty:sr-only ${!busy && syncError ? "text-destructive" : "text-muted-foreground"}`}
            >
              {syncFeedback}
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">{labels.apiBase}</dt>
              <dd className="wrap-anywhere">{profile.api_base ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{labels.credential}</dt>
              <dd className="wrap-anywhere">{profile.credential_name ?? labels.noCredential}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{labels.interval}</dt>
              <dd>{profile.sync_interval_minutes ?? labels.disabled}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{labels.nextSync}</dt>
              <dd>{profile.next_sync_at ? date(profile.next_sync_at) : "—"}</dd>
            </div>
          </dl>
          {!profile.credential_name && <p className="text-sm text-muted-foreground">{labels.syncRequiresCredential}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle>{labels.models}</CardTitle>
          <Button type="button" variant="outline" disabled={modelsDenied} onClick={() => setModelEditor("new")}>
            {labels.addModel}
          </Button>
        </CardHeader>
        <CardContent>
          <CatalogTable label={labels.models} busy={models.isFetching}>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead>{labels.modelId}</TableHead>
                <TableHead>{labels.mode}</TableHead>
                <TableHead>{labels.inputs}</TableHead>
                <TableHead>{labels.outputs}</TableHead>
                <TableHead aria-label={labels.upstream}>
                  <span className="inline-flex items-center gap-1">
                    {labels.upstream}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger
                          type="button"
                          aria-label={labels.upstreamHelpLabel}
                          aria-describedby={upstreamHelpId}
                          className="inline-flex size-6 cursor-help items-center justify-center rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <Info aria-hidden="true" className="size-4" />
                        </TooltipTrigger>
                        <TooltipContent side="bottom" aria-hidden="true">
                          {labels.upstreamHelp}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                    <span id={upstreamHelpId} hidden>
                      {labels.upstreamHelp}
                    </span>
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleModels?.map((model) => (
                <TableRow key={model.id}>
                  <TableCell>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto whitespace-normal p-0 text-start"
                      onClick={() => setModelEditor(model)}
                    >
                      {model.id}
                    </Button>
                    {model.name !== model.id && <div className="text-muted-foreground">{model.name}</div>}
                  </TableCell>
                  <TableCell>{model.mode ?? labels.unknown}</TableCell>
                  <TableCell>{formatModelModalities(model.input_modalities, language, labels.unknown)}</TableCell>
                  <TableCell>{formatModelModalities(model.output_modalities, language, labels.unknown)}</TableCell>
                  <TableCell>
                    {model.upstream_present === true
                      ? labels.present
                      : model.upstream_present === false
                        ? labels.missing
                        : labels.upstreamUnknown}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </CatalogTable>
          {models.isPending && (
            <p role="status" className="px-2 py-3 text-sm text-muted-foreground">
              {labels.loading}
            </p>
          )}
          {models.isError && (
            <div className="px-2 py-3">
              <QueryError error={models.error} retry={() => void models.refetch()} labels={labels} />
            </div>
          )}
          {models.isSuccess && models.data.length === 0 && (
            <p className="px-2 py-3 text-sm text-muted-foreground">{labels.noModels}</p>
          )}
        </CardContent>
      </Card>
      {modelEditor && !modelsDenied && (
        <CatalogModelEditor
          key={modelEditor === "new" ? "new" : modelEditor.id}
          model={modelEditor === "new" ? undefined : modelEditor}
          providerId={profile.id}
          labels={labels}
          onCancel={() => setModelEditor(null)}
          onSaved={onSaved}
        />
      )}
      <Card>
        <CardHeader>
          <CardTitle>{labels.history}</CardTitle>
        </CardHeader>
        <CardContent>
          <CatalogTable label={labels.history} busy={history.isFetching}>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead>{labels.requested}</TableHead>
                <TableHead>{labels.trigger}</TableHead>
                <TableHead>{labels.status}</TableHead>
                <TableHead>{labels.result}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs?.map((run) => (
                <TableRow key={run.id}>
                  <TableCell>{date(run.requested_at)}</TableCell>
                  <TableCell>{labels[run.trigger]}</TableCell>
                  <TableCell>{labels[run.status]}</TableCell>
                  <TableCell className="whitespace-normal">
                    {run.error ?? (run.model_count == null ? "—" : labels.syncResult(run.model_count))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </CatalogTable>
          {history.isPending && (
            <p role="status" className="px-2 py-3 text-sm text-muted-foreground">
              {labels.loading}
            </p>
          )}
          {history.isError && (
            <div className="px-2 py-3">
              <QueryError error={history.error} retry={() => void history.refetch()} labels={labels} />
            </div>
          )}
          {history.isSuccess && history.data.length === 0 && (
            <p className="px-2 py-3 text-sm text-muted-foreground">{labels.noRuns}</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function ProviderManagementPanel({
  language,
  userId,
  selectedId,
  onSelect,
}: {
  language: Language;
  userId: string | null | undefined;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const labels = managementCopy[language];
  const { data: fields } = useProviderFields();
  const { data: credentials } = useCredentials();
  const queryClient = useQueryClient();
  const profiles = useQuery({
    queryKey: [...providerCatalogKey, "providers", userId],
    queryFn: ({ signal }) => listProviders(signal),
  });
  const [editor, setEditor] = useState<{ mode: "new" | "edit"; opener: HTMLElement } | null>(null);
  const profilesDenied = isAccessDenied(profiles.error);
  const availableProfiles = profilesDenied ? undefined : profiles.data;
  const selected = availableProfiles?.find(({ id }) => id === selectedId) ?? availableProfiles?.[0];

  function onSaved(id: string) {
    onSelect(id);
    setEditor(null);
    void queryClient.invalidateQueries({ queryKey: providerCatalogKey });
    toast.success(labels.saved);
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-2">
              <label htmlFor="managed-provider" className="block text-sm font-medium">
                {labels.providers}
              </label>
              <NativeSelect
                id="managed-provider"
                className="w-full sm:w-72"
                value={selected?.id ?? ""}
                disabled={!availableProfiles?.length}
                onChange={(event) => {
                  onSelect(event.target.value);
                  setEditor(null);
                }}
              >
                {!selected && <NativeSelectOption value="">{labels.select}</NativeSelectOption>}
                {availableProfiles?.map(({ id, name }) => (
                  <NativeSelectOption key={id} value={id}>
                    {name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button
              type="button"
              disabled={profilesDenied}
              onClick={(event) => setEditor({ mode: "new", opener: event.currentTarget })}
            >
              {labels.addProvider}
            </Button>
          </div>
          {profiles.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              {labels.loading}
            </p>
          )}
          {profiles.isError && (
            <QueryError labels={labels} error={profiles.error} retry={() => void profiles.refetch()} />
          )}
          {profiles.isSuccess && !profiles.data.length && (
            <p className="text-sm text-muted-foreground">{labels.noProviders}</p>
          )}
        </CardContent>
      </Card>
      {editor && !profilesDenied && (editor.mode === "new" || selected) && (
        <ProviderEditor
          key={`provider-editor-${editor.mode === "new" ? "new" : selected?.id}`}
          profile={editor.mode === "edit" ? selected : undefined}
          providerOptions={fields ?? []}
          credentials={credentials?.credentials ?? []}
          labels={labels}
          returnFocus={editor.opener}
          onCancel={() => setEditor(null)}
          onSaved={onSaved}
        />
      )}
      {selected && (
        <ProviderDetails
          key={`provider-details-${selected.id}`}
          profile={selected}
          language={language}
          userId={userId}
          onEdit={(opener) => setEditor({ mode: "edit", opener })}
        />
      )}
    </div>
  );
}
