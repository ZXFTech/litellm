import json
from collections.abc import Mapping, MutableMapping
from dataclasses import dataclass
from datetime import datetime
from functools import cache
from pathlib import Path
from typing import Final
from zoneinfo import ZoneInfo

from pydantic import TypeAdapter, ValidationError

import litellm
from litellm._internal_context import current_billing_time
from litellm._logging import verbose_proxy_logger
from litellm.litellm_core_utils.credential_accessor import CredentialAccessor
from litellm.litellm_core_utils.litellm_logging import deployment_pricing_model_info
from litellm.types.utils import ModelInfo, OffPeakPricing
from litellm.utils import model_info_with_pricing_overrides

from .repository import ProviderCatalogRepository
from .types import ApiBase, CatalogCurrency, CatalogPricing, CatalogTokenRates

_MAPPING: Final = TypeAdapter(Mapping[str, object])
_API_BASE: Final = TypeAdapter(ApiBase)
_MODEL_INFO: Final = TypeAdapter(ModelInfo)
_OFF_PEAK: Final = TypeAdapter(OffPeakPricing)
_TOKEN_CALLS: Final = frozenset(
    {
        "acompletion",
        "atext_completion",
        "aembedding",
        "aanthropic_messages",
        "anthropic_messages",
        "aresponses",
        "agenerate_content",
        "agenerate_content_stream",
    }
)


@dataclass(frozen=True, slots=True)
class PriceScope:
    provider: str
    model_id: str
    api_base: str | None
    credential_name: str | None


@dataclass(frozen=True, slots=True)
class GatewayPricingSettings:
    currency: CatalogCurrency | None
    ledger: Mapping[str, object] | None


def _mapping(value: object) -> Mapping[str, object]:
    return _MAPPING.validate_python(value) if isinstance(value, Mapping) else {}


def _text(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


def pricing_scope(params: Mapping[str, object]) -> PriceScope | None:
    model: Final = _text(params.get("model"))
    if model is None:
        return None
    provider: Final = _text(params.get("custom_llm_provider"))
    api_base: Final = _text(params.get("api_base"))
    try:
        native_model, resolved_provider, _, _ = litellm.get_llm_provider(
            model=model, custom_llm_provider=provider, api_base=api_base
        )
        normalized_base: Final = _API_BASE.validate_python(api_base) if api_base else None
    except (litellm.BadRequestError, ValidationError):
        return None
    return PriceScope(resolved_provider, native_model, normalized_base, _text(params.get("litellm_credential_name")))


@cache
def gateway_pricing_settings() -> GatewayPricingSettings:
    try:
        document: Final = _mapping(json.loads(Path("/app/pricing.json").read_text(encoding="utf-8")))
    except FileNotFoundError:
        return GatewayPricingSettings("USD", None)
    except (OSError, ValueError):
        verbose_proxy_logger.warning("Could not determine the gateway currency for provider catalog pricing")
        return GatewayPricingSettings(None, None)
    currency: Final = document.get("currency")
    if currency == "CNY":
        return GatewayPricingSettings("CNY", document)
    if currency == "USD":
        return GatewayPricingSettings("USD", document)
    return GatewayPricingSettings(None, None)


async def _price(repository: ProviderCatalogRepository, scope: PriceScope, currency: str) -> CatalogPricing | None:
    try:
        return await repository.resolve_pricing(
            scope.provider, scope.model_id, scope.api_base, scope.credential_name, currency
        )
    except Exception as error:  # noqa: BLE001  # an unavailable catalog must preserve billing fallback
        verbose_proxy_logger.warning("Provider catalog pricing lookup failed with %s", type(error).__name__)
        return None


def model_info_with_catalog_rates(base: ModelInfo, scope: PriceScope, rates: CatalogTokenRates) -> ModelInfo:
    normalized: Final[ModelInfo] = {
        **base,
        "key": base.get("key") or f"{scope.provider}/{scope.model_id}",
        "litellm_provider": scope.provider,
        "mode": base.get("mode") or "chat",
    }
    rate_fields: Final = _mapping(rates.model_dump(exclude_none=True))
    return model_info_with_pricing_overrides(normalized, rate_fields)


def _model_info_with_catalog_pricing(
    base: ModelInfo, scope: PriceScope, pricing: CatalogPricing, moment: datetime
) -> ModelInfo:
    standard: Final = model_info_with_catalog_rates(base, scope, pricing.rates)
    off_peak: Final = pricing.off_peak_pricing
    if off_peak is None:
        return standard
    schedule: Final = _mapping(off_peak.model_dump(exclude_none=True))
    calendar: Final = ZoneInfo(off_peak.weekday_timezone or "UTC")
    is_holiday: Final = moment.astimezone(calendar).date() in pricing.off_peak_holidays
    schedule_for_day: Final = {**schedule, "hours_utc": "00:00-00:00"} if is_holiday else schedule
    return {**standard, "off_peak_pricing": _OFF_PEAK.validate_python(schedule_for_day)}


def _base_info(scope: PriceScope, deployment_id: str) -> ModelInfo:
    qualified: Final = f"{scope.provider}/{scope.model_id}"
    deployment: Final = deployment_pricing_model_info(deployment_id, qualified)
    if deployment is not None:
        return deployment
    try:
        return litellm.get_model_info(model=scope.model_id, custom_llm_provider=scope.provider)
    except Exception:  # noqa: BLE001  # some managed catalog entries are absent from the built-in cost map
        return _MODEL_INFO.validate_python(
            {
                "key": qualified,
                "max_tokens": None,
                "max_input_tokens": None,
                "max_output_tokens": None,
                "input_cost_per_token": None,
                "output_cost_per_token": None,
                "litellm_provider": scope.provider,
                "mode": "chat",
                "supported_openai_params": None,
            }
        )


def _routed_metadata(
    kwargs: Mapping[str, object], deployment_id: str
) -> tuple[str, Mapping[str, object]] | None:
    for key in ("litellm_metadata", "metadata"):
        fields = _mapping(kwargs.get(key))
        if (
            fields.get("deployment") == kwargs.get("model")
            and _mapping(fields.get("model_info")).get("id") == deployment_id
        ):
            return key, fields
    return None


def _uses_configured_scope(kwargs: Mapping[str, object], scope: PriceScope) -> bool:
    provider: Final = _text(kwargs.get("custom_llm_provider"))
    if provider is not None and provider != scope.provider:
        return False
    credential: Final = _text(kwargs.get("litellm_credential_name"))
    if credential is not None and credential != scope.credential_name:
        return False
    effective: Final = _text(kwargs.get("api_base"))
    if effective is None:
        return True
    values: Final = CredentialAccessor.get_credential_values(scope.credential_name) if scope.credential_name else {}
    trusted: Final = scope.api_base or _text(values.get("api_base"))
    if trusted is None:
        return False
    try:
        return _API_BASE.validate_python(effective) == _API_BASE.validate_python(trusted)
    except ValidationError:
        return False


def _record_pricing_source(
    kwargs: MutableMapping[str, object],  # mutable-ok: replace metadata only on the current SDK attempt
    route: tuple[str, Mapping[str, object]],
    pricing: CatalogPricing,
) -> None:
    key, fields = route
    kwargs[key] = {
        **fields,
        "spend_logs_metadata": {
            **_mapping(fields.get("spend_logs_metadata")),
            "billing_currency": pricing.currency,
            "pricing_source": pricing.source_url,
            "pricing_version": pricing.verified_on.isoformat(),
        },
    }


async def resolve_request_catalog_pricing(
    kwargs: MutableMapping[str, object],  # mutable-ok: the SDK call owns its keyword arguments
    call_type: str | None,
) -> ModelInfo | None:
    if call_type not in _TOKEN_CALLS:
        return None
    deployment_id: Final = _text(_mapping(kwargs.get("model_info")).get("id"))
    if deployment_id is None:
        return None
    route: Final = _routed_metadata(kwargs, deployment_id)
    if route is None:
        return None

    from litellm.proxy.proxy_server import llm_router

    from .endpoints import get_catalog_repository

    if llm_router is None:
        return None
    deployment: Final = llm_router.get_deployment(model_id=deployment_id)
    if deployment is None or deployment.litellm_params.model != kwargs.get("model"):
        return None
    params: Final = deployment.litellm_params
    scope: Final = pricing_scope(
        {
            "model": params.model,
            "custom_llm_provider": params.custom_llm_provider,
            "litellm_credential_name": params.litellm_credential_name,
            "api_base": params.api_base,
        }
    )
    currency: Final = gateway_pricing_settings().currency
    repository: Final = get_catalog_repository()
    if scope is None or currency is None or repository is None or not _uses_configured_scope(kwargs, scope):
        return None
    pricing: Final = await _price(repository, scope, currency)
    if pricing is None:
        return None
    try:
        info: Final = _model_info_with_catalog_pricing(
            _base_info(scope, deployment_id), scope, pricing, current_billing_time()
        )
    except ValidationError as error:
        verbose_proxy_logger.warning("Provider catalog pricing conversion failed with %s", type(error).__name__)
        return None
    _record_pricing_source(kwargs, route, pricing)
    return info


async def gateway_model_has_catalog_pricing(model: str, currency: str) -> bool:
    from litellm.proxy.proxy_server import llm_router

    from .endpoints import get_catalog_repository

    repository: Final = get_catalog_repository()
    if llm_router is None or repository is None:
        return False
    try:
        listed: Final = llm_router.get_model_list(model_name=model) or ()
        exact: Final = tuple(
            _mapping(entry.get("litellm_params")) for entry in listed if entry.get("model_name") == model
        )
        if not exact:
            return False
        for params in exact:
            scope = pricing_scope(params)
            if scope is None:
                return False
            pricing = await _price(repository, scope, currency)
            if (
                pricing is None
                or pricing.rates.input_cost_per_token is None
                or pricing.rates.output_cost_per_token is None
            ):
                return False
        return True
    except Exception as error:  # noqa: BLE001  # never bypass the gateway's fallback admission on a lookup error
        verbose_proxy_logger.warning(
            "Provider catalog model admission could not resolve pricing: %s", type(error).__name__
        )
        return False
