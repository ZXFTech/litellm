import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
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
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { resolveLitellmProviderSlug } from "@/components/provider_info_helpers";
import type { CredentialItem, ProviderCreateInfo } from "@/components/networking";
import { extractProxyErrorMessage } from "@/lib/http/client";
import {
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

function editorActions(labels: ManagementLabels, busy: boolean, onCancel: () => void, error?: string) {
  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          {labels.cancel}
        </Button>
        <Button type="submit" disabled={busy}>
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
  providerOptions: readonly ProviderCreateInfo[];
  credentials: readonly CredentialItem[];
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
  const providerField = useRef<HTMLSelectElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const cancelSourceChange = useRef<HTMLButtonElement>(null);
  const credentialOptions = credentials.filter(({ credential_info }) => {
    const slug = credential_info?.custom_llm_provider;
    return typeof slug === "string" && resolveLitellmProviderSlug(slug) === provider;
  });
  const mutation = useMutation({
    mutationFn: ({ providerId, body }: { providerId: string; body: SaveProvider }) => saveProvider(providerId, body),
    onSuccess: (_, { providerId }) => onSaved(providerId),
  });

  function save(body: SaveProvider) {
    id.current ??= localId();
    mutation.mutate({ providerId: id.current, body });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending || sourceChange) return;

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
        if (!open && !mutation.isPending && !sourceChange) onCancel();
      }}
    >
      <DialogContent
        className="sm:max-w-2xl"
        showCloseButton={false}
        initialFocus={profile ? nameField : providerField}
        finalFocus={returnFocus ? () => returnFocus : undefined}
      >
        <DialogHeader>
          <DialogTitle>{profile ? labels.editProvider : labels.addProvider}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" aria-busy={mutation.isPending} onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <EditorField label={labels.provider}>
              {(fieldId) => (
                <NativeSelect
                  id={fieldId}
                  ref={providerField}
                  className="w-full"
                  value={provider}
                  disabled={Boolean(profile)}
                  required
                  onChange={(event) => {
                    setProvider(event.target.value);
                    setCredential("");
                  }}
                >
                  <NativeSelectOption value="" disabled>
                    {labels.select}
                  </NativeSelectOption>
                  {profile &&
                    !providerOptions.some(({ litellm_provider }) => litellm_provider === profile.provider) && (
                      <NativeSelectOption value={profile.provider}>{profile.provider}</NativeSelectOption>
                    )}
                  {[...new Map(providerOptions.map((item) => [item.litellm_provider, item])).values()].map((item) => (
                    <NativeSelectOption key={item.litellm_provider} value={item.litellm_provider}>
                      {item.provider_display_name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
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
                <NativeSelect
                  id={fieldId}
                  className="w-full"
                  name="credential_name"
                  value={credential}
                  aria-describedby={credential ? undefined : scheduleHelpId}
                  onChange={(event) => setCredential(event.target.value)}
                >
                  <NativeSelectOption value="">{labels.noCredential}</NativeSelectOption>
                  {profile?.credential_name &&
                    !credentialOptions.some(({ credential_name }) => credential_name === profile.credential_name) && (
                      <NativeSelectOption value={profile.credential_name}>{profile.credential_name}</NativeSelectOption>
                    )}
                  {credentialOptions.map(({ credential_name }) => (
                    <NativeSelectOption key={credential_name} value={credential_name}>
                      {credential_name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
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
                    aria-describedby={credential ? undefined : scheduleHelpId}
                    value={credential ? interval : ""}
                    onChange={(event) => setInterval(event.target.value)}
                  />
                  {!credential && (
                    <FieldDescription id={scheduleHelpId}>{labels.scheduleRequiresCredential}</FieldDescription>
                  )}
                </>
              )}
            </EditorField>
          </div>
          {editorActions(
            labels,
            mutation.isPending,
            onCancel,
            mutation.error ? extractProxyErrorMessage(mutation.error) : undefined,
          )}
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
  const mutation = useMutation({
    mutationFn: ({ modelId, body }: { modelId: string; body: SaveCatalogModel }) =>
      saveCatalogModel(providerId, modelId, body),
    onSuccess: onSaved,
  });

  useEffect(() => {
    if (invalid) (invalid.capabilities ? capabilitiesField : parametersField).current?.focus();
  }, [invalid]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    mutation.mutate({
      modelId: model?.id ?? value(data, "model_id"),
      body: { ...updates, version: model?.version ?? 0 },
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onCancel();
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
          {editorActions(
            labels,
            mutation.isPending,
            onCancel,
            mutation.error ? extractProxyErrorMessage(mutation.error) : undefined,
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
