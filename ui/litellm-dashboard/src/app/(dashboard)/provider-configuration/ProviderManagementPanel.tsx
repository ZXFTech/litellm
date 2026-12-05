import { useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient, type Mutation } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Info } from "lucide-react";
import { useCredentials } from "@/app/(dashboard)/hooks/credentials/useCredentials";
import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { ModelPricing, ModelPricingRecovery, useModelPricingPreview } from "@/components/model_pricing";
import { DataTable } from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { ButtonFeedbackIcon } from "@/components/ui/button-feedback-icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  TABLE_FRAME_CLASS,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { modeLabel, type Language } from "./copy";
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
        className: `${TABLE_FRAME_CLASS} max-h-[max(16rem,min(55vh,32rem))] overflow-auto scroll-pt-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`,
      }}
    >
      {children}
    </Table>
  );
}

type CatalogModelRow = {
  model: CatalogModelDetails;
  quote: ComponentProps<typeof ModelPricing>;
};

function CatalogStatusHeader({ labels }: { labels: ManagementLabels }) {
  const helpId = useId();
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label={labels.upstream}>
      {labels.upstream}
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            type="button"
            aria-label={labels.upstreamHelpLabel}
            aria-describedby={helpId}
            className="inline-flex size-6 cursor-help items-center justify-center rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Info aria-hidden="true" className="size-4" />
          </TooltipTrigger>
          <TooltipContent side="bottom" aria-hidden="true">
            {labels.upstreamHelp}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <span id={helpId} hidden>
        {labels.upstreamHelp}
      </span>
    </span>
  );
}

const isActive = ({ status }: SyncRun) => status === "queued" || status === "running";
const isAccessDenied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403);
const notifiedSyncRequests = new WeakSet<Mutation>();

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
  const sectionId = useId();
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
      if (!run) throw new Error();
      return run;
    },
    onSuccess: (run) => {
      queryClient.setQueryData<SyncRun[]>(historyKey, (prior) => [
        run,
        ...(prior ?? []).filter(({ id }) => id !== run.id),
      ]);
      void queryClient.invalidateQueries({ queryKey: historyKey });
    },
    onError: (error) => {
      toast.error(labels.syncFailed, { description: extractProxyErrorMessage(error) || undefined });
    },
  });
  const manualSync = useMutationState({
    filters: { mutationKey: manualSyncKey, exact: true },
    select: (request) => {
      const { data, status } = request.state;
      return {
        request,
        status,
        runId: data && typeof data === "object" && "id" in data && typeof data.id === "string" ? data.id : undefined,
      };
    },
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
  const pricing = useModelPricingPreview(
    visibleModels?.length
      ? {
          provider: profile.provider,
          api_base: profile.api_base ?? undefined,
          credential_name: profile.credential_name ?? undefined,
          models: visibleModels.map(({ id }) => ({ model: id })),
        }
      : null,
    userId,
  );
  const quoteRows = pricing.data?.data;
  const modelRows = useMemo<CatalogModelRow[]>(() => {
    const pricesByModel = new Map(quoteRows?.map((row) => [row.model, row]));
    return (visibleModels ?? []).map((model) => ({
      model,
      quote: {
        pricing: pricesByModel.get(model.id),
        isPending: pricing.isPending,
        isError: pricing.isError,
      },
    }));
  }, [visibleModels, quoteRows, pricing.isPending, pricing.isError]);
  const modelColumns = useMemo<ColumnDef<CatalogModelRow>[]>(
    () => [
      {
        id: "id",
        header: labels.modelId,
        cell: ({ row: { original: { model } } }) => (
          <>
            <Button
              type="button"
              variant="link"
              className="h-auto whitespace-normal p-0 text-start"
              onClick={() => setModelEditor(model)}
            >
              {model.id}
            </Button>
            {model.name !== model.id && <div className="text-muted-foreground">{model.name}</div>}
          </>
        ),
      },
      {
        id: "mode",
        header: labels.mode,
        cell: ({ row: { original: { model } } }) => (model.mode ? modeLabel(model.mode, language) : labels.unknown),
      },
      {
        id: "inputs",
        header: labels.inputs,
        cell: ({ row: { original: { model } } }) => formatModelModalities(model.input_modalities, language, labels.unknown),
      },
      {
        id: "outputs",
        header: labels.outputs,
        cell: ({ row: { original: { model } } }) => formatModelModalities(model.output_modalities, language, labels.unknown),
      },
      {
        id: "upstream",
        header: () => <CatalogStatusHeader labels={labels} />,
        cell: ({ row: { original: { model } } }) =>
          model.upstream_present === true
            ? labels.present
            : model.upstream_present === false
              ? labels.missing
              : labels.upstreamUnknown,
      },
      {
        id: "pricing",
        header: labels.pricing,
        meta: { numeric: true },
        cell: ({ row }) => <ModelPricing {...row.original.quote} />,
      },
    ],
    [labels, language],
  );
  const runs = historyDenied ? undefined : history.data;
  const manualRun = runs?.find(({ id }) => id === manualSync?.runId);
  const busy = manualSync?.status === "pending" || sync.isPending || Boolean(runs?.some(isActive));

  useEffect(() => {
    if (!manualSync || !manualRun || isActive(manualRun) || notifiedSyncRequests.has(manualSync.request)) return;
    notifiedSyncRequests.add(manualSync.request);
    if (manualRun.status === "failed") {
      toast.error(labels.syncFailed, { description: manualRun.error || undefined });
    } else {
      toast.success(manualRun.model_count == null ? labels.syncCompleted : labels.syncResult(manualRun.model_count));
    }
  }, [labels, manualRun, manualSync]);

  return (
    <>
      <section aria-labelledby={`${sectionId}-provider`} className="min-w-0 space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <h2 id={`${sectionId}-provider`} className="text-base font-medium">
            {profile.name}
          </h2>
          <div className="flex max-w-full flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={(event) => onEdit(event.currentTarget)}>
              {labels.editProvider}
            </Button>
            <Button
              type="button"
              onClick={() => sync.mutate()}
              disabled={!profile.credential_name || busy || historyDenied}
              focusableWhenDisabled={busy}
              aria-busy={busy}
            >
              <span className="inline-grid items-center">
                <span aria-hidden={busy} className={`col-start-1 row-start-1 ${busy ? "invisible" : ""}`}>
                  {labels.syncNow}
                </span>
                <span
                  aria-hidden={!busy}
                  className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 ${busy ? "" : "invisible"}`}
                >
                  {busy ? (
                    <ButtonFeedbackIcon status="loading" />
                  ) : (
                    <span data-icon="inline-start" className="size-4 shrink-0" />
                  )}
                  {labels.syncing}
                </span>
              </span>
            </Button>
          </div>
        </header>
        <div className="space-y-3">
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
        </div>
      </section>
      <section className="min-w-0 space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-base font-medium">{labels.models}</h2>
          <Button type="button" variant="outline" disabled={modelsDenied} onClick={() => setModelEditor("new")}>
            {labels.addModel}
          </Button>
        </header>
        <div>
          <div aria-busy={models.isFetching || pricing.isPending}>
            <DataTable
              aria-label={labels.models}
              columns={modelColumns}
              data={modelRows}
              getRowId={({ model }) => model.id}
              maxBodyHeight="max(16rem, min(55vh, 32rem))"
              isLoading={models.isPending}
              isError={models.isError}
              loadingMessage={labels.loading}
              noDataMessage={
                models.isError ? (
                  <div className="px-2 py-3">
                    <QueryError error={models.error} retry={() => void models.refetch()} labels={labels} />
                  </div>
                ) : (
                  labels.noModels
                )
              }
            />
          </div>
          <ModelPricingRecovery lookup={pricing} />
          {models.isError && modelRows.length > 0 && (
            <div className="px-2 py-3">
              <QueryError error={models.error} retry={() => void models.refetch()} labels={labels} />
            </div>
          )}
        </div>
      </section>
      {modelEditor && !modelsDenied && (
        <CatalogModelEditor
          key={modelEditor === "new" ? "new" : modelEditor.id}
          model={modelEditor === "new" ? undefined : modelEditor}
          providerId={profile.id}
          labels={labels}
          onCancel={() => setModelEditor(null)}
          onSaved={() => setModelEditor(null)}
        />
      )}
      <section className="min-w-0 space-y-4">
        <h2 className="text-base font-medium">{labels.history}</h2>
        <div>
          <CatalogTable label={labels.history} busy={history.isFetching}>
            <TableHeader className="sticky top-0 z-10 bg-background">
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
                  <TableCell>
                    {run.status === "queued" || run.status === "running" ? labels.syncing : labels[run.status]}
                  </TableCell>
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
        </div>
      </section>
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
  const fields = useProviderFields();
  const credentials = useCredentials();
  const profiles = useQuery({
    queryKey: [...providerCatalogKey, "providers", userId],
    queryFn: ({ signal }) => listProviders(signal),
  });
  const [editor, setEditor] = useState<{ mode: "new" | "edit"; opener: HTMLElement } | null>(null);
  const profilesDenied = isAccessDenied(profiles.error);
  const availableProfiles = profilesDenied ? undefined : profiles.data;
  const providerChoices = (availableProfiles ?? []).map(({ id, name }) => ({ value: id, label: name }));
  const selected = availableProfiles?.find(({ id }) => id === selectedId) ?? availableProfiles?.[0];

  function onSaved(id: string) {
    onSelect(id);
    setEditor(null);
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="managed-provider-label" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-2">
            <label id="managed-provider-label" htmlFor="managed-provider" className="block text-sm font-medium">
              {labels.providers}
            </label>
            <Select
              items={providerChoices}
              value={selected?.id ?? null}
              disabled={!providerChoices.length}
              onValueChange={(value) => {
                if (value === null) return;
                onSelect(value);
                setEditor(null);
              }}
            >
              <SelectTrigger id="managed-provider" className="w-full sm:w-72">
                <SelectValue placeholder={labels.select} />
              </SelectTrigger>
              <SelectContent>
                {providerChoices.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
      </section>
      {editor && !profilesDenied && (editor.mode === "new" || selected) && (
        <ProviderEditor
          key={`provider-editor-${editor.mode === "new" ? "new" : selected?.id}`}
          profile={editor.mode === "edit" ? selected : undefined}
          providerOptions={fields}
          credentials={{
            data: isAccessDenied(credentials.error) ? undefined : credentials.data?.credentials,
            isError: credentials.isError,
            isFetching: credentials.isFetching,
            refetch: () => void credentials.refetch(),
          }}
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
