from datetime import datetime
from typing import Annotated, Final
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, JsonValue, StringConstraints

from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModel, Modalities, ModelName

ProviderId = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$")]
ProviderSlug = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,63}$")]
CredentialName = Annotated[str, StringConstraints(min_length=1, max_length=1024)]
Version = Annotated[int, Field(ge=0, strict=True)]
SyncInterval = Annotated[int, Field(ge=1, le=525600, strict=True)]
ModelMode = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,63}$")]


def _normalize_api_base(value: object) -> object:
    if not isinstance(value, str):
        return value
    trimmed: Final = value.strip().rstrip("/")
    try:
        parts: Final = urlsplit(trimmed)
        port: Final = parts.port
    except ValueError:
        raise ValueError("API Base must be a valid HTTP or HTTPS URL") from None
    if (
        parts.scheme not in ("http", "https")
        or parts.hostname is None
        or parts.username is not None
        or parts.query
        or parts.fragment
        or any(char.isspace() for char in trimmed)
        or port == 0
    ):
        raise ValueError("API Base must be an HTTP or HTTPS URL without credentials, a query, or a fragment")
    return parts._replace(netloc=parts.netloc.lower()).geturl()


ApiBase = Annotated[str, StringConstraints(max_length=2048), BeforeValidator(_normalize_api_base)]


class ProviderWrite(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    provider: ProviderSlug
    name: ModelName
    api_base: ApiBase | None = None
    credential_name: CredentialName | None = None
    sync_interval_minutes: SyncInterval | None = None
    version: Version = 0


class ProviderProfile(ProviderWrite):
    id: ProviderId
    next_sync_at: datetime | None = None


class ProviderProfiles(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[ProviderProfile, ...]


class CatalogModelFields(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: ModelName | None = None
    input_modalities: Modalities | None = None
    output_modalities: Modalities | None = None
    mode: ModelMode | None = None
    capabilities: dict[str, bool] = Field(default_factory=dict)
    parameters: dict[str, JsonValue] = Field(default_factory=dict)


class CatalogModelWrite(CatalogModelFields):
    model_config = ConfigDict(frozen=True, extra="forbid")

    version: Version = 0


class CatalogModel(DiscoveredModel):
    mode: ModelMode | None = None
    capabilities: dict[str, bool] = Field(default_factory=dict)
    parameters: dict[str, JsonValue] = Field(default_factory=dict)
    upstream_present: bool | None = None
    version: Version


class CatalogModels(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[CatalogModel, ...]
