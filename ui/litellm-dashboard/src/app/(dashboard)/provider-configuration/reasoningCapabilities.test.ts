import { describe, expect, it } from "vitest";
import { getReasoningCapabilities } from "./reasoningCapabilities";

describe("provider reasoning capabilities", () => {
  it("keeps reasoning, output fields and effort independent when metadata is incomplete", () => {
    const metadata = { mode: "chat", supported_openai_params: ["reasoning_effort", "thinking"] };
    const missing = getReasoningCapabilities("custom", metadata);
    expect(missing.reasoning).toBe("unknown");
    const positive = getReasoningCapabilities("custom", { ...metadata, supports_reasoning: true });
    expect(positive.reasoning).toBe("supported");
    expect(positive.output).toEqual({ status: "unknown", fields: [] });
    expect(positive.effort.kind).toBe("unknown");
  });

  it("respects an explicit negative even when the adapter or other flags suggest reasoning", () => {
    const result = getReasoningCapabilities("anthropic", {
      mode: "chat",
      supports_reasoning: false,
      supports_low_reasoning_effort: true,
    });
    expect(result.reasoning).toBe("unsupported");
    expect(result.output.status).toBe("unsupported");
    expect(result.effort.kind).toBe("unsupported");
  });

  it("distinguishes a complete list, an empty list, partial flags and unknown levels", () => {
    const flags = { supports_xhigh_reasoning_effort: true, supports_none_reasoning_effort: false };
    expect(getReasoningCapabilities("custom", flags).effort).toEqual({
      kind: "partial",
      levels: ["xhigh"],
      allowedValues: ["xhigh"],
      excluded: ["none"],
    });
    expect(getReasoningCapabilities("custom", { ...flags, reasoning_effort_levels: ["low", "high"] }).effort).toEqual({
      kind: "levels",
      levels: ["low", "high"],
      allowedValues: ["low", "high"],
      excluded: [],
    });
    expect(getReasoningCapabilities("custom", { ...flags, supported_reasoning_efforts: [] }).effort.kind).toBe(
      "unsupported",
    );
    expect(getReasoningCapabilities("custom", { supported_reasoning_efforts: null }).effort.kind).toBe("unknown");
  });

  it("uses explicit output field declarations for unrecognized models and overrides the adapter per field", () => {
    expect(getReasoningCapabilities("custom", { supports_reasoning_content: true }).output).toEqual({
      status: "supported",
      fields: ["reasoning_content"],
    });
    expect(getReasoningCapabilities("custom", { supports_reasoning_content: false }).output.status).toBe("unknown");
    const partial = { mode: "chat", supports_reasoning: true, supports_reasoning_content: false };
    expect(getReasoningCapabilities("anthropic", partial).output).toEqual({
      status: "supported",
      fields: ["thinking_blocks"],
    });
    expect(getReasoningCapabilities("anthropic", { ...partial, supports_thinking_blocks: false }).output.status).toBe(
      "unsupported",
    );
  });

  it("keeps the reasoning off setting available to callers without displaying it as a strength", () => {
    const declared = getReasoningCapabilities("custom", { reasoning_effort_levels: ["none", "low", "high"] }).effort;
    expect(declared.levels).toEqual(["low", "high"]);
    expect(declared.allowedValues).toEqual(["none", "low", "high"]);
    const partial = getReasoningCapabilities("custom", { supports_none_reasoning_effort: true }).effort;
    expect(partial.levels).toEqual([]);
    expect(partial.allowedValues).toEqual(["none"]);
  });

  it("shows the DeepSeek chat adapter's effective toggle instead of advertising native depth levels", () => {
    const metadata = { mode: "chat", supports_reasoning: true, reasoning_effort_levels: ["low", "high"] };
    const result = getReasoningCapabilities("deepseek", metadata);
    expect(result.output.fields).toEqual(["reasoning_content"]);
    expect(result.effort.kind).toBe("toggle");
    const otherProvider = getReasoningCapabilities("another-provider", metadata, "deepseek/private-model");
    expect(otherProvider.effort.kind).toBe("levels");
    expect(otherProvider.output.status).toBe("unknown");
  });

  it("identifies the separate MiniMax chat output without inventing tunable effort", () => {
    const metadata = {
      mode: "chat",
      supports_reasoning: true,
      supported_openai_params: ["thinking", "reasoning_split"],
    };
    const m3 = getReasoningCapabilities("minimax", metadata, "minimax/MiniMax-M3");
    expect(m3.output.fields).toEqual(["reasoning_content"]);
    expect(m3.effort.kind).toBe("toggle");
    const nativeLevels = { ...metadata, reasoning_effort_levels: ["low", "high"] };
    expect(getReasoningCapabilities("minimax", nativeLevels, "MiniMax-M4").effort.kind).toBe("unsupported");
    const forwarded = { ...nativeLevels, supported_openai_params: ["reasoning_effort"] };
    expect(getReasoningCapabilities("minimax", forwarded, "MiniMax-M4").effort.levels).toEqual(["low", "high"]);
    expect(getReasoningCapabilities("minimax", metadata, "custom-model").output.status).toBe("unknown");
  });

  it("advertises Anthropic thinking blocks for reasoning chat models and keeps other API modes separate", () => {
    const metadata = { mode: "chat", supports_reasoning: true };
    expect(getReasoningCapabilities("anthropic", metadata).output.fields).toEqual([
      "reasoning_content",
      "thinking_blocks",
    ]);
    const media = getReasoningCapabilities("another-provider", { ...metadata, mode: "image_generation" });
    expect(media.reasoning).toBe("supported");
    expect(media.output.status).toBe("unknown");
  });

  it("represents the image-only local adapter independently of its generic chat parameter metadata", () => {
    const image = getReasoningCapabilities("minimax_image", { supported_openai_params: ["thinking"] }, "image-01");
    expect(image.reasoning).toBe("unsupported");
    expect(image.output.status).toBe("unsupported");
    expect(image.effort.kind).toBe("unsupported");
  });
});
