import { describe, expect, it } from "vitest";
import { getProviderParameterInfo } from "./parameterInfo";

describe("getProviderParameterInfo", () => {
  it("describes the form of the parameter used by the model's API", () => {
    expect(getProviderParameterInfo("background", "responses")).toMatchObject({ type: "boolean" });
    expect(getProviderParameterInfo("background", "image_generation")).toMatchObject({ type: "string" });
    expect(getProviderParameterInfo("background")).toMatchObject({ type: "boolean or string" });
  });

  it("keeps shared parameters available when a mode also has specific parameters", () => {
    const shared = getProviderParameterInfo("temperature");
    expect(shared?.description).toBeTruthy();
    expect(getProviderParameterInfo("temperature", "chat")).toEqual(shared);
  });

  it("describes media inputs in the context of their API", () => {
    expect(getProviderParameterInfo("input", "audio_speech")).toMatchObject({ type: "string" });
    expect(getProviderParameterInfo("input_reference", "video_generation")).toMatchObject({ type: "file or string" });
    expect(getProviderParameterInfo("prompt", "video_generation")?.description).toContain("video");
  });

  it("leaves provider fields without documentation unclassified", () => {
    expect(getProviderParameterInfo("custom_option", "chat")).toBeUndefined();
    expect(getProviderParameterInfo("constructor", "chat")).toBeUndefined();
  });

  it("localizes request metadata without translating or stringifying API values", () => {
    const english = getProviderParameterInfo("reasoning_split", "chat", { provider: "minimax", model: "MiniMax-M3" });
    const chinese = getProviderParameterInfo("reasoning_split", "chat", {
      provider: "minimax",
      model: "MiniMax-M3",
      language: "zh-CN",
    });
    expect(chinese?.type).toBe("布尔值");
    expect(chinese?.description).toMatch(/推理/);
    expect(chinese?.options).toEqual(english?.options);
    expect(chinese?.options).toContain(false);
  });

  it("looks up constraints for the selected provider and mode", () => {
    const image = { provider: "minimax_image", model: "minimax_image/image-01" };
    const size = getProviderParameterInfo("size", "image_generation", image);
    expect(size?.range).toContain("multiples of 8");
    expect(getProviderParameterInfo("n", "image_generation", image)).toMatchObject({ options: [1], defaultValue: 1 });
    expect(getProviderParameterInfo("n", "image_generation", { ...image, provider: "other" })?.options).toBeUndefined();
    expect(getProviderParameterInfo("speed", "audio_speech", { provider: "minimax" })?.defaultValue).toBe(1);
    expect(getProviderParameterInfo("speed", "chat", { provider: "minimax" })?.defaultValue).toBeUndefined();
  });

  it("uses the selected video's priced resolutions, including free tiers, and keeps missing tiers unknown", () => {
    const metadata = {
      output_cost_per_second_768p: 0,
      output_cost_per_second_2k: 1,
      output_cost_per_second_480p: null,
    };
    const context = { provider: "minimax", metadata };
    expect(getProviderParameterInfo("resolution", "video_generation", context)?.options).toEqual(["768P", "2K"]);
    expect(
      getProviderParameterInfo("resolution", "video_generation", { ...context, metadata: {} })?.options,
    ).toBeUndefined();
  });

  it("uses the selected model's declared token limit and effort choices without guessing missing levels", () => {
    const metadata = {
      mode: "chat",
      supports_reasoning: true,
      reasoning_effort_levels: ["none", "high"],
      max_output_tokens: 3072,
    };
    const context = { provider: "example", metadata };
    expect(getProviderParameterInfo("reasoning_effort", "chat", context)?.options).toEqual(
      metadata.reasoning_effort_levels,
    );
    expect(getProviderParameterInfo("max_tokens", "chat", context)?.range).toContain(
      String(metadata.max_output_tokens),
    );
    expect(
      getProviderParameterInfo("reasoning_effort", "chat", {
        provider: "example",
        metadata: { supports_reasoning: true },
      })?.options,
    ).toBeUndefined();
  });
});
