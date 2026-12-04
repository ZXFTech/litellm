import asyncio
import re
from collections.abc import AsyncIterator, Mapping
from dataclasses import dataclass
from enum import Enum
from io import BytesIO
from types import MappingProxyType
from typing import Annotated, Final, Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from litellm.models.credentials import CredentialItem

ModelId = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_./:@~\-]{0,255}$")]
ModelName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]
Modality = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z][a-zA-Z0-9_\-]{0,31}$")]
Modalities = Annotated[tuple[Modality, ...], Field(max_length=16)]

_MAX_BODY_BYTES: Final = 4_000_000
_PAGE_SIZE: Final = 100
_MAX_PAGES: Final = 10
_TOTAL_TIMEOUT_SECONDS: Final = 20.0
_API_KEY_PATTERN: Final = re.compile(r"[!-~]{1,2048}")
_DASHSCOPE_WORKSPACE_HOST: Final = re.compile(
    r"(?:llm|ws)-[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?"
    r"\.(?P<region>cn-beijing|ap-southeast-1|cn-hongkong|ap-northeast-1|eu-central-1|us-east-1)"
    r"\.maas\.aliyuncs\.com"
)


class DiscoveredModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: ModelId
    name: ModelName
    input_modalities: Modalities | None
    output_modalities: Modalities | None


class DiscoveredModels(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[DiscoveredModel, ...]


class _OpenAIModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: ModelId
    name: ModelName | None = None
    input_modalities: Modalities | None = None
    output_modalities: Modalities | None = None


class _OpenAIModelList(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: Annotated[tuple[_OpenAIModel, ...], Field(max_length=1000)]


class _CompleteOpenAIModelList(_OpenAIModelList):
    has_more: Literal[False] = False


class _DashScopeInferenceMetadata(BaseModel):
    model_config = ConfigDict(frozen=True)

    request_modality: Modalities | None = None
    response_modality: Modalities | None = None


class _DashScopeModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    model: ModelId
    name: ModelName | None = None
    inference_metadata: _DashScopeInferenceMetadata | None = None


class _DashScopePage(BaseModel):
    model_config = ConfigDict(frozen=True)

    total: Annotated[int, Field(ge=0, strict=True)]
    page_no: Annotated[int, Field(ge=1, strict=True)]
    page_size: Annotated[int, Field(ge=1, le=_PAGE_SIZE, strict=True)]
    models: Annotated[tuple[_DashScopeModel, ...], Field(max_length=_PAGE_SIZE)]


class _DashScopeModelList(BaseModel):
    model_config = ConfigDict(frozen=True)

    success: Literal[True]
    output: _DashScopePage


@dataclass(frozen=True, slots=True)
class _CatalogEndpoint:
    url: str
    format: Literal["openai", "dashscope"]


_DEEPSEEK: Final = _CatalogEndpoint("https://api.deepseek.com/models", "openai")
_MINIMAX_CN: Final = _CatalogEndpoint("https://api.minimax.cn/v1/models", "openai")
_MINIMAX_INTL: Final = _CatalogEndpoint("https://api.minimax.io/v1/models", "openai")
_DASHSCOPE_CN: Final = _CatalogEndpoint("https://dashscope.aliyuncs.com/api/v1/models", "dashscope")
_DASHSCOPE_INTL: Final = _CatalogEndpoint("https://dashscope-intl.aliyuncs.com/api/v1/models", "dashscope")
_DASHSCOPE_US: Final = _CatalogEndpoint("https://dashscope-us.aliyuncs.com/api/v1/models", "dashscope")
_DASHSCOPE_HK: Final = _CatalogEndpoint("https://cn-hongkong.dashscope.aliyuncs.com/api/v1/models", "dashscope")

_DEEPSEEK_HOSTS: Final = MappingProxyType({"api.deepseek.com": _DEEPSEEK})
_MINIMAX_HOSTS: Final = MappingProxyType(
    {"api.minimax.cn": _MINIMAX_CN, "api.minimaxi.com": _MINIMAX_CN, "api.minimax.io": _MINIMAX_INTL}
)
_DASHSCOPE_HOSTS: Final = MappingProxyType(
    {
        "dashscope.aliyuncs.com": _DASHSCOPE_CN,
        "dashscope-intl.aliyuncs.com": _DASHSCOPE_INTL,
        "dashscope-us.aliyuncs.com": _DASHSCOPE_US,
        "cn-hongkong.dashscope.aliyuncs.com": _DASHSCOPE_HK,
    }
)
_OFFICIAL_HOSTS: Final = MappingProxyType({**_DEEPSEEK_HOSTS, **_MINIMAX_HOSTS, **_DASHSCOPE_HOSTS})


class DiscoveryFailure(Enum):
    UNSUPPORTED_PROVIDER = "Model discovery is unavailable for this credential's provider."
    UNSUPPORTED_BASE = "Model discovery requires a supported official API Base for this provider."
    DASHSCOPE_REGION = "Set the credential's API Base to the official DashScope URL for its region."
    INVALID_API_KEY = "The saved credential needs a valid API key for model discovery."
    UPSTREAM_AUTH = "The provider rejected the saved API key. Verify the key and its region."
    UPSTREAM_RESPONSE = "The provider could not return its model list. Try again later."


class CatalogCredentialFailure(Enum):
    SCOPE_MISMATCH = "The saved credential does not match this provider or API Base."


@dataclass(frozen=True, slots=True)
class _ProviderCatalog:
    hosts: Mapping[str, _CatalogEndpoint]
    default: _CatalogEndpoint | DiscoveryFailure
    allow_workspace: bool = False


_DASHSCOPE_REGIONAL: Final = _ProviderCatalog(_DASHSCOPE_HOSTS, DiscoveryFailure.DASHSCOPE_REGION, allow_workspace=True)
_PROVIDER_CATALOGS: Final = MappingProxyType(
    {
        "deepseek": _ProviderCatalog(_DEEPSEEK_HOSTS, _DEEPSEEK),
        "minimax": _ProviderCatalog(_MINIMAX_HOSTS, _MINIMAX_INTL),
        "dashscope": _DASHSCOPE_REGIONAL,
        "qwen": _DASHSCOPE_REGIONAL,
        "qwen_ai_platform": _ProviderCatalog(_DASHSCOPE_HOSTS, _DASHSCOPE_CN, allow_workspace=True),
        "qwencloud": _ProviderCatalog(_DASHSCOPE_HOSTS, _DASHSCOPE_INTL, allow_workspace=True),
        "openai_compatible": _ProviderCatalog(
            _OFFICIAL_HOSTS, DiscoveryFailure.UNSUPPORTED_PROVIDER, allow_workspace=True
        ),
    }
)


def _configured_host(values: Mapping[str, object]) -> str | None | DiscoveryFailure:
    bases: Final = tuple(value for value in (values.get("api_base"), values.get("base_url")) if value not in (None, ""))
    hosts: Final = frozenset(_https_host(base) for base in bases)
    if len(hosts) > 1 or None in hosts:
        return DiscoveryFailure.UNSUPPORTED_BASE
    return next(iter(hosts), None)


def _https_host(value: object) -> str | None:
    if not isinstance(value, str) or not value.isascii() or any(char.isspace() for char in value):
        return None
    try:
        parts: Final = urlsplit(value)
        if (
            parts.scheme != "https"
            or parts.username is not None
            or parts.port not in (None, 443)
            or parts.query
            or parts.fragment
        ):
            return None
        return parts.hostname
    except ValueError:
        return None


def _resolve_endpoint(credential: CredentialItem) -> _CatalogEndpoint | DiscoveryFailure:
    provider: Final = credential.credential_info.get("custom_llm_provider")
    catalog: Final = _PROVIDER_CATALOGS.get(provider.strip().lower()) if isinstance(provider, str) else None
    if catalog is None:
        return DiscoveryFailure.UNSUPPORTED_PROVIDER
    host: Final = _configured_host(credential.credential_values)
    if isinstance(host, DiscoveryFailure):
        return host
    if host is None:
        return catalog.default
    workspace: Final = _DASHSCOPE_WORKSPACE_HOST.fullmatch(host) if catalog.allow_workspace else None
    if workspace is not None:
        if workspace.group("region") == "us-east-1":
            return _DASHSCOPE_US
        return _CatalogEndpoint(f"https://{host}/api/v1/models", "dashscope")
    return catalog.hosts.get(host, DiscoveryFailure.UNSUPPORTED_BASE)


async def model_discovery_http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(follow_redirects=False, trust_env=False, timeout=5.0) as client:
        yield client


async def _read_catalog(
    client: httpx.AsyncClient, url: str, api_key: str, params: Mapping[str, str | int] | None = None
) -> bytes | DiscoveryFailure:
    headers: Final = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    async with client.stream("GET", url, headers=headers, params=params, follow_redirects=False) as response:
        if response.status_code in (401, 403):
            return DiscoveryFailure.UPSTREAM_AUTH
        if not response.is_success:
            return DiscoveryFailure.UPSTREAM_RESPONSE
        buffer: Final = BytesIO()
        async for chunk in response.aiter_bytes(chunk_size=64_000):
            if buffer.tell() + len(chunk) > _MAX_BODY_BYTES:
                return DiscoveryFailure.UPSTREAM_RESPONSE
            buffer.write(chunk)
        return buffer.getvalue()


def _normalized_modalities(values: Modalities | None) -> Modalities | None:
    return None if values is None else tuple(dict.fromkeys(value.lower() for value in values))


def _normalize_openai_model(model: _OpenAIModel) -> DiscoveredModel:
    return DiscoveredModel(
        id=model.id,
        name=model.name or model.id,
        input_modalities=_normalized_modalities(model.input_modalities),
        output_modalities=_normalized_modalities(model.output_modalities),
    )


def _normalize_dashscope_model(model: _DashScopeModel) -> DiscoveredModel:
    modalities: Final = model.inference_metadata
    return DiscoveredModel(
        id=model.model,
        name=model.name or model.model,
        input_modalities=_normalized_modalities(modalities.request_modality if modalities is not None else None),
        output_modalities=_normalized_modalities(modalities.response_modality if modalities is not None else None),
    )


async def _read_dashscope(
    client: httpx.AsyncClient,
    url: str,
    api_key: str,
    page: int = 1,
    *,
    require_complete: bool = False,
    expected_paging: tuple[int, int] | None = None,
) -> tuple[DiscoveredModel, ...] | DiscoveryFailure:
    body: Final = await _read_catalog(
        client, url, api_key, {"providers": "qwen", "page_no": page, "page_size": _PAGE_SIZE}
    )
    if isinstance(body, DiscoveryFailure):
        return body
    output: Final = _DashScopeModelList.model_validate_json(body).output
    if output.page_no != page:
        return DiscoveryFailure.UPSTREAM_RESPONSE
    paging: Final = (output.total, output.page_size)
    expected_count: Final = min(output.page_size, max(0, output.total - (page - 1) * output.page_size))
    if require_complete and (
        (expected_paging is not None and expected_paging != paging) or len(output.models) != expected_count
    ):
        return DiscoveryFailure.UPSTREAM_RESPONSE
    models: Final = tuple(_normalize_dashscope_model(model) for model in output.models)
    if page * output.page_size >= output.total:
        return models
    if page == _MAX_PAGES or not models:
        return DiscoveryFailure.UPSTREAM_RESPONSE
    remaining: Final = await _read_dashscope(
        client, url, api_key, page + 1, require_complete=require_complete, expected_paging=paging
    )
    return remaining if isinstance(remaining, DiscoveryFailure) else models + remaining


async def _read_models(
    client: httpx.AsyncClient, endpoint: _CatalogEndpoint, api_key: str, *, require_complete: bool
) -> tuple[DiscoveredModel, ...] | DiscoveryFailure:
    if endpoint.format == "dashscope":
        return await _read_dashscope(client, endpoint.url, api_key, require_complete=require_complete)
    body: Final = await _read_catalog(client, endpoint.url, api_key)
    if isinstance(body, DiscoveryFailure):
        return body
    schema: Final = _CompleteOpenAIModelList if require_complete else _OpenAIModelList
    catalog: Final = schema.model_validate_json(body)
    return tuple(_normalize_openai_model(model) for model in catalog.data)


async def discover_credential_models(
    credential: CredentialItem, client: httpx.AsyncClient, *, require_complete: bool = False
) -> DiscoveredModels | DiscoveryFailure:
    endpoint: Final = _resolve_endpoint(credential)
    if isinstance(endpoint, DiscoveryFailure):
        return endpoint
    api_key: Final = credential.credential_values.get("api_key")
    if not isinstance(api_key, str) or not _API_KEY_PATTERN.fullmatch(api_key) or api_key.startswith("os.environ/"):
        return DiscoveryFailure.INVALID_API_KEY
    try:
        models: Final = await asyncio.wait_for(
            _read_models(client, endpoint, api_key, require_complete=require_complete), timeout=_TOTAL_TIMEOUT_SECONDS
        )
    except (httpx.HTTPError, asyncio.TimeoutError, ValidationError):
        return DiscoveryFailure.UPSTREAM_RESPONSE
    if isinstance(models, DiscoveryFailure):
        return models
    unique_models: Final = tuple({model.id: model for model in models}.values())
    if require_complete and len(unique_models) != len(models):
        return DiscoveryFailure.UPSTREAM_RESPONSE
    return DiscoveredModels(data=unique_models)


def credential_for_catalog_scope(
    credential: CredentialItem, provider: str, api_base: str | None
) -> CredentialItem | DiscoveryFailure | CatalogCredentialFailure:
    saved_provider: Final[object] = credential.credential_info.get("custom_llm_provider")
    if not isinstance(saved_provider, str) or saved_provider.strip().lower() != provider:
        return CatalogCredentialFailure.SCOPE_MISMATCH
    if api_base is None:
        return credential
    saved_host: Final = _configured_host(credential.credential_values)
    if isinstance(saved_host, DiscoveryFailure) or (saved_host is None and provider == "openai_compatible"):
        return CatalogCredentialFailure.SCOPE_MISMATCH
    non_base_values: Final = MappingProxyType(
        {key: value for key, value in credential.credential_values.items() if key not in ("api_base", "base_url")}
    )
    scoped_values: Final = {**non_base_values, "api_base": api_base}  # mutable-ok: CredentialItem expects a dict
    scoped: Final = credential.model_copy(update={"credential_values": scoped_values})
    target: Final = _resolve_endpoint(scoped)
    if isinstance(target, DiscoveryFailure):
        return target
    if saved_host is not None and target != _resolve_endpoint(credential):
        return CatalogCredentialFailure.SCOPE_MISMATCH
    return scoped
