import type { OnUrlUpdateFunction } from "nuqs/adapters/testing";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Toaster } from "@/components/ui/sonner";
import { AppLocaleProvider } from "@/i18n/locale";
import type { ProviderProfile, SaveProvider, SyncRun } from "@/lib/providerCatalog";
import { toast } from "@/lib/toast";
import { fireEvent, renderWithProviders, screen, testQueryClient, waitFor, within } from "../../../../tests/test-utils";
import ProviderConfigurationPage from "./page";

const session = vi.hoisted(() => ({ isViewOnly: false }));
const catalogModelWrite = vi.fn();
const catalogProviderWrite = vi.fn();
const catalogSyncRequest = vi.fn();
let providerSaveGate: Promise<void> | undefined;
const managedProvider = {
  id: "deepseek-source",
  provider: "deepseek",
  name: "DeepSeek source",
  api_base: "https://api.deepseek.example/v1",
  credential_name: "saved-deepseek",
  sync_interval_minutes: 120,
  next_sync_at: null,
  version: 1,
} satisfies ProviderProfile;
const secondProvider = {
  ...managedProvider,
  id: "minimax-source",
  provider: "minimax",
  name: "MiniMax source",
  api_base: null,
  credential_name: null,
  sync_interval_minutes: null,
} satisfies ProviderProfile;
const managedModel = {
  id: "deepseek-fixture",
  name: "DeepSeek Fixture Model",
  mode: "chat",
  input_modalities: ["text", "image"],
  output_modalities: ["text"],
  capabilities: { supports_vision: true },
  parameters: { temperature: { default: 1 } },
  upstream_present: true,
  version: 1,
};
const completedRun = {
  id: "scheduled-run",
  provider_id: managedProvider.id,
  requested_at: "2026-12-01T00:00:00Z",
  started_at: "2026-12-01T00:00:01Z",
  finished_at: "2026-12-01T00:00:02Z",
  status: "succeeded",
  trigger: "scheduled",
  model_count: 1,
  error: null,
} satisfies SyncRun;
const queuedRun = {
  ...completedRun,
  id: "manual-run",
  requested_at: "2026-12-01T02:00:00Z",
  started_at: null,
  finished_at: null,
  status: "queued",
  trigger: "manual",
  model_count: null,
} satisfies SyncRun;
let manualSyncRun: SyncRun | null;
let manualSyncStartStatus: "queued" | "running";
let manualSyncRequestGate: Promise<void> | undefined;
let failProviderOptions = false;
let failCredentialOptions = false;
let failPricing = false;

vi.mock("@/app/(dashboard)/hooks/useAuthorized", () => ({
  default: () => ({ accessToken: "test-token", userId: "operator", userRole: "Admin", isViewOnly: session.isViewOnly }),
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/ui/provider-configuration" }));
vi.unmock("@/lib/toast");

beforeEach(() => {
  session.isViewOnly = false;
  catalogModelWrite.mockClear();
  catalogProviderWrite.mockClear();
  catalogSyncRequest.mockClear();
  providerSaveGate = undefined;
  manualSyncRun = null;
  manualSyncStartStatus = "queued";
  manualSyncRequestGate = undefined;
  failProviderOptions = false;
  failCredentialOptions = false;
  failPricing = false;
  let providerProfile: ProviderProfile = managedProvider;
  let managedModels = [managedModel];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    switch (url.pathname) {
      case "/public/providers/fields":
        if (failProviderOptions) {
          return Response.json({ detail: "Provider metadata temporarily unavailable" }, { status: 503 });
        }
        return Response.json([
          {
            provider: "Anthropic",
            provider_display_name: "Anthropic",
            litellm_provider: "anthropic",
            default_model_placeholder: "test-claude",
            credential_fields: [{ key: "api_key", label: "API Key", field_type: "password", required: true }],
          },
          {
            provider: "DeepSeek",
            provider_display_name: "DeepSeek",
            litellm_provider: "deepseek",
            default_model_placeholder: "deepseek-model",
            credential_fields: [{ key: "api_key", label: "API Key", field_type: "password", required: true }],
          },
        ]);
      case "/team/list":
        return Response.json([]);
      case "/public/litellm_model_cost_map":
      case "/get/ui_settings":
      case "/tag/list":
        return Response.json({});
      case "/credentials":
        if (failCredentialOptions) {
          return Response.json({ detail: "Credentials temporarily unavailable" }, { status: 503 });
        }
        return Response.json({
          credentials: [{ credential_name: "saved-deepseek", credential_info: { custom_llm_provider: "deepseek" } }],
        });
      case "/provider-catalog/providers":
        return Response.json({ data: [providerProfile, secondProvider] });
      case "/provider-catalog/pricing/preview": {
        if (!(input instanceof Request) || input.method !== "POST") return new Response(null, { status: 404 });
        if (failPricing) return Response.json({ detail: "Rates temporarily unavailable" }, { status: 503 });
        const { preview }: {
          preview: {
            provider: string;
            api_base?: string;
            credential_name?: string;
            models: { model: string }[];
          };
        } = await input.json();
        const matchesProfile =
          preview.provider === providerProfile.provider &&
          preview.api_base === providerProfile.api_base &&
          preview.credential_name === providerProfile.credential_name;
        return Response.json({
          data: preview.models.map(({ model }) => {
            const catalogPrice = matchesProfile && model === managedModel.id;
            const fallbackPrice = matchesProfile && model === "missing-fixture";
            return {
              model,
              model_name: null,
              source: catalogPrice ? "provider_catalog" : fallbackPrice ? "gateway_fallback" : "unavailable",
              currency: catalogPrice || fallbackPrice ? "CNY" : null,
              rates: catalogPrice
                ? { input_cost_per_token: 0.0000025, output_cost_per_token: 0.000008 }
                : fallbackPrice
                  ? { input_cost_per_token: 0, output_cost_per_token: 0.000004 }
                  : null,
              unit_rates: [],
              off_peak_pricing: null,
              off_peak_holidays: [],
              source_url: null,
              fallback_fields: [],
            };
          }),
        });
      }
      case "/provider-catalog/providers/deepseek-source": {
        if (!(input instanceof Request) || input.method !== "PUT") return new Response(null, { status: 404 });
        const body: { profile: SaveProvider } = await input.json();
        catalogProviderWrite(body);
        await providerSaveGate;
        providerProfile = { ...providerProfile, ...body.profile, version: providerProfile.version + 1 };
        return Response.json(providerProfile);
      }
      case "/provider-catalog/providers/deepseek-source/models":
        return Response.json({
          data: [
            ...managedModels,
            { ...managedModel, id: "missing-fixture", mode: "constructor", upstream_present: false },
            { ...managedModel, id: "unverified-fixture", upstream_present: null, input_modalities: null },
          ],
        });
      case "/provider-catalog/providers/minimax-source/models":
        return Response.json({ data: [{ ...managedModel, id: "minimax-fixture", name: "MiniMax Fixture Model" }] });
      case "/provider-catalog/providers/minimax-source/sync":
        return Response.json({ data: [] });
      case "/provider-catalog/providers/deepseek-source/models/deepseek-fixture": {
        if (!(input instanceof Request) || input.method !== "PUT") return new Response(null, { status: 404 });
        const body = await input.json();
        catalogModelWrite(body);
        const saved = { ...managedModel, ...body, version: managedModel.version + 1 };
        managedModels = [saved];
        return Response.json(saved);
      }
      case "/provider-catalog/providers/deepseek-source/sync":
        if (input instanceof Request && input.method === "POST") {
          catalogSyncRequest();
          await manualSyncRequestGate;
          const acceptedRun = { ...queuedRun, status: manualSyncStartStatus };
          manualSyncRun = acceptedRun;
          return Response.json(acceptedRun);
        }
        return Response.json({ data: manualSyncRun ? [manualSyncRun, completedRun] : [completedRun] });
      case "/provider-catalog/models":
        return Response.json({
          data:
            url.searchParams.get("provider") === "deepseek"
              ? [
                  {
                    id: managedModel.id,
                    name: managedModel.name,
                    input_modalities: managedModel.input_modalities,
                    output_modalities: ["image"],
                  },
                  { id: "catalog-only", name: "Catalog only", input_modalities: null, output_modalities: null },
                ]
              : [],
        });
      case "/credentials/model-discovery":
        if (url.searchParams.get("credential_name") !== "saved-deepseek") return new Response(null, { status: 404 });
        return Response.json({
          data: [
            {
              id: "deepseek-fixture",
              name: "DeepSeek Fixture Model",
              input_modalities: null,
              output_modalities: ["text"],
            },
          ],
        });
      case "/models":
      case "/v1/models":
        return Response.json({ data: [] });
      case "/v2/guardrails/list":
        return Response.json({ guardrails: [] });
      case "/telemetry/ui_events/enabled":
        return Response.json({ enabled: false });
      case "/model/info":
        return Response.json({
          data: [
            {
              litellm_params: { model: "minimax_image/image-01" },
              model_info: { mode: "image_generation" },
            },
          ],
        });
      default:
        throw new Error(`Unexpected request to ${url.pathname}`);
    }
  });
});

afterEach(() => {
  testQueryClient.clear();
  toast.dismiss();
  vi.unstubAllGlobals();
});

it("translates the selected model in place and keeps its known and unknown values in JSON", async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <AppLocaleProvider>
      <LanguageSelector />
      <ProviderConfigurationPage />
    </AppLocaleProvider>,
  );

  const provider = await screen.findByRole("option", { name: "MiniMax Image" });
  await user.selectOptions(screen.getByRole("combobox", { name: "Provider" }), provider);
  await user.click(await screen.findByRole("button", { name: "minimax_image/image-01" }));
  expect(await screen.findByRole("heading", { name: "Capabilities" })).toBeVisible();

  await user.click(screen.getByRole("radio", { name: "中文" }));
  expect(screen.getByRole("heading", { name: "供应商配置" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "添加模型" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "供应商管理" })).toBeVisible();
  expect(screen.getByRole("button", { name: "minimax_image/image-01" })).toHaveAttribute("aria-pressed", "true");
  expect(within(screen.getByRole("region", { name: "模型能力" })).getByText("返回思考内容")).toBeVisible();
  const promptRow = screen.getByRole("row", { name: /^prompt / });
  expect(within(promptRow).getByText("默认值")).toBeVisible();
  expect(within(promptRow).getAllByText("未知").length).toBeGreaterThan(0);

  await user.click(screen.getByRole("radio", { name: "JSON" }));
  const json = screen.getByLabelText("模型配置 JSON");
  expect(JSON.parse(json.textContent ?? "")).toMatchObject({
    model: "minimax_image/image-01",
    reasoning: { reasoning: "unsupported" },
    parameters: expect.arrayContaining([
      expect.objectContaining({ name: "prompt", defaultValue: null }),
      expect.objectContaining({ name: "n", options: [1], defaultValue: 1 }),
    ]),
  });

  await user.click(screen.getByRole("radio", { name: "English" }));
  expect(screen.getByRole("radio", { name: "JSON" })).toBeChecked();
  expect(screen.getByLabelText("Model configuration JSON")).toHaveTextContent('"model": "minimax_image/image-01"');
});

it("opens the complete Add Model form by keyboard and preserves the selected model on return", async () => {
  const user = userEvent.setup();
  const onUrlUpdate = vi.fn<OnUrlUpdateFunction>();
  renderWithProviders(<ProviderConfigurationPage />, {
    searchParams: { provider: "anthropic", litellm_model: "test-claude" },
    onUrlUpdate,
  });

  const provider = await screen.findByRole("option", { name: "MiniMax Image" });
  await user.selectOptions(screen.getByRole("combobox", { name: "Provider" }), provider);
  await user.click(await screen.findByRole("button", { name: "minimax_image/image-01" }));

  const parametersTab = screen.getByRole("tab", { name: "Model Parameters" });
  await user.click(parametersTab);
  await user.keyboard("{ArrowRight}{Enter}");

  const form = within(await screen.findByRole("tabpanel", { name: "Add Model" }));
  expect(form.getByRole("heading", { name: "Add Model" })).toBeVisible();
  expect(form.getByRole("combobox", { name: "Existing Credentials" })).toBeVisible();
  expect(form.queryByLabelText("API Key")).not.toBeInTheDocument();
  expect(form.getByRole("button", { name: "Test Connect" })).toBeVisible();
  expect(form.getByRole("button", { name: "Add Model" })).toBeVisible();
  const alias = await form.findByRole("textbox", { name: "Public Model Name (test-claude)" });
  fireEvent.change(alias, { target: { value: "my-claude-draft" } });
  await user.click(form.getByRole("button", { name: "Advanced Settings" }));
  expect(form.getByRole("switch", { name: "Custom Pricing" })).toBeVisible();

  await user.click(parametersTab);
  expect(screen.getByRole("button", { name: "minimax_image/image-01" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("heading", { name: "Add Model" })).not.toBeInTheDocument();
  await waitFor(() => expect(onUrlUpdate.mock.lastCall?.[0].searchParams.toString()).toBe(""));

  await user.click(screen.getByRole("tab", { name: "Add Model" }));
  expect(form.getByRole("textbox", { name: "Public Model Name (test-claude)" })).toHaveValue("my-claude-draft");
  expect(form.getByRole("switch", { name: "Custom Pricing" })).toBeVisible();
});

it("enriches model modalities without adding models missing from the credential's live list", async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <>
      <ProviderConfigurationPage />
      <Toaster />
    </>,
    { searchParams: { tab: "api-key-management" } },
  );
  const form = within(await screen.findByRole("tabpanel", { name: "Add Model" }));
  const fetchModels = form.getByRole("button", { name: "Fetch available models" });
  expect(fetchModels).toBeDisabled();

  await user.click(form.getByRole("combobox", { name: "Existing Credentials" }));
  await user.click(await screen.findByRole("option", { name: "saved-deepseek" }));
  expect(form.getByRole("combobox", { name: /^Provider/ })).toHaveValue("DeepSeek");
  await user.click(fetchModels);
  const notifications = within(screen.getByRole("region", { name: /Notifications/i }));
  expect(await notifications.findByText("1 model available")).toBeVisible();

  await user.click(form.getByRole("combobox", { name: "Select models" }));
  const option = await screen.findByRole("option", { name: /^deepseek-fixture/ });
  expect(option).toHaveTextContent("DeepSeek Fixture Model");
  expect(screen.queryByRole("option", { name: /^catalog-only/ })).not.toBeInTheDocument();
  await user.click(option);
  await user.keyboard("{Escape}");

  expect(form.getByRole("columnheader", { name: "Input Modalities" })).toBeVisible();
  expect(form.getByRole("columnheader", { name: "Output Modalities" })).toBeVisible();
  const row = within(form.getByRole("row", { name: /deepseek-fixture/ }));
  expect(row.getByRole("cell", { name: /text.*image/i })).toBeVisible();
  expect(row.getByRole("cell", { name: /^text$/i })).toBeVisible();
});

it("shows persisted catalog details and saves only the changed model value", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  const panel = within(await screen.findByRole("tabpanel", { name: "Provider Management" }));
  await waitFor(() => expect(panel.getByRole("combobox", { name: "Providers" })).toHaveTextContent("DeepSeek source"));
  expect(panel.getByText("saved-deepseek")).toBeVisible();

  await user.click(await panel.findByRole("button", { name: "deepseek-fixture" }));
  const editor = within(await screen.findByRole("dialog", { name: "Edit model" }));
  const name = editor.getByRole("textbox", { name: "Model name" });
  expect(name).toHaveValue(managedModel.name);
  expect(editor.getByRole("textbox", { name: "Capabilities (JSON)" })).toHaveValue(
    JSON.stringify(managedModel.capabilities, null, 2),
  );
  fireEvent.change(name, { target: { value: "Updated model display name" } });
  await user.click(editor.getByRole("button", { name: "Save" }));

  expect(await panel.findByText("Updated model display name")).toBeVisible();
  expect(catalogModelWrite).toHaveBeenCalledWith({ version: 1, name: "Updated model display name" });
});

it("shows the provider catalog status, model modalities, and scoped pricing in Chinese", async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <AppLocaleProvider>
      <LanguageSelector />
      <ProviderConfigurationPage />
    </AppLocaleProvider>,
    { searchParams: { tab: "provider-management" } },
  );

  await user.click(screen.getByRole("radio", { name: "中文" }));
  const models = within(await screen.findByRole("table", { name: "模型" }));
  expect(models.getByRole("columnheader", { name: "供应商目录" })).toBeVisible();
  expect(models.getByRole("columnheader", { name: "费率" })).toBeVisible();
  expect(models.getByRole("button", { name: "供应商目录状态说明" })).toHaveAccessibleDescription(
    "根据最近一次成功同步的供应商模型列表显示。",
  );

  const listed = within(models.getByRole("row", { name: /deepseek-fixture/ }));
  expect(listed.getByRole("cell", { name: "已列出" })).toBeVisible();
  expect(listed.getByRole("cell", { name: "对话" })).toBeVisible();
  expect(listed.getByRole("cell", { name: "文本、图像" })).toBeVisible();
  expect(listed.getByRole("cell", { name: "文本" })).toBeVisible();
  expect(await listed.findByText("供应商目录费率")).toBeVisible();
  expect(listed.getByRole("cell", { name: /CNY.*百万/ })).toHaveTextContent("2.5");

  const missing = within(models.getByRole("row", { name: /missing-fixture/ }));
  expect(missing.getByRole("cell", { name: "未列出" })).toBeVisible();
  expect(missing.getByRole("cell", { name: "constructor" })).toBeVisible();
  expect(missing.getByText("网关兜底费率")).toBeVisible();
  expect(missing.getByRole("cell", { name: /CNY.*百万/ })).toHaveTextContent(/\b0\b/);
  const unverified = within(models.getByRole("row", { name: /unverified-fixture/ }));
  expect(unverified.getByRole("cell", { name: "未核实" })).toBeVisible();
  expect(unverified.getByRole("cell", { name: "未知" })).toBeVisible();

  await user.click(screen.getByRole("radio", { name: "English" }));
});

it("keeps catalog rows available while retrying a failed pricing lookup", async () => {
  const user = userEvent.setup();
  failPricing = true;
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  const table = within(await screen.findByRole("table", { name: "Models" }));
  const retry = await screen.findByRole("button", { name: "Retry rates" });

  expect(screen.getByText("Could not load rate", { exact: true })).toBeVisible();
  expect(table.getByRole("button", { name: "deepseek-fixture" })).toBeEnabled();

  failPricing = false;
  await user.click(retry);
  expect(await table.findByText("Provider catalog rate")).toBeVisible();
  await user.tab();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Retry rates" })).not.toBeInTheDocument());
});

it("saves a changed API Base only after confirmation and keeps the draft when canceled", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  const editProvider = await screen.findByRole("button", { name: "Edit provider" });
  await user.click(editProvider);
  const editor = within(await screen.findByRole("dialog", { name: "Edit provider" }));
  await waitFor(() => expect(editor.getByRole("textbox", { name: "Display name" })).toHaveFocus());
  const apiBase = "https://api.deepseek.example/catalog";
  fireEvent.change(editor.getByRole("textbox", { name: "API Base" }), { target: { value: apiBase } });
  await user.click(editor.getByRole("button", { name: "Save" }));

  const confirmation = within(await screen.findByRole("alertdialog", { name: "Change sync source?" }));
  expect(confirmation.getByText(/models imported only from the old source/)).toBeVisible();
  expect(confirmation.getByText(/names and modalities inherited from the old source are cleared/i)).toBeVisible();
  expect(catalogProviderWrite).not.toHaveBeenCalled();
  await user.click(confirmation.getByRole("button", { name: "Cancel" }));
  expect(await editor.findByRole("textbox", { name: "API Base" })).toHaveValue(apiBase);
  expect(catalogProviderWrite).not.toHaveBeenCalled();

  await user.click(editor.getByRole("button", { name: "Save" }));
  const reopened = within(await screen.findByRole("alertdialog", { name: "Change sync source?" }));
  await user.click(reopened.getByRole("button", { name: "Confirm change" }));
  expect(await screen.findByText(apiBase)).toBeVisible();
  expect(catalogProviderWrite).toHaveBeenCalledExactlyOnceWith({
    profile: expect.objectContaining({ api_base: apiBase, version: managedProvider.version }),
  });
  await waitFor(() => expect(editProvider).toHaveFocus());
});

it("saves a display name change without confirmation when the sync source is equivalent", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  await user.click(await screen.findByRole("button", { name: "Edit provider" }));
  const editor = within(await screen.findByRole("dialog", { name: "Edit provider" }));
  const name = "Renamed DeepSeek source";
  fireEvent.change(editor.getByRole("textbox", { name: "Display name" }), { target: { value: name } });
  fireEvent.change(editor.getByRole("textbox", { name: "API Base" }), {
    target: { value: "HTTPS://API.DEEPSEEK.EXAMPLE/v1/" },
  });
  await user.click(editor.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.getByRole("combobox", { name: "Providers" })).toHaveTextContent(name));
  expect(screen.queryByRole("alertdialog", { name: "Change sync source?" })).not.toBeInTheDocument();
  expect(catalogProviderWrite).toHaveBeenCalledExactlyOnceWith({
    profile: expect.objectContaining({ name, version: managedProvider.version }),
  });
});

it("keeps scheduling disabled until a sync credential is selected", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  await user.click(await screen.findByRole("button", { name: "Edit provider" }));
  const editor = within(await screen.findByRole("dialog", { name: "Edit provider" }));
  const credential = editor.getByRole("combobox", { name: "Sync credential" });
  const interval = editor.getByRole("spinbutton", { name: "Sync interval (minutes)" });
  expect(interval).toHaveValue(120);

  await user.click(credential);
  await user.click(await screen.findByRole("option", { name: "None" }));
  expect(interval).toBeDisabled();
  expect(credential).toHaveAccessibleDescription("Select a sync credential to schedule updates");
  await user.click(credential);
  await user.click(await screen.findByRole("option", { name: "saved-deepseek" }));
  expect(interval).toBeEnabled();
  expect(interval).toHaveValue(120);

  await user.click(credential);
  await user.click(await screen.findByRole("option", { name: "None" }));
  await user.click(editor.getByRole("button", { name: "Save" }));
  const confirmation = within(await screen.findByRole("alertdialog", { name: "Change sync source?" }));
  await user.click(confirmation.getByRole("button", { name: "Confirm change" }));
  await waitFor(() =>
    expect(catalogProviderWrite).toHaveBeenCalledExactlyOnceWith({
      profile: expect.objectContaining({ credential_name: null, sync_interval_minutes: null }),
    }),
  );
});

it("lets a pending save finish after closing without dismissing a new editor", async () => {
  const user = userEvent.setup();
  const write = Promise.withResolvers<void>();
  providerSaveGate = write.promise;
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });

  const selection = await screen.findByRole("combobox", { name: "Providers" });
  await user.click(await screen.findByRole("button", { name: "Edit provider" }));
  const editor = within(await screen.findByRole("dialog", { name: "Edit provider" }));
  fireEvent.change(editor.getByRole("textbox", { name: "Display name" }), { target: { value: "Saved in background" } });
  const save = editor.getByRole("button", { name: "Save" });
  await user.click(save);
  expect(await editor.findByRole("status")).toHaveTextContent("Saving…");
  expect(save).toHaveFocus();
  expect(save).toHaveAttribute("aria-disabled", "true");
  await user.click(editor.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog", { name: "Edit provider" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Add provider" }));
  const newDialog = await screen.findByRole("dialog", { name: "Add provider" });
  const newName = within(newDialog).getByRole("textbox", { name: "Display name" });
  fireEvent.change(newName, { target: { value: "New draft" } });
  write.resolve();

  await waitFor(() => expect(selection).toHaveTextContent("Saved in background"));
  expect(newDialog).toBeVisible();
  expect(newName).toHaveValue("New draft");
  expect(catalogProviderWrite).toHaveBeenCalledTimes(1);
});

it("reports unavailable provider and credential options and retries without clearing the draft", async () => {
  failProviderOptions = true;
  failCredentialOptions = true;
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  await user.click(await screen.findByRole("button", { name: "Add provider" }));
  const editor = within(await screen.findByRole("dialog", { name: "Add provider" }));
  const provider = editor.getByRole("combobox", { name: "Provider" });
  const credential = editor.getByRole("combobox", { name: "Sync credential" });
  const name = editor.getByRole("textbox", { name: "Display name" });
  const retryProviders = await editor.findByRole("button", { name: "Retry loading providers" });
  expect(provider).toBeDisabled();
  expect(provider).toHaveAccessibleDescription("Couldn't load providers");
  expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
  await waitFor(() => expect(name).toHaveFocus());

  await user.type(name, "New catalog");
  failProviderOptions = false;
  await user.click(retryProviders);
  await waitFor(() => expect(provider).toBeEnabled());
  await user.click(provider);
  await user.click(await screen.findByRole("option", { name: "DeepSeek" }));
  const retryCredentials = await editor.findByRole("button", { name: "Retry loading sync credentials" });
  expect(credential).toBeDisabled();
  expect(credential).toHaveAccessibleDescription("Couldn't load sync credentials");
  expect(credential).toHaveTextContent("Select…");

  failCredentialOptions = false;
  await user.click(retryCredentials);
  await waitFor(() => expect(credential).toBeEnabled());
  await user.click(credential);
  await user.click(await screen.findByRole("option", { name: "saved-deepseek" }));
  expect(provider).toHaveTextContent("DeepSeek");
  expect(credential).toHaveTextContent("saved-deepseek");
  expect(name).toHaveValue("New catalog");
});

it("returns to the selected supplier and its own catalog after switching tabs", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  const selector = await screen.findByRole("combobox", { name: "Providers" });
  await waitFor(() => expect(selector).toBeEnabled());
  selector.focus();
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("option", { name: "MiniMax source" })).toBeVisible();
  await user.keyboard("{End}{Enter}");
  expect(await screen.findByRole("button", { name: "minimax-fixture" })).toBeVisible();
  await user.click(screen.getByRole("tab", { name: "Add Model" }));
  expect(await screen.findByRole("tabpanel", { name: "Add Model" })).toBeVisible();
  await user.click(screen.getByRole("tab", { name: "Provider Management" }));

  expect(await screen.findByRole("combobox", { name: "Providers" })).toHaveTextContent("MiniMax source");
  expect(await screen.findByRole("button", { name: "minimax-fixture" })).toBeVisible();
});

it("marks both invalid JSON fields and focuses the first error without saving", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  await user.click(await screen.findByRole("button", { name: "deepseek-fixture" }));
  const editor = within(await screen.findByRole("dialog", { name: "Edit model" }));
  const capabilities = editor.getByRole("textbox", { name: "Capabilities (JSON)" });
  const parameters = editor.getByRole("textbox", { name: "Parameters (JSON)" });
  fireEvent.change(capabilities, { target: { value: "{" } });
  fireEvent.change(parameters, { target: { value: "[" } });
  await user.click(editor.getByRole("button", { name: "Save" }));

  expect(capabilities).toHaveFocus();
  expect(capabilities).toHaveAccessibleDescription("Enter a JSON object with true or false values");
  expect(parameters).toHaveAccessibleDescription("Enter a JSON object");
  expect(catalogModelWrite).not.toHaveBeenCalled();
});

it("keeps manual sync progress in the button and shows completion once after switching tabs", async () => {
  const user = userEvent.setup();
  const request = Promise.withResolvers<void>();
  manualSyncRequestGate = request.promise;
  renderWithProviders(
    <>
      <Toaster />
      <ProviderConfigurationPage />
    </>,
    { searchParams: { tab: "provider-management" } },
  );
  const notifications = within(screen.getByRole("region", { name: /Notifications/i }));
  const panel = within(await screen.findByRole("tabpanel", { name: "Provider Management" }));
  const syncButton = await panel.findByRole("button", { name: "Sync now" });
  expect(await panel.findByRole("button", { name: "deepseek-fixture" })).toBeVisible();
  const history = within(await panel.findByRole("table", { name: "Sync history" }));
  expect(history.getByRole("cell", { name: "1 model synced" })).toBeVisible();
  await user.click(syncButton);

  const loadingButton = await panel.findByRole("button", { name: "Syncing" });
  expect(loadingButton).toHaveFocus();
  expect(loadingButton).toHaveAttribute("aria-busy", "true");
  expect(loadingButton).toHaveAttribute("aria-disabled", "true");
  expect(panel.queryByRole("status")).not.toBeInTheDocument();
  expect(history.queryByRole("cell", { name: "Syncing" })).not.toBeInTheDocument();
  await user.keyboard("{Enter}");
  expect(catalogSyncRequest).toHaveBeenCalledTimes(1);
  request.resolve();
  expect(await history.findByRole("cell", { name: "Syncing" })).toBeVisible();
  expect(panel.getByRole("button", { name: "deepseek-fixture" })).toBeVisible();
  expect(history.getByRole("cell", { name: "1 model synced" })).toBeVisible();
  expect(notifications.queryByRole("listitem")).not.toBeInTheDocument();

  manualSyncRun = { ...completedRun, id: queuedRun.id, trigger: "manual", model_count: 2 };
  expect(await notifications.findByText("2 models synced", {}, { timeout: 4000 })).toBeVisible();
  expect(panel.getByRole("button", { name: "Sync now" })).toBeEnabled();
  expect(panel.queryByRole("status")).not.toBeInTheDocument();
  expect(history.getByRole("cell", { name: "2 models synced" })).toBeVisible();

  await user.click(screen.getByRole("tab", { name: "Model Parameters" }));
  await user.click(screen.getByRole("tab", { name: "Provider Management" }));
  const reopenedPanel = within(await screen.findByRole("tabpanel", { name: "Provider Management" }));
  expect(await reopenedPanel.findByRole("cell", { name: "2 models synced" })).toBeVisible();
  expect(notifications.getAllByText("2 models synced")).toHaveLength(1);
});

it("labels a running sync consistently in Chinese and leaves a failed result in history", async () => {
  const user = userEvent.setup();
  manualSyncStartStatus = "running";
  renderWithProviders(
    <AppLocaleProvider>
      <LanguageSelector />
      <Toaster />
      <ProviderConfigurationPage />
    </AppLocaleProvider>,
    { searchParams: { tab: "provider-management" } },
  );
  await user.click(screen.getByRole("radio", { name: "中文" }));

  const panel = within(await screen.findByRole("tabpanel", { name: "供应商管理" }));
  await user.click(await panel.findByRole("button", { name: "立即同步" }));
  const history = within(await panel.findByRole("table", { name: "同步记录" }));
  expect(await history.findByRole("cell", { name: "同步中" })).toBeVisible();
  expect(panel.getByRole("button", { name: "同步中" })).toBeVisible();

  const error = "Provider credentials rejected the sync";
  manualSyncRun = { ...queuedRun, status: "failed", finished_at: completedRun.finished_at, error };
  const notifications = within(screen.getByRole("region", { name: /Notifications/i }));
  expect(await notifications.findByText("同步失败", {}, { timeout: 4000 })).toBeVisible();
  expect(notifications.getByText(error)).toBeVisible();
  expect(history.getByRole("cell", { name: error })).toBeVisible();
  expect(panel.queryByRole("alert")).not.toBeInTheDocument();
  expect(panel.getByRole("button", { name: "立即同步" })).toBeEnabled();
  await user.click(screen.getByRole("radio", { name: "English" }));
});

it("keeps a view-only admin on model parameters when opening the API key tab URL", () => {
  session.isViewOnly = true;
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "api-key-management" } });

  expect(screen.getByRole("tab", { name: "Model Parameters" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("tab", { name: "Add Model" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Add Model" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Provider Management" })).not.toBeInTheDocument();
});
