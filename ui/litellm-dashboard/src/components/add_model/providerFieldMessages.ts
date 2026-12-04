export const chineseProviderFields: Readonly<Record<string, string>> = {
  "API Base": "API 基础地址",
  "API Base (Optional)": "API 基础地址（可选）",
  "API Base URL": "API 基础地址",
  "GradientAI Endpoint": "GradientAI 端点",
  "Snowflake API Endpoint": "Snowflake API 端点",
  "Upstream API Base": "上游 API 基础地址",
  "API Key": "API 密钥",
  "AWS Bedrock API Key": "AWS Bedrock API 密钥",
  "AssemblyAI API Key": "AssemblyAI API 密钥",
  "Azure AI Speech Subscription Key": "Azure AI Speech 订阅密钥",
  "Azure API Key": "Azure API 密钥",
  "Bedrock Mantle API Key": "Bedrock Mantle API 密钥",
  "Cursor API Key": "Cursor API 密钥",
  "Dashscope API Key": "DashScope API 密钥",
  "Delegated Access Token": "委托访问令牌",
  "GradientAI API Key": "GradientAI API 密钥",
  "OpenAI API Key": "OpenAI API 密钥",
  "Qianwen AI Platform API Key": "千问 AI 平台 API 密钥",
  "QwenCloud API Key": "QwenCloud API 密钥",
  "SAP AI Core Service Key (JSON)": "SAP AI Core 服务密钥（JSON）",
  "Sail API Key": "Sail API 密钥",
  "Snowflake API Key / JWT Key for Authentication": "Snowflake API 密钥或用于认证的 JWT 密钥",
  "Soniox API Key": "Soniox API 密钥",
  "vLLM API Key": "vLLM API 密钥",
  "API Version": "API 版本",
  "AWS Access Key ID": "AWS 访问密钥 ID",
  "AWS Bedrock Runtime Endpoint": "AWS Bedrock 运行时端点",
  "AWS Profile Name": "AWS 配置名称",
  "AWS Region Name": "AWS 地区名称",
  "AWS Role Name": "AWS 角色名称",
  "AWS Secret Access Key": "AWS 私有访问密钥",
  "AWS Session Name": "AWS 会话名称",
  "AWS Session Token": "AWS 会话令牌",
  "AWS Web Identity Token": "AWS Web 身份令牌",
  "Azure AD Token": "Azure AD 令牌",
  "Base Model": "基础模型",
  "Client ID": "客户端 ID",
  "Client Secret": "客户端密钥",
  "Access token": "访问令牌",
  "Auth URL": "认证地址",
  Scope: "授权范围",
  "NVCF Function ID": "NVCF 函数 ID",
  "OCI Compartment OCID": "OCI 隔离区 OCID",
  "OCI Key Fingerprint": "OCI 密钥指纹",
  "OCI Private Key (PEM)": "OCI 私钥（PEM）",
  "OCI Region": "OCI 地区",
  "OCI Tenancy OCID": "OCI 租户 OCID",
  "OCI User OCID": "OCI 用户 OCID",
  "OpenAI Organization ID": "OpenAI 组织 ID",
  "Project ID": "项目 ID",
  "Deployment Space ID": "部署空间 ID",
  "Tenant ID": "租户 ID",
  "IAM Token": "IAM 令牌",
  Audience: "受众",
  "Token Endpoint URL": "令牌端点地址",
  "Exchange Grant": "交换授权类型",
  "Vertex Credentials": "Vertex 凭证",
  "Vertex Location": "Vertex 地区",
  "Vertex Project": "Vertex 项目",
  "Zen API Key": "Zen API 密钥",
  "Enter your Azure AD Token": "输入 Azure AD 令牌",
  "Enter your Azure AD tenant ID": "输入 Azure AD 租户 ID",
  "Enter your Azure API Key": "输入 Azure API 密钥",
  "Enter your Service Principal client ID": "输入服务主体客户端 ID",
  "Enter your Service Principal client secret": "输入服务主体客户端密钥",
  "Your Cursor API key from cursor.com/settings": "从 cursor.com/settings 获取的 Cursor API 密钥",
  "[OPTIONAL] my-unique-org": "（可选）my-unique-org",
  "your-minimax-api-key": "你的 MiniMax API 密钥",
  "Shared device login": "共享设备登录",
  "Per-user GitHub OAuth": "按用户使用 GitHub OAuth",
  "OAuth token exchange (on-behalf-of)": "OAuth 令牌交换（代表用户）",
  "Static delegated access token": "静态委托访问令牌",
  "One GitHub device login on the proxy host, stored in its token file, is used for every caller of models on this credential.":
    "使用此凭证的模型调用共享网关主机上的一次 GitHub 设备登录，令牌保存在主机文件中。",
  "Each LiteLLM user connects their own GitHub account from LLM Credentials, and their requests use their own GitHub Copilot access. Users who have not connected get a 401.":
    "每位 LiteLLM 用户在「LLM 凭证」中连接自己的 GitHub 账号，调用时使用各自的 GitHub Copilot 权限。未连接的用户会收到 401。",
  "LiteLLM exchanges each caller's IdP-issued JWT at your IdP's token endpoint for a delegated token. Microsoft Graph only accepts Microsoft Entra tokens, so for Microsoft 365 Copilot the token endpoint must be Entra and callers must send an Entra-issued JWT for this app. Users can still sign in through any IdP federated with Entra.":
    "LiteLLM 在身份提供商的令牌端点用调用者的 JWT 换取委托令牌。Microsoft Graph 只接受 Microsoft Entra 令牌，因此 Microsoft 365 Copilot 必须使用 Entra 端点，调用者须提供 Entra 为此应用签发的 JWT。用户仍可通过与 Entra 联合的身份提供商登录。",
  "Sends one pre-acquired delegated Microsoft Graph token for every caller.":
    "为所有调用者发送同一个预先获取的 Microsoft Graph 委托令牌。",
  "AWS IAM role name to assume. You can provide the raw value or the environment variable (e.g. `os.environ/MY_ROLE_NAME`).":
    "要承担的 AWS IAM 角色名称。可以提供原值或环境变量（如 os.environ/MY_ROLE_NAME）。",
  "AWS profile name to use for authentication. You can provide the raw value or the environment variable (e.g. `os.environ/MY_PROFILE_NAME`).":
    "用于认证的 AWS 配置名称。可以提供原值或环境变量（如 os.environ/MY_PROFILE_NAME）。",
  "Base URL of your WatsonX instance": "WatsonX 实例的基础地址",
  "Bearer token for the Bedrock Mantle OpenAI-compatible endpoint. You can provide the raw token or the environment variable (e.g. `os.environ/BEDROCK_MANTLE_API_KEY`). Leave blank to authenticate with AWS SigV4 credentials instead.":
    "Bedrock Mantle 兼容 OpenAI 端点的 Bearer 令牌。可以提供原令牌或环境变量（如 os.environ/BEDROCK_MANTLE_API_KEY）。留空则使用 AWS SigV4 凭证认证。",
  "By default litellm will use the latest version. If you want to use a different version, you can specify it here":
    "LiteLLM 默认使用最新版本，也可以在此指定其他版本。",
  "Common endpoints: https://api.openai.com/v1, https://eu.api.openai.com, https://us.api.openai.com":
    "常用端点：https://api.openai.com/v1、https://eu.api.openai.com、https://us.api.openai.com",
  "Currently only the async Speech-to-Text REST API (api.soniox.com) is supported. Realtime STT (stt-rt.soniox.com) and TTS (tts-rt.soniox.com) are not yet available.":
    "当前仅支持异步语音转文字 REST API（api.soniox.com），实时语音转文字（stt-rt.soniox.com）和语音合成（tts-rt.soniox.com）尚不可用。",
  "Cursor API base URL (defaults to https://api.cursor.com)": "Cursor API 基础地址，默认为 https://api.cursor.com",
  "Custom Bedrock runtime endpoint URL. You can provide the raw value or the environment variable (e.g. `os.environ/MY_BEDROCK_ENDPOINT`).":
    "自定义 Bedrock 运行时端点。可以提供原值或环境变量（如 os.environ/MY_BEDROCK_ENDPOINT）。",
  "Disable OAuth, provide value to authorization.": "禁用 OAuth，将此值用于授权。",
  "Enter the full endpoint with path here. Example: https://1234567890.snowflakecomputing.com/api/v2/cortex/inference:complete":
    "输入含路径的端点完整地址。例如 https://1234567890.snowflakecomputing.com/api/v2/cortex/inference:complete",
  "Enter your full Target URI from Azure Foundry here. Example:  https://litellm8397336933.openai.azure.com/openai/deployments/gpt-4o/chat/completions?api-version=2024-10-21":
    "输入 Azure Foundry 的完整目标 URI，例如 https://litellm8397336933.openai.azure.com/openai/deployments/gpt-4o/chat/completions?api-version=2024-10-21",
  "Entra ID (Service Principal) auth. Provide tenant id, client id, and client secret together as an alternative to api key.":
    "使用 Entra ID（服务主体）认证时，同时提供租户 ID、客户端 ID 和客户端密钥，以代替 API 密钥。",
  "Get your API key from the Cursor Dashboard at cursor.com/settings":
    "前往 Cursor 控制台 cursor.com/settings 获取 API 密钥",
  "IBM Cloud API key. Required if not using Token or Zen API Key":
    "IBM Cloud API 密钥。未使用令牌或 Zen API 密钥时必填。",
  "International: https://api.minimax.io/v1, China: https://api.minimaxi.com/v1":
    "国际站：https://api.minimax.io/v1，中国站：https://api.minimaxi.com/v1",
  "Leave blank to let LiteLLM pick the right Gemini API version automatically (v1alpha for Gemini 3+ models, v1beta otherwise). Override only when fronting Gemini through a custom gateway; if you do, include the version prefix (e.g. /v1beta) but not the trailing slash. LiteLLM appends '/models/{model}:generateContent'.":
    "留空时 LiteLLM 自动选择 Gemini API 版本（Gemini 3 及以上使用 v1alpha，其余使用 v1beta）。仅在通过自定义网关访问 Gemini 时覆盖，保留版本前缀（例如 /v1beta），省略末尾斜杠。LiteLLM 会追加 /models/{model}:generateContent。",
  "Leave empty for BYOK (bring-your-own-key) flows, where clients forward their own Anthropic key via the x-api-key header. Requires the 'Forward LLM provider auth headers' UI setting to be enabled.":
    "客户端自带密钥时留空，并通过 x-api-key 请求头转发自己的 Anthropic 密钥。此模式需启用「转发 LLM 供应商认证请求头」设置。",
  "MiniMax API Key from https://platform.minimaxi.com/": "从 https://platform.minimaxi.com/ 获取 MiniMax API 密钥",
  "NVCF function id of the hosted Riva model. Setting it turns on TLS and the function-id gRPC metadata. Leave empty for self-hosted Riva.":
    "托管 Riva 模型的 NVCF 函数 ID。填写后会启用 TLS 和 function-id gRPC 元数据。自托管 Riva 时留空。",
  "Name for the AWS session. You can provide the raw value or the environment variable (e.g. `os.environ/MY_SESSION_NAME`).":
    "AWS 会话的名称。可以提供原值或环境变量（如 os.environ/MY_SESSION_NAME）。",
  "On Ollama, pick bespoke/nimble as the model": "使用 Ollama 时，将模型选为 bespoke/nimble",
  "Optional - Upload your GCP service account JSON file. If not provided, uses default GCP credentials (ADC).":
    "可选。上传 GCP 服务账号 JSON 文件，未提供时使用默认 GCP 凭证（ADC）。",
  "Optional. Custom Bedrock Mantle endpoint. Defaults to https://bedrock-mantle.<region>.api.aws. You can provide the raw value or the environment variable (e.g. `os.environ/BEDROCK_MANTLE_API_BASE`).":
    "可选。自定义 Bedrock Mantle 端点，默认为 https://bedrock-mantle.<region>.api.aws。可以提供原值或环境变量（如 os.environ/BEDROCK_MANTLE_API_BASE）。",
  "Optional. Sent only with the rfc8693 grant.": "可选。仅随 rfc8693 授权发送。",
  "Optional: Watsonx.ai Deployment Space ID": "可选，Watsonx.ai 部署空间 ID",
  "Optional: Your Watsonx.ai Project ID": "可选，Watsonx.ai 项目 ID",
  "Paste your SAP AI Core service key JSON. Contains clientid, clientsecret, and service URLs.":
    "粘贴 SAP AI Core 服务密钥的 JSON，其中包含 clientid、clientsecret 和服务地址。",
  "Pre-generated IAM bearer token. Use instead of API Key if you manage tokens externally":
    "预先生成的 IAM Bearer 令牌。通过外部管理令牌时，可以用它代替 API 密钥。",
  "Region of the Bedrock Mantle endpoint. Defaults to us-east-1. You can provide the raw value or the environment variable (e.g. `os.environ/AWS_REGION_NAME`).":
    "Bedrock Mantle 端点的地区，默认为 us-east-1。可以提供原值或环境变量（如 os.environ/AWS_REGION_NAME）。",
  "Sent as gRPC authorization metadata. Required for NVCF-hosted Riva, optional for self-hosted deployments without auth.":
    "作为 gRPC 授权元数据发送。NVCF 托管的 Riva 必填，自托管且不启用认证时可选。",
  "Set to https://api.eu.edenai.run/v3 for the EU endpoint": "使用欧盟端点时设为 https://api.eu.edenai.run/v3",
  "Supports custom API base for Google Private API endpoints.": "支持为 Google 专用 API 端点设置自定义基础地址。",
  "Temporary credentials session token. You can provide the raw token or the environment variable (e.g. `os.environ/MY_SESSION_TOKEN`).":
    "临时凭证的会话令牌。可以提供原令牌或环境变量（如 os.environ/MY_SESSION_TOKEN）。",
  "The OCI region identifier (e.g., us-ashburn-1, eu-frankfurt-1)": "OCI 地区标识符（如 us-ashburn-1、eu-frankfurt-1）",
  "The OCID of the compartment containing the GenAI resources": "包含生成式 AI 资源的隔离区 OCID",
  "The OCID of the user making the API call": "发起 API 调用的用户 OCID",
  "The OCID of your tenancy": "租户 OCID",
  "The Ocp-Apim-Subscription-Key for your Azure AI Speech resource. The proxy injects it on every /azure_speech/* pass-through request. Region and API base come from AZURE_SPEECH_REGION / AZURE_SPEECH_API_BASE":
    "Azure AI Speech 资源的 Ocp-Apim-Subscription-Key。网关会为所有 /azure_speech/* 透传请求注入此密钥。地区和基础地址取自 AZURE_SPEECH_REGION 与 AZURE_SPEECH_API_BASE。",
  "The base URL for Qianwen AI Platform. Defaults to https://dashscope.aliyuncs.com/compatible-mode/v1 if not specified.":
    "千问 AI 平台的基础地址。未指定时使用 https://dashscope.aliyuncs.com/compatible-mode/v1。",
  "The base URL for QwenCloud. Defaults to https://dashscope-intl.aliyuncs.com/compatible-mode/v1 if not specified.":
    "QwenCloud 的基础地址。未指定时使用 https://dashscope-intl.aliyuncs.com/compatible-mode/v1。",
  "The base URL for your Dashscope server. Defaults to https://dashscope-intl.aliyuncs.com/compatible-mode/v1 if not specified.":
    "DashScope 服务的基础地址。未指定时使用 https://dashscope-intl.aliyuncs.com/compatible-mode/v1。",
  "The base URL for your Ollama server. Defaults to http://localhost:11434 if not specified.":
    "Ollama 服务的基础地址。未指定时使用 http://localhost:11434。",
  "The fingerprint of the API signing key": "API 签名密钥的指纹",
  "The full PEM-encoded private key content for API signing. Paste the entire key including BEGIN/END markers.":
    "用于 API 签名的 PEM 格式私钥。请粘贴完整密钥，包括 BEGIN 和 END 标记。",
  "URL of your self-hosted Strands Decider server": "自托管 Strands Decider 服务的地址",
  "Used for AWS SigV4 auth when no API key is set. You can provide the raw key or the environment variable (e.g. `os.environ/MY_SECRET_KEY`).":
    "未设置 API 密钥时用于 AWS SigV4 认证。可以提供原始密钥或环境变量（如 os.environ/MY_SECRET_KEY）。",
  "Web identity token for OIDC authentication. You can provide the raw token or the environment variable (e.g. `os.environ/MY_WEB_IDENTITY_TOKEN`).":
    "用于 OIDC 认证的 Web 身份令牌。可以提供原令牌或环境变量（如 os.environ/MY_WEB_IDENTITY_TOKEN）。",
  "You can provide the API Key for accessing the Bedrock API.": "可以提供用于访问 Bedrock API 的密钥。",
  "You can provide the raw key or the environment variable (e.g. `os.environ/MY_SECRET_KEY`).":
    "可以提供原始密钥或环境变量（如 os.environ/MY_SECRET_KEY）。",
  "Your IdP's OAuth 2.0 token endpoint. For Microsoft 365 Copilot this must be Microsoft Entra.":
    "身份提供商的 OAuth 2.0 令牌端点。Microsoft 365 Copilot 必须使用 Microsoft Entra。",
  "Zen API Key for Cloud Pak for Data deployments. Use instead of API Key for on-premises":
    "Cloud Pak for Data 部署的 Zen API 密钥。自建部署使用它代替 API 密钥。",
  "host:port of the Riva gRPC endpoint. Use grpc.nvcf.nvidia.com:443 for NVCF-hosted Riva, or your own host (e.g. localhost:50051) when self-hosting. Riva has no public default, so this is required.":
    "Riva gRPC 端点的主机和端口。NVCF 托管的 Riva 使用 grpc.nvcf.nvidia.com:443，自托管时使用自己的地址（如 localhost:50051）。Riva 没有默认公开地址，此项必填。",
  "jwt_bearer_obo: on-behalf-of with the JWT bearer grant (Microsoft Entra). rfc8693: standard OAuth 2.0 token exchange.":
    "jwt_bearer_obo：使用 JWT Bearer 授权代表用户（Microsoft Entra）。rfc8693：标准 OAuth 2.0 令牌交换。",
  "Optional. Where the proxy forwards requests upstream. Leave blank to use Anthropic's public API. Set this only for private Anthropic deployments or reverse proxies. Do NOT set this to your LiteLLM proxy URL — that causes a recursive loop.":
    "可选。指定网关转发请求的上游地址。留空时使用 Anthropic 公共 API。仅为专用 Anthropic 部署或反向代理设置此值。请勿填写当前 LiteLLM 网关地址，以免形成转发循环。",
};
