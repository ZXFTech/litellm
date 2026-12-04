import type { OnUrlUpdateFunction } from "nuqs/adapters/testing";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageSelector } from "@/components/LanguageSelector";
import { AppLocaleProvider } from "@/i18n/locale";
import { renderWithProviders, screen, testQueryClient, waitFor, within } from "../../../../tests/test-utils";
import ProviderConfigurationPage from "./page";

const session = vi.hoisted(() => ({ isViewOnly: false }));

vi.mock("@/app/(dashboard)/hooks/useAuthorized", () => ({
  default: () => ({ accessToken: "test-token", userId: "operator", userRole: "Admin", isViewOnly: session.isViewOnly }),
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/ui/provider-configuration" }));

beforeEach(() => {
  session.isViewOnly = false;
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
      case "/credentials/model-discovery":
        if (url.searchParams.get("credential_name") !== "saved-deepseek") return new Response(null, { status: 404 });
        return Response.json({
          data: [
            {
              id: "deepseek-fixture",
              name: "DeepSeek Fixture Model",
              input_modalities: ["text", "image"],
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

it("fetches the selected credential's model list and shows the selected model's modalities", async () => {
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
  await user.click(option);
  await user.keyboard("{Escape}");

  expect(form.getByRole("columnheader", { name: "Input Modalities" })).toBeVisible();
  expect(form.getByRole("columnheader", { name: "Output Modalities" })).toBeVisible();
  const row = within(form.getByRole("row", { name: /deepseek-fixture/ }));
  expect(row.getByRole("cell", { name: /text.*image/i })).toBeVisible();
  expect(row.getByRole("cell", { name: /^text$/i })).toBeVisible();
});

it("keeps a view-only admin on model parameters when opening the API key tab URL", () => {
  session.isViewOnly = true;
  renderWithProviders(<ProviderConfigurationPage />, { searchParams: { tab: "api-key-management" } });

  expect(screen.getByRole("tab", { name: "Model Parameters" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("tab", { name: "Add Model" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Add Model" })).not.toBeInTheDocument();
});
