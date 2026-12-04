import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import ProviderConfigurationPage from "./page";

vi.mock("@/app/(dashboard)/hooks/useAuthorized", () => ({
  default: () => ({ accessToken: "test-token", userId: "operator" }),
}));

afterEach(() => vi.unstubAllGlobals());

it("translates the selected model in place and keeps its known and unknown values in JSON", async () => {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    switch (url.pathname) {
      case "/public/providers/fields":
        return Response.json([]);
      case "/public/litellm_model_cost_map":
        return Response.json({});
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

  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProviderConfigurationPage />
    </QueryClientProvider>,
  );

  const provider = await screen.findByRole("option", { name: "MiniMax Image" });
  await user.selectOptions(screen.getByRole("combobox", { name: "Provider" }), provider);
  await user.click(await screen.findByRole("button", { name: "minimax_image/image-01" }));
  expect(await screen.findByRole("heading", { name: "Capabilities" })).toBeVisible();

  await user.click(screen.getByRole("radio", { name: "中文" }));
  expect(screen.getByRole("heading", { name: "供应商配置" })).toBeVisible();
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
