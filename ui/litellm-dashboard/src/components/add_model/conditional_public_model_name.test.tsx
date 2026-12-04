import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React, { useEffect, useRef } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { MountedFormHost } from "../../../tests/mounted-form-host";
import type { MountedFormValues } from "../common_components/MountedFormField";
import { Providers } from "../provider_info_helpers";
import type { AvailableProviderModel } from "./availableModels";
import ConditionalPublicModelName from "./conditional_public_model_name";

const WRITE_BUDGET = 20;

const LoopGuard: React.FC = () => {
  const form = useFormContext<MountedFormValues>();
  const mappings = useWatch({ control: form.control, name: "model_mappings" });
  const writes = useRef(0);

  useEffect(() => {
    writes.current += 1;
    if (writes.current > WRITE_BUDGET) {
      throw new Error(`model_mappings changed ${WRITE_BUDGET}+ times: the mapping effects are looping`);
    }
  }, [mappings]);

  return null;
};

describe("ConditionalPublicModelName", () => {
  it("should render", () => {
    render(
      <MountedFormHost
        defaultValues={{
          model: ["gpt-4"],
          model_mappings: [
            {
              public_name: "gpt-4",
              litellm_model: "gpt-4",
            },
          ],
        }}
      >
        <ConditionalPublicModelName />
      </MountedFormHost>,
    );

    expect(screen.getByText("Model Mappings")).toBeInTheDocument();
    expect(screen.getByText("Public Model Name")).toBeInTheDocument();
    expect(screen.getByText("LiteLLM Model Name")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Input Modalities" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Output Modalities" })).not.toBeInTheDocument();
  });

  it("shows discovered input and output modalities for each selected model", () => {
    const view = (discoveredModels: readonly AvailableProviderModel[]) => (
      <MountedFormHost
        defaultValues={{
          custom_llm_provider: Providers.MiniMax,
          model: ["minimax/image-reader", "org/image-generator", "other/audio-model"],
        }}
      >
        <ConditionalPublicModelName discoveredModels={discoveredModels} />
      </MountedFormHost>
    );
    const { rerender } = render(
      view([
        { id: "image-reader", name: "Image reader", input_modalities: ["text", "image"], output_modalities: ["text"] },
        { id: "org/image-generator", name: "Image generator", input_modalities: null, output_modalities: ["image"] },
        { id: "audio-model", name: "Audio model", input_modalities: ["audio"], output_modalities: ["audio"] },
      ]),
    );

    expect(screen.getByRole("columnheader", { name: "Input Modalities" })).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Output Modalities" })).toBeVisible();
    const reader = within(screen.getByRole("row", { name: /minimax\/image-reader/ }));
    expect(reader.getAllByRole("cell").at(-2)).toHaveTextContent(/^text, image$/);
    expect(reader.getAllByRole("cell").at(-1)).toHaveTextContent(/^text$/);
    const generator = within(screen.getByRole("row", { name: /org\/image-generator/ }));
    expect(generator.getByRole("cell", { name: "Unknown" })).toBeVisible();
    expect(generator.getByRole("cell", { name: "image" })).toBeVisible();
    const unmatched = within(screen.getByRole("row", { name: /other\/audio-model/ }));
    expect(unmatched.getAllByRole("cell", { name: "Unknown" })).toHaveLength(2);

    rerender(view([]));
    expect(reader.getAllByRole("cell", { name: "Unknown" })).toHaveLength(2);
  });

  it("settles after rewriting the custom placeholder mapping to the entered model name", () => {
    render(
      <MountedFormHost
        defaultValues={{
          model: ["custom"],
          custom_model_name: "my-custom-model",
          model_mappings: [
            {
              public_name: "custom",
              litellm_model: "custom",
            },
          ],
        }}
      >
        <ConditionalPublicModelName />
        <LoopGuard />
      </MountedFormHost>,
    );

    expect(screen.getByDisplayValue("my-custom-model")).toBeInTheDocument();
    expect(screen.getByText("my-custom-model")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("custom")).not.toBeInTheDocument();
  });

  it("keeps the public name input focused across keystrokes", async () => {
    const user = userEvent.setup();
    render(
      <MountedFormHost
        defaultValues={{
          model: ["gpt-4"],
          model_mappings: [{ public_name: "gpt-4", litellm_model: "gpt-4" }],
        }}
      >
        <ConditionalPublicModelName />
      </MountedFormHost>,
    );

    const input = screen.getByDisplayValue("gpt-4");
    await user.type(input, "-prod");

    expect(input).toHaveValue("gpt-4-prod");
    expect(input).toHaveFocus();
  });
});
