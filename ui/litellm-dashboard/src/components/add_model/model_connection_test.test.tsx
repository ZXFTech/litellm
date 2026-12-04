import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/lib/toast";
import { testConnectionRequest } from "../networking";
import { prepareModelAddRequest } from "./handle_add_model_submit";
import ModelConnectionTest, { runModelConnectionTests } from "./model_connection_test";

vi.mock("../networking", () => ({ testConnectionRequest: vi.fn() }));
vi.mock("./handle_add_model_submit", () => ({ prepareModelAddRequest: vi.fn() }));

function deployment(modelName: string, model: string, mode: string) {
  return { modelName, litellmParamsObj: { model }, modelInfoObj: { mode } };
}

const chatDeployment = deployment("Support", "provider/support", "chat");

describe("ModelConnectionTest", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prepareModelAddRequest).mockResolvedValue([chatDeployment]);
  });

  it("tests the prepared model and announces a successful result", async () => {
    vi.mocked(testConnectionRequest).mockResolvedValue({ status: "success" });

    const results = await runModelConnectionTests({ model: "support" }, "sk-test", "en");
    render(<ModelConnectionTest results={results} />);

    expect(prepareModelAddRequest).toHaveBeenCalledWith({ model: "support" }, "sk-test", null, "en");
    expect(testConnectionRequest).toHaveBeenCalledWith(
      "sk-test",
      chatDeployment.litellmParamsObj,
      chatDeployment.modelInfoObj,
      "chat",
    );
    expect(screen.getByTestId("connection-success-msg")).toHaveTextContent("Connection to Support successful!");
    expect(toast.success).toHaveBeenCalledExactlyOnceWith("Connection test successful!");
  });

  it("tests every selected model, preserving its own mode and reporting a partial result once", async () => {
    const embedding = deployment("Search", "provider/search", "embedding");
    const reasoning = deployment("Reasoning", "provider/reasoning", "chat");
    vi.mocked(prepareModelAddRequest).mockResolvedValue([chatDeployment, embedding, reasoning]);
    vi.mocked(testConnectionRequest)
      .mockResolvedValueOnce({ status: "success" })
      .mockRejectedValueOnce(new Error("Provider unavailable"))
      .mockResolvedValueOnce({ status: "success" });

    const results = await runModelConnectionTests({}, "sk-test", "en");
    render(<ModelConnectionTest results={results} />);

    expect(testConnectionRequest).toHaveBeenCalledTimes(3);
    expect(testConnectionRequest).toHaveBeenNthCalledWith(
      2,
      "sk-test",
      embedding.litellmParamsObj,
      embedding.modelInfoObj,
      "embedding",
    );
    expect(testConnectionRequest).toHaveBeenNthCalledWith(
      3,
      "sk-test",
      reasoning.litellmParamsObj,
      reasoning.modelInfoObj,
      "chat",
    );
    expect(screen.getByText("Connection to Support successful!")).toBeInTheDocument();
    expect(screen.getByText("Connection to Search failed")).toBeInTheDocument();
    expect(screen.getByText("Provider unavailable")).toBeInTheDocument();
    expect(screen.getByText("Connection to Reasoning successful!")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledExactlyOnceWith("Connection tests completed. 2 succeeded, 1 failed.");
  });

  it("shows a cleaned provider error, request details, and copies the curl command", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    vi.mocked(testConnectionRequest).mockResolvedValue({
      status: "error",
      result: {
        error: "litellm.AuthenticationError: invalid api key stack trace: hidden",
        raw_request_typed_dict: {
          raw_request_api_base: "https://api.example.test/v1/chat/completions",
          raw_request_body: { model: "support" },
          raw_request_headers: { Authorization: "Bearer ********" },
        },
      },
    });

    const results = await runModelConnectionTests({}, "sk-test", "en");
    render(<ModelConnectionTest results={results} />);

    expect(screen.getByTestId("connection-failure-msg")).toHaveTextContent("Connection to Support failed");
    expect(screen.getByText("invalid api key")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show Details" }));
    expect(screen.getByText("Troubleshooting Details")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Copy to Clipboard/ }));

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("https://api.example.test/v1/chat/completions"));
    expect(toast.success).toHaveBeenCalledWith("Copied to clipboard");
  });

  it("asks for the required fields when nothing could be prepared", async () => {
    vi.mocked(prepareModelAddRequest).mockResolvedValue([]);

    const results = await runModelConnectionTests({}, "sk-test", "en");
    render(<ModelConnectionTest results={results} />);

    expect(screen.getByTestId("connection-failure-msg")).toHaveTextContent("Connection to this model failed");
    expect(
      screen.getByText("Required fields are not filled in. Fill them in and test the connection again."),
    ).toBeInTheDocument();
    expect(testConnectionRequest).not.toHaveBeenCalled();
  });

  it("shows a preparation failure without sending a connection request", async () => {
    vi.mocked(prepareModelAddRequest).mockResolvedValue(null);

    const results = await runModelConnectionTests({}, "sk-test", "en");
    render(<ModelConnectionTest results={results} />);

    expect(screen.getByText("Failed to prepare model data. Please check your form inputs.")).toBeInTheDocument();
    expect(testConnectionRequest).not.toHaveBeenCalled();
  });

  it("asks for a concrete model before probing a wildcard deployment", async () => {
    vi.mocked(prepareModelAddRequest).mockResolvedValue([deployment("All models", "provider/*", "chat")]);

    const results = await runModelConnectionTests({}, "sk-test", "en");
    render(<ModelConnectionTest results={results} />);

    expect(screen.getByText("Select a specific model to test the connection.")).toBeInTheDocument();
    expect(testConnectionRequest).not.toHaveBeenCalled();
  });
});
