import type { OnUrlUpdateFunction } from "nuqs/adapters/testing";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageSelector } from "@/components/LanguageSelector";
import { AppLocaleProvider } from "@/i18n/locale";
import type { ProviderProfile, SaveProvider, SyncRun } from "@/lib/providerCatalog";
import { fireEvent, renderWithProviders, screen, testQueryClient, waitFor, within } from "../../../../tests/test-utils";
import ProviderConfigurationPage from "./page";

const session = vi.hoisted(() => ({ isViewOnly: false }));
const catalogModelWrite = vi.fn();
const catalogProviderWrite = vi.fn();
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

vi.mock("@/app/(dashboard)/hooks/useAuthorized", () => ({
  default: () => ({ accessToken: "test-token", userId: "operator", userRole: "Admin", isViewOnly: session.isViewOnly }),
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/ui/provider-configuration" }));

beforeEach(() => {
  session.isViewOnly = false;
  catalogModelWrite.mockClear();
  catalogProviderWrite.mockClear();
  let providerProfile: ProviderProfile = managedProvider;
  let managedModels = [managedModel];
  let syncRuns: SyncRun[] = [completedRun];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    switch (url.pathname) {
      case "/public/providers/fields":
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
        return Response.json({
          credentials: [{ credential_name: "saved-deepseek", credential_info: { custom_llm_provider: "deepseek" } }],
        });
      case "/provider-catalog/providers":
        return Response.json({ data: [providerProfile] });
      case "/provider-catalog/providers/deepseek-source": {
        if (!(input instanceof Request) || input.method !== "PUT") return new Response(null, { status: 404 });
        const body: { profile: SaveProvider } = await input.json();
        catalogProviderWrite(body);
        providerProfile = { ...providerProfile, ...body.profile, version: providerProfile.version + 1 };
        return Response.json(providerProfile);
      }
      case "/provider-catalog/providers/deepseek-source/models":
        return Response.json({
          data: [
            ...managedModels,
            { ...managedModel, id: "missing-fixture", upstream_present: false },
            { ...managedModel, id: "unverified-fixture", upstream_present: null, input_modalities: null },
          ],
        });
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
          syncRuns = [queuedRun, completedRun];
          return Response.json(queuedRun);
        }
        return Response.json({ data: syncRuns });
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
  await user.click(form.getByRole("button", { name: "Advanced Settings" }));
  expect(form.getByRole("switch", { name: "Custom Pricing" })).toBeVisible();

  await user.click(parametersTab);
  expect(screen.getByRole("button", { name: "minimax_image/image-01" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("heading", { name: "Add Model" })).not.toBeInTheDocument();
  await waitFor(() => expect(onUrlUpdate.mock.lastCall?.[0].searchParams.toString()).toBe(""));
});

it("enriches model modalities without adding models missing from the credential's live list", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "api-key-management" } });
  const form = within(await screen.findByRole("tabpanel", { name: "Add Model" }));
  const fetchModels = form.getByRole("button", { name: "Fetch available models" });
  expect(fetchModels).toBeDisabled();

  await user.click(form.getByRole("combobox", { name: "Existing Credentials" }));
  await user.click(await screen.findByRole("option", { name: "saved-deepseek" }));
  expect(form.getByRole("combobox", { name: /^Provider/ })).toHaveValue("DeepSeek");
  await user.click(fetchModels);
  expect(await form.findByRole("status")).toHaveTextContent("1 model available");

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
  expect(await panel.findByRole("option", { name: "DeepSeek source" })).toBeVisible();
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

it("shows the provider catalog status and model modalities in Chinese", async () => {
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

  const listed = within(models.getByRole("row", { name: /deepseek-fixture/ }));
  expect(listed.getByRole("cell", { name: "已列出" })).toBeVisible();
  expect(listed.getByRole("cell", { name: "文本、图像" })).toBeVisible();
  expect(listed.getByRole("cell", { name: "文本" })).toBeVisible();

  const missing = within(models.getByRole("row", { name: /missing-fixture/ }));
  expect(missing.getByRole("cell", { name: "未列出" })).toBeVisible();
  const unverified = within(models.getByRole("row", { name: /unverified-fixture/ }));
  expect(unverified.getByRole("cell", { name: "未核实" })).toBeVisible();
  expect(unverified.getByRole("cell", { name: "未知" })).toBeVisible();

  await user.click(screen.getByRole("radio", { name: "English" }));
});

it("saves a changed API Base only after confirmation and keeps the draft when canceled", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  const editProvider = await screen.findByRole("button", { name: "Edit provider" });
  await user.click(editProvider);
  const editor = within(await screen.findByRole("dialog", { name: "Edit provider" }));
  expect(editor.getByRole("textbox", { name: "Display name" })).toHaveFocus();
  const apiBase = "https://api.deepseek.example/catalog";
  fireEvent.change(editor.getByRole("textbox", { name: "API Base" }), { target: { value: apiBase } });
  await user.click(editor.getByRole("button", { name: "Save" }));

  const confirmation = within(await screen.findByRole("alertdialog", { name: "Change sync source?" }));
  expect(confirmation.getByText(/models imported only from the old source/)).toBeVisible();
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

  expect(await screen.findByRole("option", { name })).toBeVisible();
  expect(screen.queryByRole("alertdialog", { name: "Change sync source?" })).not.toBeInTheDocument();
  expect(catalogProviderWrite).toHaveBeenCalledExactlyOnceWith({
    profile: expect.objectContaining({ name, version: managedProvider.version }),
  });
});

it("shows a queued sync at the control while keeping the catalog and previous results visible", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "provider-management" } });
  const panel = within(await screen.findByRole("tabpanel", { name: "Provider Management" }));
  const syncButton = await panel.findByRole("button", { name: "Sync now" });
  expect(await panel.findByRole("button", { name: "deepseek-fixture" })).toBeVisible();
  const history = within(await panel.findByRole("table", { name: "Sync history" }));
  expect(history.getByRole("cell", { name: "1 model synced" })).toBeVisible();
  await user.click(syncButton);

  await waitFor(() => expect(panel.getByRole("status")).toHaveTextContent("Queued"));
  expect(syncButton).toBeDisabled();
  expect(panel.getByRole("button", { name: "deepseek-fixture" })).toBeVisible();
  expect(history.getByRole("cell", { name: "Queued" })).toBeVisible();
  expect(history.getByRole("cell", { name: "1 model synced" })).toBeVisible();
});

it("keeps a view-only admin on model parameters when opening the API key tab URL", () => {
  session.isViewOnly = true;
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "api-key-management" } });

  expect(screen.getByRole("tab", { name: "Model Parameters" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("tab", { name: "Add Model" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Add Model" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Provider Management" })).not.toBeInTheDocument();
});
