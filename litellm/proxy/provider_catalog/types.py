from datetime import date, datetime
from typing import Annotated, Final, Literal, Self
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    HttpUrl,
    JsonValue,
    StringConstraints,
    TypeAdapter,
    field_validator,
    model_validator,
)

from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModel, Modalities, ModelId, ModelName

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
CatalogCurrency = Literal["CNY", "USD"]
TokenAmount = Annotated[float, Field(ge=0, allow_inf_nan=False, strict=True)]
UtcWindow = Annotated[
    str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]-(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
]
UtcWindows = UtcWindow | Annotated[tuple[UtcWindow, ...], Field(min_length=1)]
IsoWeekday = Annotated[int, Field(ge=1, le=7, strict=True)]
_PRICE_SOURCE_URL: Final = TypeAdapter(HttpUrl)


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


class _BaseTokenRates(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    input_cost_per_token: TokenAmount | None = None
    output_cost_per_token: TokenAmount | None = None
    cache_read_input_token_cost: TokenAmount | None = None
    cache_creation_input_token_cost: TokenAmount | None = None
    output_cost_per_reasoning_token: TokenAmount | None = None


class CatalogTokenRates(_BaseTokenRates):
    input_cost_per_token_priority: TokenAmount | None = None
    output_cost_per_token_priority: TokenAmount | None = None
    cache_read_input_token_cost_priority: TokenAmount | None = None
    cache_creation_input_token_cost_priority: TokenAmount | None = None
    input_cost_per_token_above_512k_tokens: TokenAmount | None = None
    output_cost_per_token_above_512k_tokens: TokenAmount | None = None
    cache_read_input_token_cost_above_512k_tokens: TokenAmount | None = None
    cache_creation_input_token_cost_above_512k_tokens: TokenAmount | None = None
    input_cost_per_token_above_512k_tokens_priority: TokenAmount | None = None
    output_cost_per_token_above_512k_tokens_priority: TokenAmount | None = None
    cache_read_input_token_cost_above_512k_tokens_priority: TokenAmount | None = None
    cache_creation_input_token_cost_above_512k_tokens_priority: TokenAmount | None = None

    @model_validator(mode="after")
    def require_price(self) -> Self:
        if all(getattr(self, field) is None for field in CatalogTokenRates.model_fields):
            raise ValueError("At least one token price is required")
        return self


class CatalogOffPeakWindow(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    hours_utc: UtcWindows
    weekdays: Annotated[tuple[IsoWeekday, ...], Field(min_length=1, max_length=7)] | None = None


class CatalogOffPeakPricing(_BaseTokenRates):
    hours_utc: UtcWindows | None = None
    windows: Annotated[tuple[CatalogOffPeakWindow, ...], Field(min_length=1)] | None = None
    weekday_timezone: str | None = None

    @field_validator("weekday_timezone")
    @classmethod
    def validate_timezone(cls, value: str | None) -> str | None:
        if value is not None:
            try:
                ZoneInfo(value)
            except (ValueError, ZoneInfoNotFoundError):
                raise ValueError("Use an IANA time zone for pricing weekdays") from None
        return value

    @model_validator(mode="after")
    def require_schedule_and_price(self) -> Self:
        if self.hours_utc is None and self.windows is None:
            raise ValueError("At least one off-peak pricing window is required")
        if all(getattr(self, field) is None for field in _BaseTokenRates.model_fields):
            raise ValueError("At least one off-peak token price is required")
        return self


class CatalogPricing(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    currency: CatalogCurrency
    source_url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2048)]
    verified_on: date
    rates: CatalogTokenRates
    off_peak_pricing: CatalogOffPeakPricing | None = None
    off_peak_holidays: tuple[date, ...] = ()

    @field_validator("source_url")
    @classmethod
    def validate_source_url(cls, value: str) -> str:
        source: Final = _PRICE_SOURCE_URL.validate_python(value)
        if source.username is not None or source.password is not None:
            raise ValueError("The pricing source URL must not contain credentials")
        return value

    @model_validator(mode="after")
    def require_holiday_schedule(self) -> Self:
        if self.off_peak_holidays and self.off_peak_pricing is None:
            raise ValueError("Off-peak holidays require an off-peak pricing schedule")
        return self


class PricingPreviewModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    model: ModelId
    model_name: ModelName | None = None


class PricingPreviewRequest(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    provider: ProviderSlug
    api_base: ApiBase | None = None
    credential_name: CredentialName | None = None
    models: Annotated[tuple[PricingPreviewModel, ...], Field(min_length=1, max_length=100)]


class PricingPreviewUnitRate(BaseModel):
    model_config = ConfigDict(frozen=True)

    field: str
    unit: Literal["image", "second", "character", "page", "query"]
    amount: TokenAmount


class PricingPreviewRow(PricingPreviewModel):
    source: Literal["provider_catalog", "gateway_fallback", "unavailable"]
    currency: CatalogCurrency | None = None
    rates: CatalogTokenRates | None = None
    off_peak_pricing: CatalogOffPeakPricing | None = None
    off_peak_holidays: tuple[date, ...] = ()
    source_url: str | None = None
    fallback_fields: tuple[str, ...] = ()
    unit_rates: tuple[PricingPreviewUnitRate, ...] = ()


class PricingPreview(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[PricingPreviewRow, ...]


class CatalogModelFields(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: ModelName | None = None
    input_modalities: Modalities | None = None
    output_modalities: Modalities | None = None
    mode: ModelMode | None = None
    capabilities: dict[str, bool] = Field(default_factory=dict)
    parameters: dict[str, JsonValue] = Field(default_factory=dict)
    pricing: CatalogPricing | None = None


class CatalogModelWrite(CatalogModelFields):
    model_config = ConfigDict(frozen=True, extra="forbid")

    version: Version = 0


class CatalogModel(DiscoveredModel):
    mode: ModelMode | None = None
    capabilities: dict[str, bool] = Field(default_factory=dict)
    parameters: dict[str, JsonValue] = Field(default_factory=dict)
    pricing: CatalogPricing | None = None
    upstream_present: bool | None = None
    version: Version


class CatalogModels(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[CatalogModel, ...]
