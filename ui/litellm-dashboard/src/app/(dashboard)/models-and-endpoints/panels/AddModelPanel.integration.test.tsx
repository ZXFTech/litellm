import { useSyncExternalStore } from "react";
import {
  act,
  fireEvent,
  renderWithProviders,
  screen,
  testQueryClient,
  waitFor,
  within,
} from "../../../../../tests/test-utils";
import { useQueryStates } from "nuqs";
import type { OnUrlUpdateFunction } from "nuqs/adapters/testing";
import userEvent, { PointerEventsCheckLevel } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CredentialItem } from "@/components/networking";
import { AppLocaleProvider, useAppLocale } from "@/i18n/locale";
import { providerCatalogKey } from "@/lib/providerCatalog";
import { toast } from "@/lib/toast";
import { ADD_MODEL_PREFILL_PARAMS } from "../addModelPrefill";
import AddModelPanel from "./AddModelPanel";

const modelCreateCall = vi.fn();
const mockPtuEnabled = vi.fn();
const mockAuthorized = vi.fn();
const credentialFixtures = vi.fn<() => CredentialItem[]>();

beforeEach(() => {
  credentialFixtures.mockReturnValue([]);
});

vi.mock("@/components/networking", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/networking")>();
  return {
    ...actual,
    modelCreateCall: (accessToken: string, model: unknown) => modelCreateCall(accessToken, model),
    modelAvailableCall: vi.fn().mockResolvedValue({ data: [{ id: "group-a" }] }),
  };
});

vi.mock("@/app/(dashboard)/hooks/useAuthorized", () => ({ default: () => mockAuthorized() }));

vi.mock("@/app/(dashboard)/hooks/uiSettings/usePtuCostAttributionEnabled", () => ({
  usePtuCostAttributionEnabled: () => mockPtuEnabled(),
}));

const mockUseModelCostMap = vi.fn();

vi.mock("@/app/(dashboard)/hooks/models/useModelCostMap", () => ({
  useModelCostMap: (...args: unknown[]) => mockUseModelCostMap(...args),
}));

vi.mock("@/app/(dashboard)/hooks/credentials/useCredentials", () => ({
  useCredentials: () => ({ data: { credentials: credentialFixtures() } }),
}));

vi.mock("@/app/(dashboard)/hooks/teams/useTeams", () => ({
  useTeams: () => ({ data: [] }),
  useInfiniteTeams: () => ({
    data: { pages: [{ teams: [], total: 0, page: 1, page_size: 20, total_pages: 1 }] },
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isLoading: false,
  }),
}));

vi.mock("@/app/(dashboard)/hooks/guardrails/useGuardrails", () => ({
  useGuardrails: () => ({ data: { guardrails: [{ guardrail_name: "g-1" }] }, isLoading: false, error: null }),
}));

vi.mock("@/app/(dashboard)/hooks/tags/useTags", () => ({
  useTags: () => ({ data: {}, isLoading: false, error: null }),
}));

vi.mock("@/app/(dashboard)/hooks/providers/useProviderFields", () => ({
  useProviderFields: () => ({
    data: [
      {
        provider: "OpenAI",
        provider_display_name: "OpenAI",
        litellm_provider: "openai",
        default_model_placeholder: "gpt-4o",
        credential_fields: [
          { key: "api_key", label: "API Key", field_type: "password", required: false },
          { key: "api_base", label: "API Base", field_type: "text", required: false },
        ],
      },
      {
        provider: "Anthropic",
        provider_display_name: "Anthropic",
        litellm_provider: "anthropic",
        default_model_placeholder: "claude-3-opus",
        credential_fields: [{ key: "api_key", label: "API Key", field_type: "password", required: false }],
      },
      {
        provider: "TypeSafe",
        provider_display_name: "TypeSafe",
        litellm_provider: "typesafe",
        default_model_placeholder: "jev-latest",
        credential_fields: [{ key: "api_key", label: "API Key", field_type: "password", required: false }],
      },
    ],
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/components/vector_store_management/VectorStoreSelector", () => ({
  default: () => <div data-testid="vector-store-selector" />,
}));

type Catalog = Record<string, { litellm_provider: string }>;

const createCatalogFeed = () => {
  let current: Catalog | undefined;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    useData: () => ({ data: useSyncExternalStore(subscribe, () => current) }),
    publish: (next: Catalog) => {
      current = next;
      listeners.forEach((listener) => listener());
    },
  };
};

const lastCreatedModel = () => modelCreateCall.mock.calls.at(-1)?.[1];

const PROXY_ADMIN = {
  token: "t",
  accessToken: "test-access-token",
  userId: "user-1",
  userEmail: "a@b.c",
  userRole: "proxy_admin",
  premiumUser: true,
  disabledPersonalKeyCreation: false,
  showSSOBanner: false,
};

const alwaysMounted = {
  api_key: undefined,
  api_base: undefined,
  custom_llm_provider: "openai",
  model: "gpt-4o",
};

const advancedOpenExtras = {
  guardrails: undefined,
  tags: undefined,
  use_in_pass_through: undefined,
  vector_store_ids: undefined,
};

const baseModelInfo = { access_groups: undefined, mode: undefined };

const { api_base: _omitted, ...ALWAYS_MOUNTED_WITHOUT_API_BASE } = alwaysMounted;

function LocaleSwitchForTest() {
  const { locale, setLocale } = useAppLocale();
  return (
    <button type="button" onClick={() => setLocale(locale === "en" ? "zh-CN" : "en")}>
      Switch language
    </button>
  );
}

function ModelPrefillForTest() {
  const [, setPrefill] = useQueryStates(ADD_MODEL_PREFILL_PARAMS);
  return (
    <button type="button" onClick={() => void setPrefill({ provider: "openai", litellm_model: "gpt-4o-2024-08-06" })}>
      Open another model
    </button>
  );
}

const setup = async (searchParams?: string, onUrlUpdate?: OnUrlUpdateFunction) => {
  const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
  renderWithProviders(<AddModelPanel />, { searchParams, onUrlUpdate });
  await screen.findByText("Provider");

  const openAdvanced = async () => {
    await user.click(screen.getByText("Advanced Settings"));
    await waitFor(() => expect(screen.getByText("Tags")).toBeVisible());
  };

  const closeAdvanced = async () => {
    await user.click(screen.getByText("Advanced Settings"));
    await waitFor(() => expect(screen.getByText("Tags")).not.toBeVisible());
  };

  const fillRequired = async (modelName = "gpt-4o") => {
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByText("OpenAI"));
    await user.type(await screen.findByPlaceholderText("gpt-3.5-turbo"), modelName);
  };

  const submit = async () => {
    await user.click(screen.getByTestId("add-model-btn"));
    await waitFor(() => expect(modelCreateCall).toHaveBeenCalled());
  };

  const submitExpectingRejection = async (message: string) => {
    await user.click(screen.getByTestId("add-model-btn"));
    await screen.findByText(message);
  };

  return { user, openAdvanced, closeAdvanced, fillRequired, submit, submitExpectingRejection };
};

describe("AddModelPanel submit payload contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseModelCostMap.mockReturnValue({ data: {} });
    mockPtuEnabled.mockReturnValue(false);
    mockAuthorized.mockReturnValue(PROXY_ADMIN);
  });

  it("translates both the model form and provider field labels without clearing a draft", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppLocaleProvider>
        <LocaleSwitchForTest />
        <AddModelPanel />
      </AppLocaleProvider>,
      { searchParams: "?provider=openai" },
    );

    fireEvent.change(await screen.findByPlaceholderText("gpt-3.5-turbo"), { target: { value: "fixture-model" } });

    await user.click(screen.getByRole("button", { name: "Switch language" }));
    expect(await screen.findByRole("heading", { name: "添加模型" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "已有凭证" })).toBeVisible();
    expect(screen.getByRole("button", { name: "获取可用模型" })).toBeDisabled();
    expect(screen.getByLabelText("API 密钥")).toBeVisible();
    expect(screen.getByPlaceholderText("gpt-3.5-turbo")).toHaveValue("fixture-model");

    await user.click(screen.getByRole("button", { name: "Switch language" }));
    expect(await screen.findByRole("heading", { name: "Add Model" })).toBeVisible();
    expect(screen.getByPlaceholderText("gpt-3.5-turbo")).toHaveValue("fixture-model");
  });

  it("fills Provider from a saved credential and submits the model using that provider and credential", async () => {
    credentialFixtures.mockReturnValue([
      {
        credential_name: "saved-openai",
        credential_info: { custom_llm_provider: "openai" },
        credential_values: {},
      },
    ]);
    const { user, submit } = await setup();

    await user.click(screen.getByRole("combobox", { name: "Existing Credentials" }));
    await user.click(await screen.findByRole("option", { name: "saved-openai" }));
    expect(screen.getByRole("combobox", { name: /^Provider/ })).toHaveValue("OpenAI");
    expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();
    fireEvent.change(await screen.findByPlaceholderText("gpt-3.5-turbo"), { target: { value: "fixture-openai" } });
    await submit();

    expect(lastCreatedModel()).toMatchObject({
      model_name: "fixture-openai",
      litellm_params: {
        custom_llm_provider: "openai",
        litellm_credential_name: "saved-openai",
        model: "fixture-openai",
      },
    });
  });

  it("submits a catalog model with an inline API key and no saved credential", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
      if (url.pathname !== "/provider-catalog/models" || url.searchParams.get("provider") !== "openai") {
        throw new Error(`Unexpected request to ${url.pathname}`);
      }
      return Response.json({
        data: [{ id: "catalog-model", name: "Catalog model", input_modalities: ["text"], output_modalities: ["text"] }],
      });
    });
    try {
      const { user, submit } = await setup("provider=openai");
      fireEvent.change(await screen.findByLabelText("API Key"), { target: { value: "inline-test-key" } });
      await user.click(await screen.findByRole("combobox", { name: "Select models" }));
      await user.click(await screen.findByRole("option", { name: /^catalog-model/ }));
      await user.keyboard("{Escape}");
      await submit();

      expect(lastCreatedModel()).toMatchObject({
        model_name: "catalog-model",
        litellm_params: { custom_llm_provider: "openai", model: "catalog-model", api_key: "inline-test-key" },
      });
    } finally {
      testQueryClient.removeQueries({ queryKey: providerCatalogKey });
      fetch.mockRestore();
    }
  });

  it.each([
    { entry: "API key", credentialOnly: false, source: "gateway_fallback", sourceLabel: /gateway fallback/i },
    { entry: "credential", credentialOnly: true, source: "provider_catalog", sourceLabel: /provider catalog/i },
  ])("previews $entry pricing with the selected model and scope", async ({ credentialOnly, source, sourceLabel }) => {
    const model = "fixture-pricing-model";
    const credentialName = "pricing-test-credential";
    const directBase = "https://pricing.example.test/v1";
    const requests: unknown[] = [];
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
      if (url.pathname === "/provider-catalog/models") {
        return Response.json({ data: [{ id: model, name: model }] });
      }
      if (url.pathname === "/provider-catalog/pricing/preview" && input instanceof Request) {
        const body = await input.json();
        requests.push(body);
        if (requests.length === 1) {
          return Response.json({ error: "Rates temporarily unavailable" }, { status: 503 });
        }
        return Response.json({
          data: body.preview.models.map(({ model, model_name }: { model: string; model_name?: string }) => ({
            model,
            model_name,
            source,
            currency: "CNY",
            rates: { input_cost_per_token: 0.000003125, output_cost_per_token: 0.0000157 },
            fallback_fields: [],
          })),
        });
      }
      throw new Error(`Unexpected request to ${url.pathname}`);
    });
    try {
      credentialFixtures.mockReturnValue([
        {
          credential_name: credentialName,
          credential_info: { custom_llm_provider: "openai" },
          credential_values: {},
        },
      ]);
      const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
      renderWithProviders(<AddModelPanel hideInlineApiKey={credentialOnly} />, {
        searchParams: credentialOnly ? "" : "provider=openai",
      });
      if (credentialOnly) {
        await user.click(await screen.findByRole("combobox", { name: "Existing Credentials" }));
        await user.click(await screen.findByRole("option", { name: credentialName }));
        expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();
      } else {
        fireEvent.change(await screen.findByLabelText("API Base"), { target: { value: directBase } });
        fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "inline-key-not-sent-in-preview" } });
      }
      await user.click(await screen.findByRole("combobox", { name: "Select models" }));
      await user.click(await screen.findByRole("option", { name: model }));
      await user.keyboard("{Escape}");

      const table = within(screen.getByRole("table", { name: "Model Mappings" }));
      expect(table.getByRole("columnheader", { name: "Reference Rate" })).toBeVisible();
      await user.click(await screen.findByRole("button", { name: "Retry rates" }));
      expect(await table.findByText(sourceLabel)).toBeVisible();
      expect(table.getByText("CNY / per million tokens")).toBeVisible();
      expect(table.getByText(/3\.125/)).toBeVisible();
      expect(requests).toContainEqual({
        preview: {
          provider: "openai",
          ...(credentialOnly ? { credential_name: credentialName } : { api_base: directBase }),
          models: [{ model, model_name: model }],
        },
      });
      await user.click(screen.getByRole("button", { name: "Advanced Settings" }));
      await user.click(await screen.findByRole("switch", { name: "Custom Pricing" }));
      expect(screen.getByText("Draft includes custom pricing settings")).toBeVisible();
      expect(table.getByText(sourceLabel)).toBeVisible();

      const extraParams = screen.getByLabelText("LiteLLM Params");
      fireEvent.change(extraParams, { target: { value: '{"rpm": 7}' } });
      expect(table.getByText(sourceLabel)).toBeVisible();
      fireEvent.change(extraParams, { target: { value: '{"model": "other-model"}' } });
      expect(table.getByText("Advanced routing override")).toBeVisible();
      expect(table.queryByText(sourceLabel)).not.toBeInTheDocument();
    } finally {
      testQueryClient.removeQueries({ queryKey: providerCatalogKey });
      fetch.mockRestore();
    }
  });

  it("submits once when the form receives repeated submits and shows loading inside its button", async () => {
    const { fillRequired } = await setup();
    await fillRequired();
    const pending = Promise.withResolvers<unknown>();
    modelCreateCall.mockReturnValueOnce(pending.promise);
    const button = screen.getByTestId("add-model-btn");
    const form = button.closest("form")!;

    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    await waitFor(() => expect(button).toHaveAttribute("aria-busy", "true"));
    expect(modelCreateCall).toHaveBeenCalledTimes(1);
    fireEvent.submit(form);
    await act(async () => pending.resolve({}));
    await waitFor(() => expect(button).toHaveAttribute("aria-busy", "false"));
    expect(modelCreateCall).toHaveBeenCalledTimes(1);
  });

  it("reports all rejected models together and retries only the remaining aliases", async () => {
    const success = vi.spyOn(toast, "success");
    const warning = vi.spyOn(toast, "warning");
    const modelsKey = ["models", "list", "partial-submit-test"];
    testQueryClient.setQueryData(modelsKey, { data: [] });
    mockUseModelCostMap.mockReturnValue({
      data: {
        "first-model": { litellm_provider: "openai" },
        "second-model": { litellm_provider: "openai" },
        "third-model": { litellm_provider: "openai" },
      },
    });
    modelCreateCall
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("Second model rejected"))
      .mockRejectedValueOnce(new Error("Third model is unavailable"));

    try {
      const { user } = await setup("?provider=openai");
      const picker = await screen.findByPlaceholderText("Select models");
      await user.click(picker);
      for (const model of ["first-model", "second-model", "third-model"]) {
        await user.click(await screen.findByRole("option", { name: model }));
      }
      await user.keyboard("{Escape}");

      const auth = screen.getByLabelText("API Key");
      fireEvent.change(auth, { target: { value: "draft-test-key" } });
      const secondAlias = screen.getByRole("textbox", { name: "Public Model Name (second-model)" });
      const button = screen.getByTestId("add-model-btn");
      fireEvent.change(secondAlias, { target: { value: "" } });
      await user.click(button);
      await waitFor(() => expect(secondAlias).toHaveFocus());
      expect(secondAlias).toHaveAttribute("aria-invalid", "true");
      expect(secondAlias).toHaveAccessibleDescription("All model mappings must have valid public names");
      expect(modelCreateCall).not.toHaveBeenCalled();

      fireEvent.change(secondAlias, { target: { value: "second-alias" } });
      fireEvent.change(screen.getByDisplayValue("third-model"), { target: { value: "third-alias" } });
      await user.click(button);

      await waitFor(() => expect(screen.queryByDisplayValue("first-model")).not.toBeInTheDocument());
      expect(screen.getByDisplayValue("second-alias")).toBeInTheDocument();
      expect(screen.getByDisplayValue("third-alias")).toBeInTheDocument();
      expect(auth).toHaveValue("draft-test-key");
      expect(testQueryClient.getQueryState(modelsKey)?.isInvalidated).toBe(true);
      expect(warning).toHaveBeenCalledTimes(1);
      expect(warning).toHaveBeenCalledWith("Added 1 of 3 models. 2 models are ready to retry", {
        description: "second-alias: Second model rejected · third-alias: Third model is unavailable",
      });
      expect(success).not.toHaveBeenCalled();

      await user.click(button);
      await waitFor(() => expect(success).toHaveBeenCalledWith("Added 2 models"));
      expect(modelCreateCall.mock.calls.map(([, { model_name }]) => model_name)).toEqual([
        "first-model",
        "second-alias",
        "third-alias",
        "second-alias",
        "third-alias",
      ]);
      expect(screen.queryByDisplayValue("second-alias")).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("third-alias")).not.toBeInTheDocument();
    } finally {
      success.mockRestore();
      warning.mockRestore();
      testQueryClient.removeQueries({ queryKey: modelsKey });
    }
  });

  it("clears an incompatible credential and model when changing providers", async () => {
    credentialFixtures.mockReturnValue([
      {
        credential_name: "saved-openai",
        credential_info: { custom_llm_provider: "openai" },
        credential_values: {},
      },
    ]);
    const { user } = await setup();

    const credential = screen.getByRole("combobox", { name: "Existing Credentials" });
    await user.click(credential);
    await user.click(await screen.findByRole("option", { name: "saved-openai" }));
    fireEvent.change(await screen.findByPlaceholderText("gpt-3.5-turbo"), { target: { value: "fixture-openai" } });
    const provider = screen.getByRole("combobox", { name: /^Provider/ });
    await user.click(provider);
    await user.clear(provider);
    await user.type(provider, "Anthropic");
    await user.click(await screen.findByRole("option", { name: /Anthropic/ }));

    expect(credential).toHaveValue("");
    expect(provider).toHaveValue("Anthropic");
    expect(screen.queryByDisplayValue("fixture-openai")).not.toBeInTheDocument();
    expect(screen.getByLabelText("API Key")).toBeVisible();
  });

  it("lists catalog models in the model picker, not entries registered at runtime for deployments", async () => {
    mockUseModelCostMap.mockImplementation((_enabled: boolean, catalogOnly: boolean) => ({
      data: catalogOnly
        ? { "gpt-4o-2024-08-06": { litellm_provider: "openai" } }
        : {
            "gpt-4o-2024-08-06": { litellm_provider: "openai" },
            "openai-gpt-4o-deployment-id": { litellm_provider: "openai" },
          },
    }));
    const { user } = await setup();
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByText("OpenAI"));
    await user.click(await screen.findByPlaceholderText("Select models"));

    expect(await screen.findByText("gpt-4o-2024-08-06")).toBeInTheDocument();
    expect(screen.queryByText("openai-gpt-4o-deployment-id")).not.toBeInTheDocument();
  });

  it("offers the catalog models once the catalog arrives after the provider was picked", async () => {
    const catalog = createCatalogFeed();
    mockUseModelCostMap.mockImplementation(() => catalog.useData());
    const { user } = await setup();
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByText("OpenAI"));
    expect(await screen.findByPlaceholderText("gpt-3.5-turbo")).toBeInTheDocument();

    act(() => catalog.publish({ "gpt-4o-2024-08-06": { litellm_provider: "openai" } }));
    await user.click(await screen.findByPlaceholderText("Select models"));

    expect(await screen.findByText("gpt-4o-2024-08-06")).toBeInTheDocument();
  });

  it("keeps a model name typed before the catalog arrives instead of swapping the field under the user", async () => {
    const catalog = createCatalogFeed();
    mockUseModelCostMap.mockImplementation(() => catalog.useData());
    const { user } = await setup();
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByText("OpenAI"));
    await user.type(await screen.findByPlaceholderText("gpt-3.5-turbo"), "my-fine-tune");

    act(() => catalog.publish({ "gpt-4o-2024-08-06": { litellm_provider: "openai" } }));

    await waitFor(() => expect(screen.getByPlaceholderText("gpt-3.5-turbo")).toHaveValue("my-fine-tune"));
    expect(screen.queryByPlaceholderText("Select models")).not.toBeInTheDocument();
  });

  it("offers the catalog models when a name typed before the catalog arrived was cleared again", async () => {
    const catalog = createCatalogFeed();
    mockUseModelCostMap.mockImplementation(() => catalog.useData());
    const { user } = await setup();
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByText("OpenAI"));
    const typed = await screen.findByPlaceholderText("gpt-3.5-turbo");
    await user.type(typed, "my-fine-tune");
    await user.clear(typed);

    act(() => catalog.publish({ "gpt-4o-2024-08-06": { litellm_provider: "openai" } }));
    await user.click(await screen.findByPlaceholderText("Select models"));

    expect(await screen.findByText("gpt-4o-2024-08-06")).toBeInTheDocument();
  });

  it("swaps the offered models when the provider changes while the catalog stays the same", async () => {
    const catalog = createCatalogFeed();
    catalog.publish({
      "gpt-4o-2024-08-06": { litellm_provider: "openai" },
      "claude-sonnet-4-5": { litellm_provider: "anthropic" },
    });
    mockUseModelCostMap.mockImplementation(() => catalog.useData());
    const { user } = await setup();
    const provider = screen.getByRole("combobox", { name: /provider/i });
    await user.click(provider);
    await user.click(await screen.findByText("OpenAI"));
    await user.clear(provider);
    await user.type(provider, "Anthropic");
    await user.click(await screen.findByText("Anthropic"));
    await user.click(await screen.findByPlaceholderText("Select models"));

    expect(await screen.findByText("claude-sonnet-4-5")).toBeInTheDocument();
    expect(screen.queryByText("gpt-4o-2024-08-06")).not.toBeInTheDocument();
  });

  it("sends only the always-mounted fields while Advanced Settings stays closed", async () => {
    const { fillRequired, submit } = await setup();
    await fillRequired();
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted },
      model_info: { ...baseModelInfo },
    });
  });

  it("registers four more keys as undefined once Advanced Settings opens", async () => {
    const { openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted, ...advancedOpenExtras },
      model_info: { ...baseModelInfo },
    });
  });

  it("merges typed LiteLLM Params into litellm_params", async () => {
    const { user, openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.type(screen.getByLabelText("LiteLLM Params"), '{{"rpm": 7}');
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted, ...advancedOpenExtras, rpm: 7 },
      model_info: { ...baseModelInfo },
    });
  });

  it("submits configured advanced settings after the section is collapsed", async () => {
    const { user, openAdvanced, closeAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.type(screen.getByLabelText("LiteLLM Params"), '{{"rpm": 7}');
    await closeAdvanced();
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted, ...advancedOpenExtras, rpm: 7 },
      model_info: { ...baseModelInfo },
    });
  });

  it("restores the typed value when the section is expanded again", async () => {
    const { user, openAdvanced, closeAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.type(screen.getByLabelText("LiteLLM Params"), '{{"rpm": 7}');
    await closeAdvanced();
    await openAdvanced();
    expect(screen.getByLabelText("LiteLLM Params")).toHaveValue('{"rpm": 7}');

    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted, ...advancedOpenExtras, rpm: 7 },
      model_info: { ...baseModelInfo },
    });
  });

  it("converts per-million pricing to per-token and falls back to input cost for cache reads", async () => {
    const { user, openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.click(screen.getByRole("switch", { name: "Custom Pricing" }));
    await user.type(await screen.findByLabelText("Input Cost (per 1M tokens)"), "3");
    await user.type(screen.getByLabelText("Output Cost (per 1M tokens)"), "9");
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: {
        ...alwaysMounted,
        ...advancedOpenExtras,
        input_cost_per_token: 0.000003,
        output_cost_per_token: 0.000009,
        cache_read_input_token_cost: 0.000003,
      },
      model_info: { ...baseModelInfo },
    });
  });

  it("sends the seeded injection point when cache control is switched on", async () => {
    const { user, openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.click(screen.getByRole("switch", { name: "Cache Control Injection Points" }));
    await screen.findByText("Add Injection Point");
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: {
        ...alwaysMounted,
        ...advancedOpenExtras,
        cache_control_injection_points: [{ location: "message" }],
      },
      model_info: { ...baseModelInfo },
    });
  });

  it("carries a role picked inside the injection point editor, with the index kept a string", async () => {
    const { user, openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.click(screen.getByRole("switch", { name: "Cache Control Injection Points" }));
    await screen.findByText("Add Injection Point");
    await user.click(screen.getByText("Select a role"));
    await user.click(await screen.findByText("System"));
    await user.type(screen.getByPlaceholderText("Optional"), "3");
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: {
        ...alwaysMounted,
        ...advancedOpenExtras,
        cache_control_injection_points: [{ location: "message", role: "system", index: "3" }],
      },
      model_info: { ...baseModelInfo },
    });
  });

  it("mounts team_id only once the Team-BYOK switch is on", async () => {
    const { user, fillRequired, submit } = await setup();
    await fillRequired();
    await user.click(screen.getByRole("switch", { name: "Team-BYOK Model" }));
    await screen.findByText("Select Team");
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted },
      model_info: { ...baseModelInfo, team_id: undefined },
    });
  });
});

describe("AddModelPanel empty-string skip", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseModelCostMap.mockReturnValue({ data: {} });
    mockPtuEnabled.mockReturnValue(false);
    mockAuthorized.mockReturnValue(PROXY_ADMIN);
  });

  it("sends a typed api_base, so the binding behind the next case is known to be live", async () => {
    const { user, fillRequired, submit } = await setup();
    await fillRequired();
    await user.type(screen.getByLabelText("API Base"), "https://example.test");
    await submit();

    expect(lastCreatedModel().litellm_params).toStrictEqual({
      ...alwaysMounted,
      api_base: "https://example.test",
    });
  });

  it("omits api_base entirely once it is cleared, rather than sending an empty string", async () => {
    const { user, fillRequired, submit } = await setup();
    await fillRequired();
    const apiBase = screen.getByLabelText("API Base");
    await user.type(apiBase, "https://example.test");
    await user.clear(apiBase);
    await submit();

    const params = lastCreatedModel().litellm_params;
    expect(params).not.toHaveProperty("api_base");
    expect(params).toStrictEqual(ALWAYS_MOUNTED_WITHOUT_API_BASE);
  });
});

describe("AddModelPanel validation gates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPtuEnabled.mockReturnValue(true);
    mockAuthorized.mockReturnValue(PROXY_ADMIN);
  });

  it("blocks the submit when a PTU count carries no effective-from date", async () => {
    const { user, openAdvanced, fillRequired, submitExpectingRejection } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.type(screen.getByLabelText("PTU Count"), "15");
    await user.type(screen.getByLabelText("Calculated Cost per PTU / Hour (USD)"), "2");
    await submitExpectingRejection("PTU Effective From is required when PTU Count is set");

    expect(modelCreateCall).not.toHaveBeenCalled();
  });

  it("hides the PTU fields entirely when the capability is off", async () => {
    mockPtuEnabled.mockReturnValue(false);
    const { openAdvanced, fillRequired } = await setup();
    await fillRequired();
    await openAdvanced();

    expect(screen.queryByLabelText("PTU Count")).not.toBeInTheDocument();
  });

  it("requires a model before anything is sent", async () => {
    const { user, submitExpectingRejection } = await setup();
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByText("OpenAI"));
    await submitExpectingRejection("Please enter at least one model.");

    expect(modelCreateCall).not.toHaveBeenCalled();
  });

  it("blocks the submit when LiteLLM Params is not valid JSON", async () => {
    mockPtuEnabled.mockReturnValue(false);
    const { user, openAdvanced, fillRequired, submitExpectingRejection } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.type(screen.getByLabelText("LiteLLM Params"), "rpm: 7");
    await submitExpectingRejection("Please enter valid JSON");

    expect(modelCreateCall).not.toHaveBeenCalled();
  });
});

describe("AddModelPanel behaviours the removed Advanced Settings form instance never drove", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseModelCostMap.mockReturnValue({ data: {} });
    mockPtuEnabled.mockReturnValue(false);
    mockAuthorized.mockReturnValue(PROXY_ADMIN);
  });

  it("leaves LiteLLM Params untouched when pass through routes is switched on", async () => {
    const { user, openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.click(screen.getByRole("switch", { name: "Use in pass through routes" }));
    expect(screen.getByLabelText("LiteLLM Params")).toHaveValue("");

    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: { ...alwaysMounted, ...advancedOpenExtras, use_in_pass_through: true },
      model_info: { ...baseModelInfo },
    });
  });

  it("keeps a typed cost when custom pricing is switched off and back on", async () => {
    const { user, openAdvanced, fillRequired, submit } = await setup();
    await fillRequired();
    await openAdvanced();
    await user.click(screen.getByRole("switch", { name: "Custom Pricing" }));
    await user.type(await screen.findByLabelText("Input Cost (per 1M tokens)"), "3");
    await user.click(screen.getByRole("switch", { name: "Custom Pricing" }));
    await waitFor(() => expect(screen.queryByLabelText("Input Cost (per 1M tokens)")).not.toBeInTheDocument());
    await user.click(screen.getByRole("switch", { name: "Custom Pricing" }));
    expect(await screen.findByLabelText("Input Cost (per 1M tokens)")).toHaveValue("3");

    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o",
      litellm_params: {
        ...alwaysMounted,
        ...advancedOpenExtras,
        input_cost_per_token: 0.000003,
        cache_read_input_token_cost: 0.000003,
      },
      model_info: { ...baseModelInfo },
    });
  });
});

describe("AddModelPanel decision models", () => {
  const DECISION_COST_MAP = {
    "typesafe/jev-latest": { litellm_provider: "typesafe", mode: "evaluation" },
    "gpt-4o-2024-08-06": { litellm_provider: "openai", mode: "chat" },
    "gpt-6-luna": { litellm_provider: "openai", mode: "chat", supported_endpoints: ["/v1/decisions"] },
    "claude-sonnet-4-5": { litellm_provider: "anthropic", mode: "chat" },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseModelCostMap.mockReturnValue({ data: DECISION_COST_MAP });
    mockPtuEnabled.mockReturnValue(false);
    mockAuthorized.mockReturnValue(PROXY_ADMIN);
  });

  const decisionNotice = () => screen.queryByRole("note", { name: "Decision model notice" });

  it("points a decision-only provider at the decision routes, the docs, and the playground", async () => {
    const { user } = await setup();
    await user.type(screen.getByRole("combobox", { name: /provider/i }), "TypeSafe");
    await user.click(await screen.findByRole("option", { name: /TypeSafe/ }));

    const note = await screen.findByRole("note", { name: "Decision model notice" });
    expect(note).toHaveTextContent("/v1/decisions");
    expect(within(note).getByRole("link", { name: "How to call decision models" })).toHaveAttribute(
      "href",
      "https://docs.litellm.ai/docs/decisions",
    );
    expect(within(note).getByRole("link", { name: "test it in the Decisions playground" })).toHaveAttribute(
      "href",
      "/ui/playground?tab=system-one",
    );
  });

  it("shows the notice on a chat provider only once one of its decision models is picked", async () => {
    const { user } = await setup();
    await user.click(screen.getByRole("combobox", { name: /provider/i }));
    await user.click(await screen.findByRole("option", { name: /OpenAI/ }));
    await user.click(await screen.findByPlaceholderText("Select models"));
    await user.click(await screen.findByText("gpt-4o-2024-08-06"));
    expect(decisionNotice()).not.toBeInTheDocument();

    await user.click(await screen.findByText("gpt-6-luna"));

    const note = await screen.findByRole("note", { name: "Decision model notice" });
    expect(note).toHaveTextContent("/v1/decisions");
    expect(note).not.toHaveTextContent("/chat/completions");
  });
});

describe("AddModelPanel prefill from the URL", () => {
  const COST_MAP = {
    "typesafe/jev-latest": { litellm_provider: "typesafe", mode: "evaluation" },
    "gpt-4o-2024-08-06": { litellm_provider: "openai", mode: "chat" },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseModelCostMap.mockReturnValue({ data: COST_MAP });
    mockPtuEnabled.mockReturnValue(false);
    mockAuthorized.mockReturnValue(PROXY_ADMIN);
  });

  it("preselects the provider and model named in the URL and submits that model", async () => {
    const { submit } = await setup("?provider=typesafe&litellm_model=typesafe%2Fjev-latest");

    await waitFor(() => expect(screen.getByRole("combobox", { name: /provider/i })).toHaveValue("TypeSafe"));
    expect(screen.getByRole("combobox", { name: "Select models" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("typesafe/jev-latest")).toBeInTheDocument();
    expect(await screen.findByRole("note", { name: "Decision model notice" })).toBeInTheDocument();

    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "typesafe/jev-latest",
      litellm_params: { api_key: undefined, custom_llm_provider: "typesafe", model: "typesafe/jev-latest" },
      model_info: { ...baseModelInfo },
    });
  });

  it("drops the prefill params from the URL once the prefilled model is added", async () => {
    const onUrlUpdate = vi.fn<OnUrlUpdateFunction>();
    const { submit } = await setup("?provider=typesafe&litellm_model=typesafe%2Fjev-latest", onUrlUpdate);
    await waitFor(() => expect(screen.getByRole("combobox", { name: /provider/i })).toHaveValue("TypeSafe"));

    await submit();

    await waitFor(() => {
      const params = onUrlUpdate.mock.calls.at(-1)?.[0].searchParams;
      expect(params?.has("provider")).toBe(false);
      expect(params?.has("litellm_model")).toBe(false);
    });
  });

  it("keeps a new explicit prefill when a previous submission finishes", async () => {
    const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
    const pending = Promise.withResolvers<unknown>();
    const onUrlUpdate = vi.fn<OnUrlUpdateFunction>();
    credentialFixtures.mockReturnValue([
      {
        credential_name: "saved-typesafe",
        credential_info: { custom_llm_provider: "typesafe" },
        credential_values: {},
      },
    ]);
    modelCreateCall.mockReturnValueOnce(pending.promise);

    renderWithProviders(
      <>
        <ModelPrefillForTest />
        <AddModelPanel />
      </>,
      { searchParams: "?provider=typesafe&litellm_model=typesafe%2Fjev-latest", onUrlUpdate },
    );
    expect(await screen.findByDisplayValue("typesafe/jev-latest")).toBeInTheDocument();
    const credential = screen.getByRole("combobox", { name: "Existing Credentials" });
    await user.click(credential);
    await user.click(await screen.findByRole("option", { name: "saved-typesafe" }));
    expect(credential).toHaveValue("saved-typesafe");

    const submit = screen.getByTestId("add-model-btn");
    await user.click(submit);
    await waitFor(() => expect(modelCreateCall).toHaveBeenCalledOnce());
    await user.click(screen.getByRole("button", { name: "Open another model" }));
    expect(await screen.findByDisplayValue("gpt-4o-2024-08-06")).toBeInTheDocument();
    expect(credential).toHaveValue("");

    await act(async () => pending.resolve({}));
    await waitFor(() => expect(submit).toHaveAttribute("aria-busy", "false"));
    expect(screen.getByDisplayValue("gpt-4o-2024-08-06")).toBeInTheDocument();
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("provider")).toBe("openai");
  });

  it("leaves the form on its defaults when the provider slug matches no provider, model included", async () => {
    const { submitExpectingRejection } = await setup("?provider=unknownslug&litellm_model=typesafe%2Fjev-latest");

    expect(screen.getByRole("combobox", { name: /provider/i })).toHaveValue("");
    expect(screen.queryByDisplayValue("typesafe/jev-latest")).not.toBeInTheDocument();

    await submitExpectingRejection("Required");

    expect(modelCreateCall).not.toHaveBeenCalled();
  });

  it("keeps a provider the user picks after the prefill instead of re-applying the URL", async () => {
    const { user, submit } = await setup("?provider=typesafe&litellm_model=typesafe%2Fjev-latest");
    await waitFor(() => expect(screen.getByRole("combobox", { name: /provider/i })).toHaveValue("TypeSafe"));

    const provider = screen.getByRole("combobox", { name: /provider/i });
    await user.clear(provider);
    await user.type(provider, "OpenAI");
    await user.click(await screen.findByRole("option", { name: /OpenAI/ }));
    await user.click(await screen.findByPlaceholderText("Select models"));
    await user.click(await screen.findByText("gpt-4o-2024-08-06"));
    await submit();

    expect(lastCreatedModel()).toStrictEqual({
      model_name: "gpt-4o-2024-08-06",
      litellm_params: { ...alwaysMounted, model: "gpt-4o-2024-08-06" },
      model_info: { ...baseModelInfo },
    });
  });
});
