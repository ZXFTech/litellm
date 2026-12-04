import { describe, expect, it } from "vitest";
import { buildProviderCatalog, parameterNames } from "./catalog";

describe("provider configuration catalog", () => {
  it("lists the full catalog for configured providers and keeps custom deployments", () => {
    const providers = buildProviderCatalog(
      {
        "chat-a": { litellm_provider: "vendor" },
        "vendor/chat-a": { litellm_provider: "vendor" },
        "vendor/chat-b": { litellm_provider: "vendor" },
        "vendor/*": { litellm_provider: "vendor" },
        "unconfigured/chat": { litellm_provider: "unconfigured" },
      },
      {
        data: [
          { litellm_params: { model: "vendor/chat-a" } },
          { litellm_params: { model: "minimax_image/image-01" }, model_info: { mode: "image_generation" } },
        ],
      },
    );

    expect([...providers.keys()]).toEqual(["vendor", "minimax_image"]);
    expect(providers.get("vendor")?.map(({ id }) => id)).toEqual(["vendor/chat-a", "vendor/chat-b"]);
    expect(providers.get("minimax_image")?.map(({ id }) => id)).toEqual(["minimax_image/image-01"]);
  });

  it("uses the explicit provider for a standalone deployment with a private model name", () => {
    const providers = buildProviderCatalog(
      { "private-model": { litellm_provider: "other" } },
      { data: { litellm_params: { model: "private-model", custom_llm_provider: "vendor" } } },
    );

    expect([...providers.keys()]).toEqual(["vendor"]);
    expect(providers.get("vendor")?.map(({ id }) => id)).toEqual(["private-model"]);
  });

  it("shows local image inputs without displaying chat fields or fixed upstream values", () => {
    const metadata = { mode: "image_generation", supported_openai_params: ["temperature", "tools", "response_format"] };
    expect(
      parameterNames({ id: "minimax_image/image-01", provider: "minimax_image", metadata, inCatalog: false }, metadata),
    ).toEqual(["prompt", "n", "size"]);
  });

  it("uses the speech adapter parameters for a speech model", () => {
    const metadata = { mode: "audio_speech", supported_openai_params: ["temperature", "tools"] };
    expect(
      parameterNames({ id: "minimax/speech-example", provider: "minimax", metadata, inCatalog: true }, metadata),
    ).toEqual(["input", "voice", "response_format", "speed"]);
  });
});
