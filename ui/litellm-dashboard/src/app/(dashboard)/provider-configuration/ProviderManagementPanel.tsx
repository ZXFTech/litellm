import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCredentials } from "@/app/(dashboard)/hooks/credentials/useCredentials";
import { useProviderFields } from "@/app/(dashboard)/hooks/providers/useProviderFields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { extractProxyErrorMessage } from "@/lib/http/client";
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

const isActive = ({ status }: SyncRun) => status === "queued" || status === "running";

function ProviderDetails({
  profile,
  language,
  userId,
  onEdit,
}: {
  profile: ProviderProfile;
  language: Language;
  userId: string | null | undefined;
  onEdit: () => void;
}) {
  const labels = managementCopy[language];
  const queryClient = useQueryClient();
  const [modelEditor, setModelEditor] = useState<"new" | CatalogModelDetails | null>(null);
  const modelsKey = [...providerCatalogKey, "models", userId, profile.id] as const;
  const historyKey = [...providerCatalogKey, "history", userId, profile.id] as const;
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
    mutationFn: () => requestProviderSync(profile.id),
    onSuccess: (run) => {
      if (run)
        queryClient.setQueryData<SyncRun[]>(historyKey, (prior) => [
          run,
          ...(prior ?? []).filter(({ id }) => id !== run.id),
        ]);
      void queryClient.invalidateQueries({ queryKey: historyKey });
      toast.success(labels.syncEnqueued);
    },
  });
  const latestCompletedRun = history.data?.find((run) => !isActive(run))?.id;
  useEffect(() => {
    if (latestCompletedRun) void queryClient.invalidateQueries({ queryKey: providerCatalogKey });
  }, [latestCompletedRun, queryClient]);

  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });
  const date = (when: string) => dateFormat.format(new Date(when));
  const busy = sync.isPending || history.data?.some(isActive);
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
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onEdit}>
              {labels.editProvider}
            </Button>
            <Button type="button" onClick={() => sync.mutate()} disabled={!profile.credential_name || busy}>
              {labels.syncNow}
            </Button>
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
          {sync.error && (
            <p role="alert" className="text-sm text-destructive">
              {extractProxyErrorMessage(sync.error)}
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle>{labels.models}</CardTitle>
          <Button type="button" variant="outline" onClick={() => setModelEditor("new")}>
            {labels.addModel}
          </Button>
        </CardHeader>
        <CardContent>
          {models.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              {labels.loading}
            </p>
          )}
          {models.isError && <QueryError error={models.error} retry={() => void models.refetch()} labels={labels} />}
          {models.isSuccess &&
            (models.data.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{labels.modelId}</TableHead>
                    <TableHead>{labels.mode}</TableHead>
                    <TableHead>{labels.inputs}</TableHead>
                    <TableHead>{labels.outputs}</TableHead>
                    <TableHead>{labels.upstream}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {models.data.map((model) => (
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
                      <TableCell>{model.input_modalities?.join(", ") || labels.unknown}</TableCell>
                      <TableCell>{model.output_modalities?.join(", ") || labels.unknown}</TableCell>
                      <TableCell>
                        {model.upstream_present === true
                          ? labels.present
                          : model.upstream_present === false
                            ? labels.missing
                            : labels.unknown}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{labels.noModels}</p>
            ))}
        </CardContent>
      </Card>
      {modelEditor && (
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
          {history.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              {labels.loading}
            </p>
          )}
          {history.isError && <QueryError error={history.error} retry={() => void history.refetch()} labels={labels} />}
          {history.isSuccess &&
            (history.data.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{labels.requested}</TableHead>
                    <TableHead>{labels.trigger}</TableHead>
                    <TableHead>{labels.status}</TableHead>
                    <TableHead>{labels.result}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.data.map((run) => (
                    <TableRow key={run.id}>
                      <TableCell>{date(run.requested_at)}</TableCell>
                      <TableCell>{labels[run.trigger]}</TableCell>
                      <TableCell>{labels[run.status]}</TableCell>
                      <TableCell className="whitespace-normal">{run.error ?? run.model_count ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{labels.noRuns}</p>
            ))}
        </CardContent>
      </Card>
    </>
  );
}

export default function ProviderManagementPanel({
  language,
  userId,
}: {
  language: Language;
  userId: string | null | undefined;
}) {
  const labels = managementCopy[language];
  const { data: fields } = useProviderFields();
  const { data: credentials } = useCredentials();
  const queryClient = useQueryClient();
  const profiles = useQuery({
    queryKey: [...providerCatalogKey, "providers", userId],
    queryFn: ({ signal }) => listProviders(signal),
  });
  const [selectedId, select] = useState<string>();
  const [editor, setEditor] = useState<"new" | "edit" | null>(null);
  const selected = profiles.data?.find(({ id }) => id === selectedId) ?? profiles.data?.[0];

  function onSaved(id: string) {
    select(id);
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
                disabled={!profiles.data?.length}
                onChange={(event) => {
                  select(event.target.value);
                  setEditor(null);
                }}
              >
                {!selected && <NativeSelectOption value="">{labels.select}</NativeSelectOption>}
                {profiles.data?.map(({ id, name }) => (
                  <NativeSelectOption key={id} value={id}>
                    {name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button type="button" onClick={() => setEditor("new")}>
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
      {editor && (editor === "new" || selected) && (
        <ProviderEditor
          key={editor === "new" ? "new" : selected?.id}
          profile={editor === "edit" ? selected : undefined}
          providerOptions={fields ?? []}
          credentials={credentials?.credentials ?? []}
          labels={labels}
          onCancel={() => setEditor(null)}
          onSaved={onSaved}
        />
      )}
      {selected && (
        <ProviderDetails
          key={selected.id}
          profile={selected}
          language={language}
          userId={userId}
          onEdit={() => setEditor("edit")}
        />
      )}
    </div>
  );
}
