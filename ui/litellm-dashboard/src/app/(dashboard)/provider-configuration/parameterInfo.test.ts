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
});
