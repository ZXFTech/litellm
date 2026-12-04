type Support = "supported" | "unsupported" | "unknown";
type OutputField = "reasoning_content" | "thinking_blocks";
type Metadata = Readonly<Record<string, unknown>>;

export type ReasoningEffort = {
  kind: "levels" | "partial" | "toggle" | "unsupported" | "unknown";
  levels: string[];
  allowedValues: string[];
  excluded: string[];
};

export type ReasoningCapabilities = {
  reasoning: Support;
  output: { status: Support; fields: OutputField[] };
  effort: ReasoningEffort;
};

const EFFORT_FLAGS = ["none", "minimal", "low", "xhigh", "max"] as const;
const MINIMAX_REASONING_MODELS = new Set(["MiniMax-M3", "MiniMax-M3.1-Flash", "MiniMax-M4"]);
const MINIMAX_TUNABLE_EFFORTS = ["low", "medium", "high", "xhigh", "max"];

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every((entry): entry is string => typeof entry === "string")) return undefined;
  return [...new Set(value)];
}

function effort(kind: ReasoningEffort["kind"], allowedValues: string[] = [], excluded: string[] = []): ReasoningEffort {
  return { kind, levels: allowedValues.filter((value) => value !== "none"), allowedValues, excluded };
}

function reasoningOutput(
  metadata: Metadata,
  reasoning: Support,
  inferred: OutputField[],
): ReasoningCapabilities["output"] {
  const outputFields: OutputField[] = ["reasoning_content", "thinking_blocks"];
  const fields = outputFields.filter((field) => {
    const declared = metadata[`supports_${field}`];
    return typeof declared === "boolean" ? declared : inferred.includes(field);
  });
  if (fields.length) return { status: "supported", fields };
  const bothDisabled = outputFields.every((field) => metadata[`supports_${field}`] === false);
  return { status: bothDisabled || reasoning === "unsupported" ? "unsupported" : "unknown", fields };
}

export function getReasoningCapabilities(
  provider: string,
  metadata: Metadata,
  modelId?: string,
): ReasoningCapabilities {
  const model = modelId ?? (typeof metadata.key === "string" ? metadata.key : "");
  const miniMaxModel = provider === "minimax" && metadata.mode === "chat" ? model.replace(/^minimax\//, "") : "";
  const knownMiniMax = MINIMAX_REASONING_MODELS.has(miniMaxModel);
  const deepSeekChat = provider === "deepseek" && metadata.mode === "chat";
  const declared = stringList(metadata.supported_reasoning_efforts) ?? stringList(metadata.reasoning_effort_levels);
  const included = EFFORT_FLAGS.filter((level) => metadata[`supports_${level}_reasoning_effort`] === true);
  const excluded = EFFORT_FLAGS.filter((level) => metadata[`supports_${level}_reasoning_effort`] === false);

  if (
    metadata.supports_reasoning === false ||
    (provider === "minimax_image" && model.replace(/^minimax_image\//, "") === "image-01")
  ) {
    return {
      reasoning: "unsupported",
      output: reasoningOutput(metadata, "unsupported", []),
      effort: effort("unsupported"),
    };
  }

  const supportsReasoning =
    metadata.supports_reasoning === true ||
    metadata.thinking_always_on === true ||
    knownMiniMax ||
    (declared ?? included).some((level) => level !== "none");
  const fields: OutputField[] = [];
  if (supportsReasoning && (knownMiniMax || deepSeekChat)) fields.push("reasoning_content");
  if (supportsReasoning && provider === "anthropic" && metadata.mode === "chat") {
    fields.push("reasoning_content", "thinking_blocks");
  }

  function resolveEffort(): ReasoningEffort {
    if ((deepSeekChat && supportsReasoning) || miniMaxModel === "MiniMax-M3") return effort("toggle");
    const miniMaxParameters = knownMiniMax ? stringList(metadata.supported_openai_params) : undefined;
    if (miniMaxParameters && !miniMaxParameters.includes("reasoning_effort")) return effort("unsupported");
    if (declared) return declared.length ? effort("levels", declared) : effort("unsupported");
    if (included.length || excluded.length) return effort("partial", included, excluded);
    if (miniMaxParameters) return effort("levels", [...MINIMAX_TUNABLE_EFFORTS], ["none"]);
    return effort("unknown");
  }

  const reasoning = supportsReasoning ? "supported" : "unknown";
  return { reasoning, output: reasoningOutput(metadata, reasoning, fields), effort: resolveEffort() };
}
