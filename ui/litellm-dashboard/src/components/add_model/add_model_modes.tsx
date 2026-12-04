// Define the available test modes
export const TEST_MODES = [
  { value: "chat", label: "Chat - /chat/completions" },
  { value: "completion", label: "Completion - /completions" },
  { value: "embedding", label: "Embedding - /embeddings" },
  { value: "audio_speech", label: "Audio Speech - /audio/speech" },
  { value: "audio_transcription", label: "Audio Transcription - /audio/transcriptions" },
  { value: "image_generation", label: "Image Generation - /images/generations" },
  { value: "image_edit", label: "Image Edit - /images/edits" },
  { value: "video_generation", label: "Video Generation - /videos" },
  { value: "rerank", label: "Rerank - /rerank" },
  { value: "realtime", label: "Realtime - /realtime" },
  { value: "batch", label: "Batch - /batch" },
  { value: "anthropic_messages", label: "Anthropic Messages - /v1/messages" },
  { value: "ocr", label: "OCR - /ocr" },
  { value: "decisions", label: "Decisions - /v1/decisions" },
];

export const MODEL_MODE_LABELS: Readonly<Record<string, string>> = {
  chat: "聊天 - /chat/completions",
  completion: "文本补全 - /completions",
  embedding: "向量嵌入 - /embeddings",
  audio_speech: "语音合成 - /audio/speech",
  audio_transcription: "音频转录 - /audio/transcriptions",
  image_generation: "图像生成 - /images/generations",
  image_edit: "图像编辑 - /images/edits",
  video_generation: "视频生成 - /videos",
  rerank: "重排序 - /rerank",
  realtime: "实时 - /realtime",
  batch: "批处理 - /batch",
  anthropic_messages: "Anthropic 消息 - /v1/messages",
  ocr: "文字识别 - /ocr",
  decisions: "决策 - /v1/decisions",
};

// Define the available auto router routing strategies
export const AUTO_ROUTER_MODES = [
  { value: "simple-shuffle", label: "Simple Shuffle - Random selection from available models" },
  { value: "least-busy", label: "Least Busy - Route to model with lowest current load" },
  { value: "latency-based", label: "Latency Based - Route to model with best response time" },
  { value: "cost-based", label: "Cost Based - Route to most cost-effective model" },
  { value: "usage-based", label: "Usage Based - Route based on historical usage patterns" },
  { value: "custom", label: "Custom - Use custom routing logic defined in config" },
];
