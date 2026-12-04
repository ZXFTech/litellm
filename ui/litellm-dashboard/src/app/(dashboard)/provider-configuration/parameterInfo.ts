type ParameterDefinition = readonly [type: string, description: string];
type ParameterDefinitions = Readonly<Record<string, ParameterDefinition>>;

const parameters: ParameterDefinitions = {
  aspect_ratio: ["string", "Set the ratio of image width to height"],
  audio: ["object", "Choose the voice and format for audio output"],
  background: ["boolean or string", "Run a response in the background or choose an image background"],
  cache_control: ["object", "Configure prompt caching for the request"],
  context_management: ["object or array", "Set how the provider manages a growing conversation"],
  conversation: ["string or object", "Associate the response with a conversation"],
  dimensions: ["integer", "Set the number of values in each embedding vector"],
  encoding_format: ["string", "Choose how embedding vectors are encoded"],
  extra_body: ["object", "Add provider-specific fields to the request body"],
  extra_headers: ["object", "Add HTTP headers to the provider request"],
  extra_query: ["object", "Add query parameters to the provider request URL"],
  frequency_penalty: ["number", "Adjust token probabilities based on how often each token has appeared"],
  function_call: ["string or object", "Control whether to call a function or select a specific function"],
  functions: ["array", "Describe the functions available to the model"],
  include: ["array", "Select additional data to return in the response"],
  include_server_side_tool_invocations: ["boolean", "Include details of tools executed by the provider"],
  input: ["string or array", "Supply the content to process"],
  instructions: ["string", "Give the model instructions for this response"],
  language: ["string", "Specify the language of the audio"],
  logit_bias: ["object", "Adjust the likelihood of specific token IDs"],
  logprobs: ["boolean", "Return log probabilities for generated tokens"],
  max_completion_tokens: ["integer", "Limit completion tokens, including reasoning tokens for models that use them"],
  max_output_tokens: ["integer", "Limit the number of tokens the model can generate"],
  max_retries: ["integer", "Limit the number of retries after a failed request"],
  max_tokens: ["integer", "Limit the number of tokens the model can generate"],
  max_tool_calls: ["integer", "Limit the number of built-in tool calls in the response"],
  messages: ["array", "Send the conversation messages to the model"],
  metadata: ["object", "Attach key-value metadata to the request"],
  modalities: ["array", "Select which output types to generate"],
  model: ["string", "Select the model for the request"],
  n: ["integer", "Choose how many outputs to generate"],
  output_config: ["object", "Configure output options such as adaptive reasoning effort"],
  output_compression: ["integer", "Set compression for a supported image output format"],
  output_format: ["string", "Select the format of generated media"],
  parallel_tool_calls: ["boolean", "Allow the model to request multiple tool calls in parallel"],
  partial_images: ["integer", "Choose how many intermediate images to stream"],
  prediction: ["object", "Provide expected output content to speed up generation"],
  presence_penalty: ["number", "Adjust token probabilities based on whether a token has already appeared"],
  previous_response_id: ["string", "Continue from an earlier response"],
  prompt: ["string, array or object", "Supply a prompt or reference a stored prompt template"],
  prompt_cache_key: ["string", "Identify requests that share a cacheable prompt prefix"],
  prompt_cache_options: ["object", "Configure how the provider caches the prompt"],
  prompt_cache_retention: ["string", "Choose how long the provider retains cached prompt data"],
  quality: ["string", "Select the quality of the generated image"],
  reasoning: ["object", "Configure reasoning options such as effort and summary output"],
  reasoning_effort: ["string", "Select how much effort the model spends on reasoning"],
  reasoning_split: ["boolean", "Return reasoning separately from the final answer"],
  reasoning_summary: ["string or boolean", "Request a summary of the model’s reasoning"],
  reasoning_summary_wait: ["boolean", "Wait for the reasoning summary before returning the response"],
  response_format: ["object or string", "Choose the response format for this API"],
  safety_identifier: ["string", "Associate requests with an end user for safety monitoring"],
  seed: ["integer", "Set a sampling seed for more repeatable output"],
  service_tier: ["string", "Select the service tier for the request"],
  size: ["string", "Set output dimensions for generated media"],
  speed: ["string or number", "Select a generation speed mode or adjust speech playback speed"],
  stop: ["string or array", "End generation when an output sequence matches"],
  store: ["boolean", "Ask the provider to store the generated response"],
  stream: ["boolean", "Return output as it becomes available"],
  stream_options: ["object", "Configure additional information in streamed events"],
  style: ["string", "Select the visual style for image generation"],
  temperature: ["number", "Control randomness when sampling output tokens"],
  text: ["object", "Configure text output, including format and verbosity"],
  thinking: ["object", "Configure the model’s thinking mode and, where supported, its token budget"],
  timeout: ["number", "Set how long the client waits for the upstream request, in seconds"],
  timestamp_granularities: ["array", "Choose the timestamp detail returned for a transcription"],
  tool_choice: ["string or object", "Control tool selection or require a particular tool"],
  tools: ["array", "Describe the tools the model can call"],
  top_k: ["integer", "Limit sampling to the highest-probability tokens"],
  top_logprobs: ["integer", "Set how many alternative token log probabilities to return"],
  top_p: ["number", "Limit sampling to tokens within a cumulative probability threshold"],
  truncation: ["string", "Choose how to handle input that exceeds the context window"],
  user: ["string", "Identify the end user making the request"],
  verbosity: ["string", "Select the level of detail in the final answer"],
  voice: ["string or object", "Choose the voice for generated speech"],
  web_search_options: ["object", "Configure web searches used to answer the request"],
};

const imageParameters: ParameterDefinitions = {
  background: ["string", "Choose the background for the generated image"],
  prompt: ["string", "Describe the image to generate"],
  response_format: ["string", "Choose how the generated image is delivered"],
};

const parametersByMode = new Map<string, ParameterDefinitions>([
  ["image_generation", imageParameters],
  ["image_edit", imageParameters],
  [
    "video_generation",
    {
      aigc_watermark: ["boolean", "Add a watermark identifying the video as AI-generated"],
      callback_url: ["string", "Send video task status updates to this URL"],
      content: ["array", "Supply reference media for the video. MiniMax accepts image and audio references"],
      duration: ["integer", "Set the video duration in whole seconds"],
      extra: ["object", "Send additional options in the provider’s video request"],
      input_reference: ["file or string", "Supply an image file or URL for the first frame"],
      parameters: ["object", "Supply provider-specific fields for video generation"],
      prompt: ["string", "Describe the video to generate"],
      ratio: ["string", "Set the width-to-height ratio of the generated video"],
      resolution: ["string", "Choose the output resolution supported by the video model"],
      seconds: ["integer or string", "Set the video duration in whole seconds"],
      size: ["string", "Set the video dimensions. MiniMax converts the dimensions to an aspect ratio"],
    },
  ],
  [
    "audio_speech",
    {
      input: ["string", "Supply the text to turn into speech"],
      response_format: ["string", "Choose the audio output format"],
      speed: ["number", "Adjust the speed of generated speech"],
    },
  ],
  [
    "audio_transcription",
    {
      prompt: ["string", "Provide context to guide the transcription"],
      response_format: ["string", "Choose the transcription output format"],
    },
  ],
  [
    "chat",
    {
      response_format: ["object", "Select the output format, such as JSON or a JSON schema"],
      speed: ["string", "Select the generation speed mode"],
    },
  ],
  [
    "responses",
    {
      background: ["boolean", "Run the response in the background"],
      context_management: ["array", "Configure when to compact the conversation context"],
      prompt: ["object", "Reference a stored prompt template and provide its variables"],
    },
  ],
]);

export function getProviderParameterInfo(name: string, mode?: string | null) {
  const overrides = mode ? parametersByMode.get(mode) : undefined;
  const definitions = overrides && Object.hasOwn(overrides, name) ? overrides : parameters;
  if (!Object.hasOwn(definitions, name)) return undefined;
  const [type, description] = definitions[name];
  return { type, description };
}
