from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final, Literal
from urllib.parse import urlsplit

from pydantic import TypeAdapter, ValidationError

from litellm.types.utils import ModelInfo

from .pricing_runtime import GatewayPricingSettings, PriceScope, model_info_with_catalog_rates, pricing_scope
from .repository import ProviderCatalogRepository
from .types import (
    CatalogCurrency,
    CatalogOffPeakPricing,
    CatalogPricing,
    CatalogTokenRates,
    PricingPreview,
    PricingPreviewModel,
    PricingPreviewRequest,
    PricingPreviewRow,
    PricingPreviewUnitRate,
    TokenAmount,
)

_MAPPING: Final = TypeAdapter(Mapping[str, object])
_AMOUNT: Final = TypeAdapter(TokenAmount)
_MODEL_INFO: Final = TypeAdapter(ModelInfo)
_UNIT_FIELDS: Final[Mapping[str, Literal["image", "second", "character", "page", "query"]]] = MappingProxyType(
    {
        "annotation_cost_per_page": "page",
        "cost_per_second": "second",
        "input_cost_per_audio_per_second": "second",
        "input_cost_per_character": "character",
        "input_cost_per_image": "image",
        "input_cost_per_query": "query",
        "input_cost_per_second": "second",
        "input_cost_per_video_per_second": "second",
        "ocr_cost_per_page": "page",
        "output_cost_per_audio_per_second": "second",
        "output_cost_per_character": "character",
        "output_cost_per_image": "image",
        "output_cost_per_query": "query",
        "output_cost_per_second": "second",
        "output_cost_per_video_per_second": "second",
    }
)
_RATE_FIELDS: Final = tuple(CatalogTokenRates.model_fields) + tuple(_UNIT_FIELDS)


@dataclass(frozen=True, slots=True)
class _FallbackPrice:
    fields: Mapping[str, object]
    off_peak_pricing: CatalogOffPeakPricing | None = None
    source_url: str | None = None


def _mapping(value: object) -> Mapping[str, object]:
    return _MAPPING.validate_python(value) if isinstance(value, Mapping) else MappingProxyType({})


def _price_amount(value: object) -> float | None:
    try:
        return _AMOUNT.validate_python(value)
    except ValidationError:
        return None


def _rate_values(values: Mapping[str, object], names: Sequence[str]) -> Mapping[str, float]:
    amounts: Final = ((key, _price_amount(values.get(key))) for key in names)
    return MappingProxyType({key: amount for key, amount in amounts if amount is not None})


def _off_peak(value: object) -> CatalogOffPeakPricing | None:
    try:
        return CatalogOffPeakPricing.model_validate(value) if value is not None else None
    except ValidationError:
        return None


def _source_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        url: Final = urlsplit(value)
        if url.scheme in ("https", "http") and url.hostname and not (url.username or url.password or url.query):
            return value
    except ValueError:
        return None
    return None


def _verified_ledger_rates(ledger_row: Mapping[str, object], registered: Mapping[str, object]) -> Mapping[str, float]:
    declared: Final = _rate_values(ledger_row, _RATE_FIELDS)
    actual: Final = _rate_values(registered, _RATE_FIELDS)
    return MappingProxyType({name: amount for name, amount in declared.items() if actual.get(name) == amount})


def _ledger_fallback(
    ledger: Mapping[str, object], alias: str, deployment_id: str | None, cost_map: Mapping[str, object]
) -> _FallbackPrice | None:
    price: Final = _mapping(_mapping(ledger.get("models")).get(alias))
    if deployment_id is None or not price:
        return None
    registered: Final = _mapping(cost_map.get(deployment_id))
    fields: Final = _verified_ledger_rates(price, registered)
    off_peak: Final = _off_peak(price.get("off_peak_pricing"))
    verified_off_peak: Final = off_peak if off_peak == _off_peak(registered.get("off_peak_pricing")) else None
    source: Final = _mapping(ledger.get("model_sources")).get(alias) or ledger.get("source")
    return _FallbackPrice(fields, verified_off_peak, _source_url(source))


def _deployment_id(
    scope: PriceScope, deployments: Sequence[Mapping[str, object]], alias: str
) -> str | None:
    exact: Final = tuple(entry for entry in deployments if entry.get("model_name") == alias)
    if len(exact) != 1:
        return None
    params: Final = _mapping(exact[0].get("litellm_params"))
    if pricing_scope(params) != scope:
        return None
    deployment_id: Final = _mapping(exact[0].get("model_info")).get("id")
    return deployment_id if isinstance(deployment_id, str) else None


def _stock_fallback(scope: PriceScope, deployment_id: str | None, cost_map: Mapping[str, object]) -> _FallbackPrice:
    registered: Final = _mapping(cost_map.get(deployment_id)) if deployment_id is not None else MappingProxyType({})
    rates: Final = _rate_values(registered, _RATE_FIELDS)
    if rates or scope.api_base is not None:
        return _FallbackPrice(rates, _off_peak(registered.get("off_peak_pricing")))
    qualified: Final = _mapping(cost_map.get(f"{scope.provider}/{scope.model_id}"))
    native: Final = _mapping(cost_map.get(scope.model_id))
    published: Final = qualified or native
    if published.get("litellm_provider") != scope.provider:
        return _FallbackPrice(MappingProxyType({}))
    return _FallbackPrice(_rate_values(published, _RATE_FIELDS), _off_peak(published.get("off_peak_pricing")))


def _fallback_price(
    scope: PriceScope,
    alias: str,
    settings: GatewayPricingSettings,
    get_deployments: Callable[[str], Sequence[Mapping[str, object]]],
    cost_map: Mapping[str, object],
) -> _FallbackPrice | None:
    deployments: Final = get_deployments(alias)
    deployment_id: Final = _deployment_id(scope, deployments, alias)
    if settings.ledger is not None:
        return _ledger_fallback(settings.ledger, alias, deployment_id, cost_map)
    if deployments and deployment_id is None:
        return None
    return _stock_fallback(scope, deployment_id, cost_map)


def _priced_row(
    item: PricingPreviewModel,
    scope: PriceScope,
    currency: CatalogCurrency,
    catalog: CatalogPricing | None,
    fallback: _FallbackPrice | None,
) -> PricingPreviewRow:
    fields: Final = fallback.fields if fallback is not None else MappingProxyType({})
    off_peak: Final = fallback.off_peak_pricing if fallback is not None else None
    base: Final = _MODEL_INFO.validate_python(
        {
            **fields,
            "key": f"{scope.provider}/{scope.model_id}",
            "litellm_provider": scope.provider,
            "mode": "chat",
            "max_tokens": None,
            "max_input_tokens": None,
            "max_output_tokens": None,
            "input_cost_per_token": fields.get("input_cost_per_token"),
            "output_cost_per_token": fields.get("output_cost_per_token"),
            "supported_openai_params": None,
            "off_peak_pricing": off_peak.model_dump(exclude_none=True) if off_peak is not None else None,
        }
    )
    effective: Final = model_info_with_catalog_rates(base, scope, catalog.rates) if catalog else base
    token_values: Final = _rate_values(effective, tuple(CatalogTokenRates.model_fields))
    other_values: Final = _rate_values(effective, tuple(_UNIT_FIELDS))
    unit_rates: Final = tuple(
        PricingPreviewUnitRate(field=key, unit=_UNIT_FIELDS[key], amount=amount) for key, amount in other_values.items()
    )
    effective_off_peak: Final = (
        catalog.off_peak_pricing
        if catalog and catalog.off_peak_pricing is not None
        else _off_peak(effective.get("off_peak_pricing"))
    )
    if not (token_values or unit_rates or effective_off_peak):
        return PricingPreviewRow(model=item.model, model_name=item.model_name, source="unavailable")
    inherited: Final = (
        tuple(key for key in token_values if getattr(catalog.rates, key) is None) + tuple(other_values)
        if catalog else ()
    )
    fallback_fields: Final = (
        (*inherited, "off_peak_pricing")
        if catalog and catalog.off_peak_pricing is None and effective_off_peak
        else inherited
    )
    return PricingPreviewRow(
        model=item.model,
        model_name=item.model_name,
        source="provider_catalog" if catalog else "gateway_fallback",
        currency=currency,
        rates=CatalogTokenRates.model_validate(token_values) if token_values else None,
        off_peak_pricing=effective_off_peak,
        off_peak_holidays=catalog.off_peak_holidays if catalog else (),
        source_url=catalog.source_url if catalog else fallback.source_url if fallback else None,
        fallback_fields=fallback_fields,
        unit_rates=unit_rates,
    )


@dataclass(frozen=True, slots=True)
class _PreviewScope:
    item: PricingPreviewModel
    scope: PriceScope | None


def _item_scope(request: PricingPreviewRequest, item: PricingPreviewModel) -> _PreviewScope:
    scope: Final = pricing_scope(
        {
            "model": item.model,
            "custom_llm_provider": request.provider,
            "api_base": request.api_base,
            "litellm_credential_name": request.credential_name,
        }
    )
    return _PreviewScope(item, scope if scope is not None and scope.provider == request.provider else None)


def _preview_row(
    candidate: _PreviewScope,
    prices: Mapping[str, CatalogPricing],
    settings: GatewayPricingSettings,
    get_deployments: Callable[[str], Sequence[Mapping[str, object]]],
    cost_map: Mapping[str, object],
) -> PricingPreviewRow:
    item: Final = candidate.item
    scope: Final = candidate.scope
    if scope is None or settings.currency is None:
        return PricingPreviewRow(model=item.model, model_name=item.model_name, source="unavailable")
    price: Final = prices.get(scope.model_id)
    fallback: Final = _fallback_price(scope, item.model_name or scope.model_id, settings, get_deployments, cost_map)
    return _priced_row(item, scope, settings.currency, price, fallback)


async def preview_pricing(
    request: PricingPreviewRequest,
    repository: ProviderCatalogRepository,
    settings: GatewayPricingSettings,
    get_deployments: Callable[[str], Sequence[Mapping[str, object]]],
    cost_map: Mapping[str, object],
) -> PricingPreview:
    candidates: Final = tuple(_item_scope(request, item) for item in request.models)
    scope_ids: Final = tuple(dict.fromkeys(item.scope.model_id for item in candidates if item.scope is not None))
    prices: Final = (
        await repository.resolve_prices(
            request.provider, scope_ids, request.api_base, request.credential_name, settings.currency
        )
        if settings.currency is not None and scope_ids
        else MappingProxyType({})
    )
    return PricingPreview(
        data=tuple(_preview_row(item, prices, settings, get_deployments, cost_map) for item in candidates)
    )
