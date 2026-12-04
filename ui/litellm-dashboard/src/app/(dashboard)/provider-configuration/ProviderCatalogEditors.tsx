import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { resolveLitellmProviderSlug } from "@/components/provider_info_helpers";
import type { CredentialItem, ProviderCreateInfo } from "@/components/networking";
import { extractProxyErrorMessage } from "@/lib/http/client";
import { toast } from "@/lib/toast";
import {
  providerCatalogKey,
  saveCatalogModel,
  saveProvider,
  type CatalogModelDetails,
  type ProviderProfile,
  type SaveCatalogModel,
  type SaveProvider,
} from "@/lib/providerCatalog";
import type { ManagementLabels } from "./managementCopy";

function EditorField({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children(id)}
    </Field>
  );
}

type EditorOptions<T> = {
  data: readonly T[] | undefined;
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
};

function OptionFeedback({
  id,
  options,
  error,
  retryLabel,
  labels,
}: {
  id: string;
  options: EditorOptions<unknown>;
  error: string;
  retryLabel: string;
  labels: ManagementLabels;
}) {
  if (options.isError) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <FieldError id={id}>{error}</FieldError>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={retryLabel}
          disabled={options.isFetching}
          focusableWhenDisabled
          aria-busy={options.isFetching}
          onClick={options.refetch}
        >
          {labels.retry}
        </Button>
      </div>
    );
  }
  return (
    !options.data && (
      <FieldDescription id={id} role="status">
        {labels.loading}
      </FieldDescription>
    )
  );
}

function useSaveFeedback(labels: ManagementLabels, onCancel: () => void) {
  const queryClient = useQueryClient();
  const dismissed = useRef(false);

  return {
    onClose: () => {
      dismissed.current = true;
      onCancel();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: providerCatalogKey });
      toast.success(labels.saved);
    },
    onError: (error: Error) => {
      if (dismissed.current) toast.error(labels.saveFailed, { description: extractProxyErrorMessage(error) });
    },
  };
}

function editorActions(
  labels: ManagementLabels,
  { busy, blocked, onClose, error }: { busy: boolean; blocked?: boolean; onClose: () => void; error?: string },
) {
  return (
    <div className="space-y-2">
      {busy && (
        <p role="status" className="text-sm text-muted-foreground">
          {labels.saving}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {busy ? labels.close : labels.cancel}
        </Button>
        <Button type="submit" disabled={busy || blocked} focusableWhenDisabled={busy} aria-busy={busy}>
          {labels.save}
        </Button>
      </div>
    </div>
  );
}

const value = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const nullable = (data: FormData, key: string) => value(data, key) || null;

function normalizeApiBase(base: string | null | undefined) {
  return (
    base
      ?.trim()
      .replace(/\/+$/, "")
      .replace(/^https?:\/\/[^/?#]+/i, (authority) => authority.toLowerCase()) || null
  );
}

function localId() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function ProviderEditor({
  profile: initialProfile,
  providerOptions,
  credentials,
  labels,
  returnFocus,
  onCancel,
  onSaved,
}: {
  profile?: ProviderProfile;
  providerOptions: EditorOptions<ProviderCreateInfo>;
  credentials: EditorOptions<CredentialItem>;
  labels: ManagementLabels;
  returnFocus?: HTMLElement | null;
  onCancel: () => void;
  onSaved: (providerId: string) => void;
}) {
  const [profile] = useState(initialProfile);
  const id = useRef(profile?.id);
  const [provider, setProvider] = useState(profile?.provider ?? "");
  const [credential, setCredential] = useState(profile?.credential_name ?? "");
  const [interval, setInterval] = useState(
    profile?.credential_name ? profile.sync_interval_minutes?.toString() ?? "" : "",
  );
  const [sourceChange, setSourceChange] = useState<SaveProvider | null>(null);
  const scheduleHelpId = useId();
  const providerField = useRef<HTMLButtonElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const cancelSourceChange = useRef<HTMLButtonElement>(null);
  const providerItems = [
    ...new Map((providerOptions.data ?? []).map((item) => [item.litellm_provider, item.provider_display_name])),
  ].map(([value, label]) => ({ value, label }));
  const providerChoices =
    profile && !providerItems.some(({ value }) => value === profile.provider)
      ? [{ value: profile.provider, label: profile.provider }, ...providerItems]
      : providerItems;
  const credentialOptions = (credentials.data ?? []).filter(({ credential_info }) => {
    const slug = credential_info?.custom_llm_provider;
    return typeof slug === "string" && resolveLitellmProviderSlug(slug) === provider;
  });
  const credentialChoices = [
    ...(provider && credentials.data ? [{ value: "", label: labels.noCredential }] : []),
    ...(profile?.credential_name &&
    !credentialOptions.some(({ credential_name }) => credential_name === profile.credential_name)
      ? [{ value: profile.credential_name, label: profile.credential_name }]
      : []),
    ...credentialOptions.map(({ credential_name }) => ({ value: credential_name, label: credential_name })),
  ];
  const canSave =
    Boolean(provider) &&
    (!credential ||
      credential === profile?.credential_name ||
      credentialOptions.some(({ credential_name }) => credential_name === credential));
  const providerFeedback = !profile && (providerOptions.isError || !providerOptions.data);
  const credentialFeedback = Boolean(provider) && (credentials.isError || !credentials.data);
  const scheduleHelp = Boolean(credentials.data) && !credential;
  const { onClose, onSuccess, onError } = useSaveFeedback(labels, onCancel);
  const mutation = useMutation({
    mutationFn: ({ providerId, body }: { providerId: string; body: SaveProvider }) => saveProvider(providerId, body),
    onSuccess,
    onError,
  });

  function save(body: SaveProvider) {
    id.current ??= localId();
    mutation.mutate({ providerId: id.current, body }, { onSuccess: (_, { providerId }) => onSaved(providerId) });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || mutation.isPending || sourceChange) return;

    const data = new FormData(event.currentTarget);
    const body = {
      provider,
      name: value(data, "name"),
      api_base: nullable(data, "api_base"),
      credential_name: credential || null,
      sync_interval_minutes: credential && interval ? Number(interval) : null,
      version: profile?.version ?? 0,
    };
    if (
      profile &&
      (normalizeApiBase(body.api_base) !== normalizeApiBase(profile.api_base) ||
        body.credential_name !== (profile.credential_name ?? null))
    ) {
      setSourceChange(body);
      return;
    }
    save(body);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sourceChange) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-2xl"
        showCloseButton={false}
        initialFocus={profile || !providerChoices.length ? nameField : providerField}
        finalFocus={returnFocus ? () => returnFocus : undefined}
      >
        <DialogHeader>
          <DialogTitle>{profile ? labels.editProvider : labels.addProvider}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <EditorField label={labels.provider}>
              {(fieldId) => (
                <>
                  <Select
                    items={providerChoices}
                    value={provider || null}
                    disabled={Boolean(profile) || !providerChoices.length}
                    required
                    onValueChange={(value) => {
                      setProvider(value ?? "");
                      setCredential("");
                    }}
                  >
                    <SelectTrigger
                      id={fieldId}
                      ref={providerField}
                      className="w-full"
                      aria-describedby={providerFeedback ? `${fieldId}-status` : undefined}
                    >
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
                  {providerFeedback && (
                    <OptionFeedback
                      id={`${fieldId}-status`}
                      options={providerOptions}
                      error={labels.providerOptionsError}
                      retryLabel={labels.retryProviders}
                      labels={labels}
                    />
                  )}
                </>
              )}
            </EditorField>
            <EditorField label={labels.providerName}>
              {(fieldId) => <Input id={fieldId} ref={nameField} name="name" defaultValue={profile?.name} required />}
            </EditorField>
            <EditorField label={labels.apiBase}>
              {(fieldId) => <Input id={fieldId} name="api_base" type="url" defaultValue={profile?.api_base ?? ""} />}
            </EditorField>
            <EditorField label={labels.credential}>
              {(fieldId) => (
                <>
                  <Select
                    items={credentialChoices}
                    name="credential_name"
                    value={credential || (provider && credentials.data ? "" : null)}
                    disabled={!provider || !credentials.data}
                    onValueChange={(value) => setCredential(value ?? "")}
                  >
                    <SelectTrigger
                      id={fieldId}
                      className="w-full"
                      aria-describedby={
                        credentialFeedback ? `${fieldId}-status` : scheduleHelp ? scheduleHelpId : undefined
                      }
                    >
                      <SelectValue placeholder={labels.select} />
                    </SelectTrigger>
                    <SelectContent>
                      {credentialChoices.map(({ value, label }) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {credentialFeedback && (
                    <OptionFeedback
                      id={`${fieldId}-status`}
                      options={credentials}
                      error={labels.credentialOptionsError}
                      retryLabel={labels.retryCredentials}
                      labels={labels}
                    />
                  )}
                </>
              )}
            </EditorField>
            <EditorField label={labels.interval}>
              {(fieldId) => (
                <>
                  <Input
                    id={fieldId}
                    name="sync_interval_minutes"
                    type="number"
                    min="1"
                    max="525600"
                    step="1"
                    placeholder={labels.disabled}
                    disabled={!credential}
                    aria-describedby={scheduleHelp ? scheduleHelpId : undefined}
                    value={credential ? interval : ""}
                    onChange={(event) => setInterval(event.target.value)}
                  />
                  {scheduleHelp && (
                    <FieldDescription id={scheduleHelpId}>{labels.scheduleRequiresCredential}</FieldDescription>
                  )}
                </>
              )}
            </EditorField>
          </div>
          {editorActions(labels, {
            busy: mutation.isPending,
            blocked: !canSave,
            onClose,
            error: mutation.error ? extractProxyErrorMessage(mutation.error) : undefined,
          })}
        </form>
        <AlertDialog
          open={sourceChange !== null}
          onOpenChange={(open) => {
            if (!open) setSourceChange(null);
          }}
        >
          <AlertDialogContent initialFocus={cancelSourceChange}>
            <AlertDialogHeader>
              <AlertDialogTitle>{labels.sourceChangeTitle}</AlertDialogTitle>
              <AlertDialogDescription>{labels.sourceChangeDescription}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel ref={cancelSourceChange}>{labels.cancel}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                closeOnClick={false}
                onClick={() => {
                  if (!sourceChange || mutation.isPending) return;
                  setSourceChange(null);
                  save(sourceChange);
                }}
              >
                {labels.confirmSourceChange}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

const capabilitiesSchema = z.record(z.string(), z.boolean());
const parametersSchema = z.record(z.string(), z.json());

function parseJson(raw: string): unknown {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return undefined;
  }
}

const modalityList = (raw: string) =>
  raw
    ? [
        ...new Set(
          raw
            .split(/[,，]/)
            .map((part) => part.trim())
            .filter(Boolean),
        ),
      ]
    : null;
const editedModalities = (raw: string, original: readonly string[] | null | undefined) =>
  original && original.join(", ") === raw ? [...original] : modalityList(raw);

export function CatalogModelEditor({
  providerId,
  model,
  labels,
  onCancel,
  onSaved,
}: {
  providerId: string;
  model?: CatalogModelDetails;
  labels: ManagementLabels;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [invalid, setInvalid] = useState<{ capabilities: boolean; parameters: boolean } | null>(null);
  const capabilitiesField = useRef<HTMLTextAreaElement>(null);
  const parametersField = useRef<HTMLTextAreaElement>(null);
  const { onClose, onSuccess, onError } = useSaveFeedback(labels, onCancel);
  const mutation = useMutation({
    mutationFn: ({ modelId, body }: { modelId: string; body: SaveCatalogModel }) =>
      saveCatalogModel(providerId, modelId, body),
    onSuccess,
    onError,
  });

  useEffect(() => {
    if (invalid) (invalid.capabilities ? capabilitiesField : parametersField).current?.focus();
  }, [invalid]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    const data = new FormData(event.currentTarget);
    const capabilities = capabilitiesSchema.safeParse(parseJson(value(data, "capabilities")));
    const parameters = parametersSchema.safeParse(parseJson(value(data, "parameters")));
    if (!capabilities.success || !parameters.success) {
      setInvalid({ capabilities: !capabilities.success, parameters: !parameters.success });
      return;
    }
    setInvalid(null);
    const candidate = {
      name: value(data, "name"),
      input_modalities: editedModalities(value(data, "inputs"), model?.input_modalities),
      output_modalities: editedModalities(value(data, "outputs"), model?.output_modalities),
      mode: nullable(data, "mode"),
      capabilities: capabilities.data,
      parameters: parameters.data,
    };
    const updates = model
      ? Object.fromEntries(
          Object.entries(candidate).filter(([key, next]) => {
            const original = model[key as keyof typeof candidate];
            return JSON.stringify(original) !== JSON.stringify(next);
          }),
        )
      : candidate;
    if (model && !Object.keys(updates).length) {
      onCancel();
      return;
    }
    mutation.mutate(
      {
        modelId: model?.id ?? value(data, "model_id"),
        body: { ...updates, version: model?.version ?? 0 },
      },
      { onSuccess: onSaved },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{model ? labels.editModel : labels.addModel}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <EditorField label={labels.modelId}>
              {(id) => <Input id={id} name="model_id" defaultValue={model?.id} required readOnly={Boolean(model)} />}
            </EditorField>
            <EditorField label={labels.modelName}>
              {(id) => <Input id={id} name="name" defaultValue={model?.name} required />}
            </EditorField>
            <EditorField label={labels.mode}>
              {(id) => <Input id={id} name="mode" defaultValue={model?.mode ?? ""} />}
            </EditorField>
            <EditorField label={labels.inputs}>
              {(id) => (
                <Input
                  id={id}
                  name="inputs"
                  placeholder={labels.modalitiesPlaceholder}
                  defaultValue={model?.input_modalities?.join(", ")}
                />
              )}
            </EditorField>
            <EditorField label={labels.outputs}>
              {(id) => (
                <Input id={id} name="outputs" placeholder="text" defaultValue={model?.output_modalities?.join(", ")} />
              )}
            </EditorField>
          </div>
          {(["capabilities", "parameters"] as const).map((field) => (
            <EditorField key={field} label={labels[field]}>
              {(id) => (
                <>
                  <Textarea
                    id={id}
                    ref={field === "capabilities" ? capabilitiesField : parametersField}
                    name={field}
                    className="font-mono"
                    defaultValue={JSON.stringify(model?.[field] ?? {}, null, 2)}
                    aria-invalid={invalid?.[field]}
                    aria-describedby={invalid?.[field] ? `${id}-error` : undefined}
                  />
                  {invalid?.[field] && (
                    <FieldError id={`${id}-error`} role={undefined}>
                      {field === "capabilities" ? labels.invalidCapabilities : labels.invalidJson}
                    </FieldError>
                  )}
                </>
              )}
            </EditorField>
          ))}
          {editorActions(labels, {
            busy: mutation.isPending,
            onClose,
            error: mutation.error ? extractProxyErrorMessage(mutation.error) : undefined,
          })}
        </form>
      </DialogContent>
    </Dialog>
  );
}
