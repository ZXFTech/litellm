import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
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

function localId() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function ProviderEditor({
  profile,
  providerOptions,
  credentials,
  labels,
  onCancel,
  onSaved,
}: {
  profile?: ProviderProfile;
  providerOptions: readonly ProviderCreateInfo[];
  credentials: readonly CredentialItem[];
  labels: ManagementLabels;
  onCancel: () => void;
  onSaved: (providerId: string) => void;
}) {
  const id = useRef(profile?.id);
  const [version] = useState(profile?.version ?? 0);
  const [provider, setProvider] = useState(profile?.provider ?? "");
  const credentialOptions = credentials.filter(({ credential_info }) => {
    const slug = credential_info?.custom_llm_provider;
    return typeof slug === "string" && resolveLitellmProviderSlug(slug) === provider;
  });
  const mutation = useMutation({
    mutationFn: ({ providerId, data }: { providerId: string; data: FormData }) =>
      saveProvider(providerId, {
        provider,
        name: value(data, "name"),
        api_base: nullable(data, "api_base"),
        credential_name: nullable(data, "credential_name"),
        sync_interval_minutes: Number(value(data, "sync_interval_minutes")) || null,
        version,
      }),
    onSuccess: (_, { providerId }) => onSaved(providerId),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    id.current ??= localId();
    mutation.mutate({ providerId: id.current, data: new FormData(event.currentTarget) });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{profile ? labels.editProvider : labels.addProvider}</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <EditorField label={labels.provider}>
              {(fieldId) => (
                <NativeSelect
                  id={fieldId}
                  className="w-full"
                  value={provider}
                  disabled={Boolean(profile)}
                  required
                  onChange={(event) => setProvider(event.target.value)}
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
              {(fieldId) => <Input id={fieldId} name="name" defaultValue={profile?.name} required />}
            </EditorField>
            <EditorField label={labels.apiBase}>
              {(fieldId) => <Input id={fieldId} name="api_base" type="url" defaultValue={profile?.api_base ?? ""} />}
            </EditorField>
            <EditorField label={labels.credential}>
              {(fieldId) => (
                <NativeSelect
                  key={provider}
                  id={fieldId}
                  className="w-full"
                  name="credential_name"
                  defaultValue={profile?.credential_name ?? ""}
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
                <Input
                  id={fieldId}
                  name="sync_interval_minutes"
                  type="number"
                  min="1"
                  max="525600"
                  step="1"
                  placeholder={labels.disabled}
                  defaultValue={profile?.sync_interval_minutes ?? ""}
                />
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
      </CardContent>
    </Card>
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
  const [invalid, setInvalid] = useState<"capabilities" | "parameters" | null>(null);
  const mutation = useMutation({
    mutationFn: ({ modelId, body }: { modelId: string; body: SaveCatalogModel }) =>
      saveCatalogModel(providerId, modelId, body),
    onSuccess: onSaved,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const capabilities = capabilitiesSchema.safeParse(parseJson(value(data, "capabilities")));
    const parameters = parametersSchema.safeParse(parseJson(value(data, "parameters")));
    if (!capabilities.success || !parameters.success) {
      setInvalid(capabilities.success ? "parameters" : "capabilities");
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
                    name={field}
                    className="font-mono"
                    defaultValue={JSON.stringify(model?.[field] ?? {}, null, 2)}
                    aria-invalid={invalid === field}
                    aria-describedby={invalid === field ? `${id}-error` : undefined}
                  />
                  {invalid === field && (
                    <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
                      {field === "capabilities" ? labels.invalidCapabilities : labels.invalidJson}
                    </p>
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
