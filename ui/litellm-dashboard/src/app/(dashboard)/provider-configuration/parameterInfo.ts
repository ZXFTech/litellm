import { getReasoningCapabilities } from "./reasoningCapabilities";

type ParameterDefinition = readonly [type: string, english: string, chinese: string];
type ParameterDefinitions = Readonly<Record<string, ParameterDefinition>>;

const parameters: ParameterDefinitions = {
  aspect_ratio: ["string", "Set the ratio of image width to height", "设置图像的宽高比"],
  audio: ["object", "Choose the voice and format for audio output", "选择输出音频的声音和格式"],
  background: [
    "boolean or string",
    "Run a response in the background or choose an image background",
    "在后台生成响应，或选择生成图像的背景",
  ],
  cache_control: ["object", "Configure prompt caching for the request", "配置本次请求的提示缓存"],
  context_management: [
    "object or array",
    "Set how the provider manages a growing conversation",
    "指定供应商如何管理持续增长的对话上下文",
  ],
  conversation: ["string or object", "Associate the response with a conversation", "将响应关联到指定对话"],
  dimensions: ["integer", "Set the number of values in each embedding vector", "设置每个嵌入向量的维数"],
  encoding_format: ["string", "Choose how embedding vectors are encoded", "选择嵌入向量的编码格式"],
  extra_body: ["object", "Add provider-specific fields to the request body", "在请求正文中添加供应商专用字段"],
  extra_headers: ["object", "Add HTTP headers to the provider request", "为发往供应商的请求添加 HTTP 请求头"],
  extra_query: ["object", "Add query parameters to the provider request URL", "在供应商请求地址中添加查询参数"],
  frequency_penalty: [
    "number",
    "Adjust token probabilities based on how often each token has appeared",
    "根据词元已出现的次数调整其被选中的概率",
  ],
  function_call: [
    "string or object",
    "Control whether to call a function or select a specific function",
    "决定是否调用函数，也可以指定要调用的函数",
  ],
  functions: ["array", "Describe the functions available to the model", "列出可供模型调用的函数"],
  include: ["array", "Select additional data to return in the response", "选择响应中额外返回的数据"],
  include_server_side_tool_invocations: [
    "boolean",
    "Include details of tools executed by the provider",
    "返回供应商在服务端执行工具的详情",
  ],
  input: ["string or array", "Supply the content to process", "提供要处理的输入内容"],
  instructions: ["string", "Give the model instructions for this response", "提供本次响应应遵循的指令"],
  language: ["string", "Specify the language of the audio", "指定输入音频使用的语言"],
  logit_bias: ["object", "Adjust the likelihood of specific token IDs", "调整指定词元 ID 被选中的概率"],
  logprobs: ["boolean", "Return log probabilities for generated tokens", "返回生成词元的对数概率"],
  max_completion_tokens: [
    "integer",
    "Limit completion tokens, including reasoning tokens for models that use them",
    "限制生成的词元数。支持推理的模型可将推理词元计入限额",
  ],
  max_output_tokens: ["integer", "Limit the number of tokens the model can generate", "限制模型可生成的词元数"],
  max_retries: ["integer", "Limit the number of retries after a failed request", "限制请求失败后的重试次数"],
  max_tokens: ["integer", "Limit the number of tokens the model can generate", "限制模型可生成的词元数"],
  max_tool_calls: [
    "integer",
    "Limit the number of built-in tool calls in the response",
    "限制本次响应调用内置工具的次数",
  ],
  messages: ["array", "Send the conversation messages to the model", "向模型发送对话消息"],
  metadata: ["object", "Attach key-value metadata to the request", "为请求附加键值形式的元数据"],
  modalities: ["array", "Select which output types to generate", "选择需要生成的输出类型"],
  model: ["string", "Select the model for the request", "选择本次请求使用的模型"],
  n: ["integer", "Choose how many outputs to generate", "设置一次请求生成的结果数量"],
  output_config: [
    "object",
    "Configure output options such as adaptive reasoning effort",
    "配置输出选项，例如自适应推理的强度",
  ],
  output_compression: ["integer", "Set compression for a supported image output format", "设置图像输出格式的压缩程度"],
  output_format: ["string", "Select the format of generated media", "选择生成媒体的格式"],
  parallel_tool_calls: [
    "boolean",
    "Allow the model to request multiple tool calls in parallel",
    "允许模型在同一轮并行请求多个工具",
  ],
  partial_images: ["integer", "Choose how many intermediate images to stream", "设置流式返回的中间图像数量"],
  prediction: ["object", "Provide expected output content to speed up generation", "提供预计生成的内容，以加快输出"],
  presence_penalty: [
    "number",
    "Adjust token probabilities based on whether a token has already appeared",
    "根据词元是否已经出现调整其被选中的概率",
  ],
  previous_response_id: ["string", "Continue from an earlier response", "基于之前的响应继续对话"],
  prompt: [
    "string, array or object",
    "Supply a prompt or reference a stored prompt template",
    "提供提示词或引用已保存的提示词模板",
  ],
  prompt_cache_key: [
    "string",
    "Identify requests that share a cacheable prompt prefix",
    "标识可复用相同提示前缀缓存的请求",
  ],
  prompt_cache_options: ["object", "Configure how the provider caches the prompt", "设置供应商如何缓存提示词"],
  prompt_cache_retention: [
    "string",
    "Choose how long the provider retains cached prompt data",
    "选择供应商保留提示缓存的时长",
  ],
  quality: ["string", "Select the quality of the generated image", "选择生成图像的质量"],
  reasoning: [
    "object",
    "Configure reasoning options such as effort and summary output",
    "配置推理强度、摘要输出等选项",
  ],
  reasoning_effort: ["string", "Select how much effort the model spends on reasoning", "选择模型用于推理的强度"],
  reasoning_split: ["boolean", "Return reasoning separately from the final answer", "将推理内容与最终回答分开返回"],
  reasoning_summary: ["string or boolean", "Request a summary of the model’s reasoning", "请求返回推理摘要"],
  reasoning_summary_wait: [
    "boolean",
    "Wait for the reasoning summary before returning the response",
    "等待推理摘要生成后再返回响应",
  ],
  response_format: ["object or string", "Choose the response format for this API", "选择此接口的响应格式"],
  safety_identifier: [
    "string",
    "Associate requests with an end user for safety monitoring",
    "将请求关联到终端用户，以便进行安全监测",
  ],
  seed: ["integer", "Set a sampling seed for more repeatable output", "设置随机种子，使多次采样结果更容易复现"],
  service_tier: ["string", "Select the service tier for the request", "选择本次请求使用的服务档位"],
  size: ["string", "Set output dimensions for generated media", "设置生成媒体的输出尺寸"],
  speed: [
    "string or number",
    "Select a generation speed mode or adjust speech playback speed",
    "选择生成速度档位，或调整合成语音的语速",
  ],
  stop: ["string or array", "End generation when an output sequence matches", "输出命中指定序列时停止生成"],
  store: ["boolean", "Ask the provider to store the generated response", "请求供应商保存生成的响应"],
  stream: ["boolean", "Return output as it becomes available", "在生成过程中逐步返回输出"],
  stream_options: ["object", "Configure additional information in streamed events", "指定流式事件中额外返回的信息"],
  style: ["string", "Select the visual style for image generation", "选择生成图像的视觉风格"],
  temperature: ["number", "Control randomness when sampling output tokens", "控制输出词元采样的随机性"],
  text: ["object", "Configure text output, including format and verbosity", "配置文本输出的格式和详细程度"],
  thinking: [
    "object",
    "Configure the model’s thinking mode and, where supported, its token budget",
    "配置模型的思考模式，部分模型也支持设置思考词元预算",
  ],
  timeout: [
    "number",
    "Set how long the client waits for the upstream request, in seconds",
    "设置等待上游响应的超时时间，单位为秒",
  ],
  timestamp_granularities: [
    "array",
    "Choose the timestamp detail returned for a transcription",
    "选择转录结果中时间戳的精度",
  ],
  tool_choice: [
    "string or object",
    "Control tool selection or require a particular tool",
    "控制模型如何选择工具，也可以要求使用指定工具",
  ],
  tools: ["array", "Describe the tools the model can call", "列出模型可调用的工具"],
  top_k: ["integer", "Limit sampling to the highest-probability tokens", "将采样范围限制为概率最高的若干个词元"],
  top_logprobs: [
    "integer",
    "Set how many alternative token log probabilities to return",
    "设置返回对数概率的候选词元数量",
  ],
  top_p: [
    "number",
    "Limit sampling to tokens within a cumulative probability threshold",
    "将采样范围限制在指定的累积概率内",
  ],
  truncation: [
    "string",
    "Choose how to handle input that exceeds the context window",
    "指定输入超出上下文窗口时的处理方式",
  ],
  user: ["string", "Identify the end user making the request", "标识发起请求的终端用户"],
  verbosity: ["string", "Select the level of detail in the final answer", "选择最终回答的详细程度"],
  voice: ["string or object", "Choose the voice for generated speech", "选择合成语音使用的声音"],
  web_search_options: ["object", "Configure web searches used to answer the request", "配置用于回答请求的网页搜索"],
};

const imageParameters: ParameterDefinitions = {
  background: ["string", "Choose the background for the generated image", "选择生成图像的背景"],
  prompt: ["string", "Describe the image to generate", "描述要生成的图像"],
  response_format: ["string", "Choose how the generated image is delivered", "选择生成图像的返回形式"],
};

const parametersByMode = new Map<string, ParameterDefinitions>([
  ["image_generation", imageParameters],
  ["image_edit", imageParameters],
  [
    "video_generation",
    {
      aigc_watermark: [
        "boolean",
        "Add a watermark identifying the video as AI-generated",
        "为视频添加标识其由 AI 生成的水印",
      ],
      callback_url: ["string", "Send video task status updates to this URL", "指定接收视频任务状态通知的网址"],
      content: [
        "array",
        "Supply reference media for the video. MiniMax accepts image and audio references",
        "提供视频参考素材。MiniMax 接受图像和音频",
      ],
      duration: ["integer", "Set the video duration in whole seconds", "设置视频时长，以整秒计"],
      extra: [
        "object",
        "Send additional options in the provider’s video request",
        "为供应商的视频生成请求提供额外选项",
      ],
      input_reference: [
        "file or string",
        "Supply an image file or URL for the first frame",
        "提供图像文件或网址作为视频首帧",
      ],
      parameters: ["object", "Supply provider-specific fields for video generation", "提供供应商的视频生成专用字段"],
      prompt: ["string", "Describe the video to generate", "描述要生成的视频"],
      ratio: ["string", "Set the width-to-height ratio of the generated video", "设置生成视频的宽高比"],
      resolution: [
        "string",
        "Choose the output resolution supported by the video model",
        "选择视频模型支持的输出分辨率",
      ],
      seconds: ["integer or string", "Set the video duration in whole seconds", "设置视频时长，以整秒计"],
      size: [
        "string",
        "Set the video dimensions. MiniMax converts the dimensions to an aspect ratio",
        "设置视频尺寸。MiniMax 会将输入的尺寸换算成宽高比",
      ],
    },
  ],
  [
    "audio_speech",
    {
      input: ["string", "Supply the text to turn into speech", "提供要转换为语音的文本"],
      response_format: ["string", "Choose the audio output format", "选择输出音频的格式"],
      speed: ["number", "Adjust the speed of generated speech", "调整合成语音的语速"],
    },
  ],
  [
    "audio_transcription",
    {
      prompt: ["string", "Provide context to guide the transcription", "提供上下文，帮助模型转录音频"],
      response_format: ["string", "Choose the transcription output format", "选择转录结果的输出格式"],
    },
  ],
  [
    "chat",
    {
      response_format: [
        "object",
        "Select the output format, such as JSON or a JSON schema",
        "选择输出格式，例如 JSON 或 JSON Schema",
      ],
      speed: ["string", "Select the generation speed mode", "选择生成速度档位"],
    },
  ],
  [
    "responses",
    {
      background: ["boolean", "Run the response in the background", "在后台生成响应"],
      context_management: ["array", "Configure when to compact the conversation context", "设置何时压缩对话上下文"],
      prompt: [
        "object",
        "Reference a stored prompt template and provide its variables",
        "引用已保存的提示词模板并提供变量",
      ],
    },
  ],
]);

type ParameterContext = {
  language?: "en" | "zh" | "zh-CN";
  provider?: string;
  model?: string;
  metadata?: Readonly<Record<string, unknown>>;
};

type Scalar = string | number | boolean;
type ParameterDetails = {
  options?: readonly Scalar[];
  defaultValue?: Scalar;
  range?: string;
  description?: string;
};
type Localize = (english: string, chinese: string) => string;

const typeWords: Readonly<Record<string, string>> = {
  array: "数组",
  boolean: "布尔值",
  file: "文件",
  integer: "整数",
  number: "数值",
  object: "对象",
  string: "字符串",
};

function imageDetails(name: string, localize: Localize): ParameterDetails {
  switch (name) {
    case "prompt":
      return {
        range: localize(
          "1–1,500 characters, including a non-whitespace character",
          "1 至 1,500 个字符，至少包含一个非空白字符",
        ),
      };
    case "n":
      return {
        options: [1],
        defaultValue: 1,
        description: localize("This gateway generates one image per request", "此网关每次请求生成一张图像"),
      };
    case "size":
      return {
        range: localize(
          "WIDTHxHEIGHT, each 512–2,048 pixels in multiples of 8",
          "格式为 宽x高，宽和高均须为 512 至 2,048 像素且是 8 的倍数",
        ),
      };
    default:
      return {};
  }
}

function speechDetails(name: string, localize: Localize): ParameterDetails {
  switch (name) {
    case "input":
      return { range: localize("Fewer than 10,000 characters", "少于 10,000 个字符") };
    case "speed":
      return { defaultValue: 1, range: "0.5 ≤ x ≤ 2" };
    case "response_format":
      return { defaultValue: "mp3", options: ["mp3", "pcm", "wav", "flac"] };
    case "voice":
      return {
        defaultValue: "male-qn-qingse",
        description: localize(
          "Select a MiniMax voice ID or an OpenAI voice alias recognized by the adapter",
          "选择 MiniMax 音色 ID，也可使用适配器识别的 OpenAI 音色别名",
        ),
      };
    default:
      return {};
  }
}

function videoDetails(
  name: string,
  model: string,
  metadata: Readonly<Record<string, unknown>>,
  localize: Localize,
): ParameterDetails {
  switch (name) {
    case "resolution": {
      const prefix = "output_cost_per_second_";
      const options = Object.entries(metadata)
        .filter(([key, value]) => key.startsWith(prefix) && typeof value === "number")
        .map(([key]) => key.slice(prefix.length).toUpperCase());
      return options.length ? { defaultValue: "768P", options } : { defaultValue: "768P" };
    }
    case "duration":
    case "seconds":
      if (model === "MiniMax-H3") return { defaultValue: 5, range: localize("4–15 whole seconds", "4 至 15 整秒") };
      if (model === "MiniMax-H3-Max") return { defaultValue: 5, range: localize("5–15 whole seconds", "5 至 15 整秒") };
      return { defaultValue: 5 };
    case "ratio":
      if (model !== "MiniMax-H3" && model !== "MiniMax-H3-Max") return {};
      return {
        options: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "adaptive"],
        defaultValue: localize(
          "16:9 for text only, adaptive with references",
          "纯文本为 16:9，有参考素材时为 adaptive",
        ),
        description: localize(
          "Choose a fixed ratio for text-only video. First or last frames determine their own ratio",
          "纯文本生成视频时选择固定宽高比。指定首帧或尾帧时由输入图像决定宽高比",
        ),
      };
    case "size":
      return {
        range: localize("WIDTHxHEIGHT or W:H, both positive integers", "格式为 宽x高 或 宽:高，两者均为正整数"),
      };
    default:
      return {};
  }
}

const modernMinimaxChat = new Set(["MiniMax-M3", "MiniMax-M3.1-Flash", "MiniMax-M4"]);
const modernDeepSeekChat = new Set([
  "deepseek-v4-flash",
  "deepseek-v4-flash-vision-exp",
  "deepseek-flash",
  "deepseek-v4-pro",
]);

function chatDetails(name: string, context: ParameterContext, model: string, localize: Localize): ParameterDetails {
  const minimax = context.provider === "minimax" && modernMinimaxChat.has(model);
  const deepseek = context.provider === "deepseek";
  const currentDeepSeek = deepseek && modernDeepSeekChat.has(model);
  const outputLimit = context.metadata?.max_output_tokens;
  if (name === "reasoning_effort") {
    if (deepseek)
      return {
        description: localize(
          "LiteLLM sends thinking disabled for none and enabled for other efforts. The upstream request carries only this switch",
          "设为 none 时 LiteLLM 关闭思考，其他强度均开启思考。上游请求只携带这一开关",
        ),
      };
    if (minimax && model === "MiniMax-M3")
      return {
        description: localize(
          "MiniMax-M3 ignores this field. Use thinking.type to switch thinking on or off",
          "MiniMax-M3 会忽略此字段。请通过 thinking.type 开关思考",
        ),
      };
    const effort = getReasoningCapabilities(context.provider ?? "", context.metadata ?? {}, context.model).effort;
    if (effort.kind === "levels")
      return minimax && effort.allowedValues.includes("max")
        ? { options: effort.allowedValues, defaultValue: "max" }
        : { options: effort.allowedValues };
  }
  if (name === "thinking") {
    if (deepseek)
      return {
        options: ['{"type":"enabled"}', '{"type":"disabled"}'],
        description: localize(
          "Enable or disable thinking. The adapter reads the type field only",
          "使用 type 字段开启或关闭思考，适配器只读取这个字段",
        ),
      };
    if (minimax)
      return {
        options: model === "MiniMax-M3" ? ['{"type":"adaptive"}', '{"type":"disabled"}'] : ['{"type":"adaptive"}'],
        defaultValue: '{"type":"adaptive"}',
      };
  }
  if (minimax) {
    if (name === "reasoning_split") return { options: model === "MiniMax-M3" ? [true, false] : [true] };
    if (name === "n") return { options: [1], defaultValue: 1 };
    if (name === "temperature")
      return {
        defaultValue: 1,
        description: localize(
          "MiniMax fixes the sampling temperature at 1 and ignores caller overrides",
          "MiniMax 将采样温度固定为 1，会忽略请求传入的值",
        ),
      };
    if (name === "top_p")
      return {
        defaultValue: 0.95,
        range: "0 < x ≤ 1",
        description: localize(
          "MiniMax checks the input range and always samples with top_p set to 0.95",
          "MiniMax 会校验输入范围，实际采样始终使用 0.95",
        ),
      };
    if (["frequency_penalty", "presence_penalty", "logit_bias"].includes(name))
      return { description: localize("MiniMax ignores this sampling control", "MiniMax 会忽略此采样参数") };
  }
  if (currentDeepSeek) {
    if (name === "response_format")
      return {
        options: ['{"type":"text"}', '{"type":"json_object"}'],
        description: localize("Choose plain text or JSON object output", "选择纯文本或 JSON 对象输出"),
      };
    if (name === "stop")
      return {
        range: localize(
          "1–16 non-empty sequences, each at most 512 UTF-8 bytes",
          "1 至 16 个非空序列，每个序列最多 512 个 UTF-8 字节",
        ),
      };
    if (name === "tool_choice")
      return {
        defaultValue: localize("auto with tools, none without tools", "提供工具时为 auto，否则为 none"),
        description: localize(
          "Choose none, auto, required, or a function object naming the tool to call",
          "可选 none、auto、required，也可以用函数对象指定需要调用的工具",
        ),
      };
    if (name === "temperature")
      return {
        defaultValue: 1,
        range: "0 ≤ x ≤ 2",
        description: localize(
          "Control sampling randomness outside thinking mode. DeepSeek ignores this setting while thinking",
          "控制非思考模式下的采样随机性，DeepSeek 在思考模式下会忽略此值",
        ),
      };
    if (name === "top_p")
      return {
        range: "0 < x ≤ 1",
        description:
          model === "deepseek-v4-pro"
            ? localize(
                "Defaults to 1 outside thinking mode. While thinking, DeepSeek fixes it at 0.95 with tools and 1 otherwise",
                "非思考模式默认值为 1。思考模式下，启用工具时固定为 0.95，其余情况固定为 1",
              )
            : localize(
                "Fixed at 1 outside thinking mode. While thinking, values below 0.95 are raised to 0.95",
                "非思考模式固定为 1，思考模式下低于 0.95 的值会提高至 0.95",
              ),
        ...(model === "deepseek-v4-pro" ? {} : { defaultValue: 1 }),
      };
    if (name === "top_logprobs")
      return {
        range: "0 ≤ x ≤ 20",
        description: localize(
          "Return this many candidate log probabilities when logprobs is true",
          "logprobs 为 true 时，返回指定数量候选词元的对数概率",
        ),
      };
    if (name === "logprobs") return { options: [true, false], defaultValue: false };
    if (name === "frequency_penalty" || name === "presence_penalty")
      return { description: localize("DeepSeek ignores this penalty", "DeepSeek 会忽略此惩罚参数") };
  }
  if (["max_tokens", "max_completion_tokens"].includes(name) && typeof outputLimit === "number" && outputLimit > 0) {
    return {
      range: localize(
        `At most ${outputLimit} tokens, within the remaining context`,
        `最多 ${outputLimit} 个词元，同时受剩余上下文空间限制`,
      ),
    };
  }
  if (name === "stream") return { options: [true, false], defaultValue: false };
  return {};
}

export function getProviderParameterInfo(name: string, mode?: string | null, context: ParameterContext = {}) {
  const overrides = mode ? parametersByMode.get(mode) : undefined;
  const definitions = overrides && Object.hasOwn(overrides, name) ? overrides : parameters;
  if (!Object.hasOwn(definitions, name)) return undefined;
  const [type, english, chinese] = definitions[name];
  const inChinese = context.language === "zh" || context.language === "zh-CN";
  const localize: Localize = (en, zh) => (inChinese ? zh : en);
  const model = (context.model ?? "").replace(/^(minimax_image|minimax|deepseek)\//, "");
  function details(): ParameterDetails {
    if (mode === "chat") return chatDetails(name, context, model, localize);
    if (mode === "image_generation" && context.provider === "minimax_image" && model === "image-01")
      return imageDetails(name, localize);
    if (context.provider === "minimax" && mode === "audio_speech") return speechDetails(name, localize);
    if (context.provider === "minimax" && mode === "video_generation")
      return videoDetails(name, model, context.metadata ?? {}, localize);
    return {};
  }
  return {
    type: inChinese
      ? type
          .split(/, | or /)
          .map((word) => typeWords[word])
          .join("或")
      : type,
    description: localize(english, chinese),
    ...details(),
  };
}
