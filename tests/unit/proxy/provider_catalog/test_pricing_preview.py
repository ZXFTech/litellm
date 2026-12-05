from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Final

from litellm.proxy.provider_catalog.pricing_preview import preview_pricing
from litellm.proxy.provider_catalog.pricing_runtime import GatewayPricingSettings
from litellm.proxy.provider_catalog.repository import ProviderCatalogRepository
from litellm.proxy.provider_catalog.types import PricingPreviewModel, PricingPreviewRequest, PricingPreviewUnitRate


@dataclass(frozen=True, slots=True)
class _Database:
    rows: Sequence[Mapping[str, object]] = ()

    async def query_raw(self, query: str, *parameters: object) -> Sequence[Mapping[str, object]]:
        return self.rows


async def test_preview_keeps_zero_and_identifies_a_fallback_rate_used_by_a_catalog_price() -> None:
    model: Final = "sample-model"
    alias: Final = "public-model"
    price: Final = {
        "currency": "CNY",
        "source_url": "https://example.test/pricing",
        "verified_on": "2026-01-01",
        "rates": {"input_cost_per_token": 0},
    }
    stored: Final = {
        "input_cost_per_token": 4e-6,
        "output_cost_per_token": 2e-6,
        "input_cost_per_token_priority": 8e-6,
    }
    deployment: Final = {
        "model_name": alias,
        "model_info": {"id": "registered"},
        "litellm_params": {"model": model, "custom_llm_provider": "minimax", "litellm_credential_name": "named"},
    }
    preview: Final = await preview_pricing(
        PricingPreviewRequest(
            provider="minimax",
            credential_name="named",
            models=(PricingPreviewModel(model=f"minimax/{model}", model_name=alias),),
        ),
        ProviderCatalogRepository(_Database(({"model_id": model, "pricing": price},))),
        GatewayPricingSettings("CNY", {"models": {alias: {**stored, "deployment_id": "registered"}}}),
        lambda _: (deployment,),
        {"registered": stored},
    )

    row: Final = preview.data[0]
    assert (row.model, row.model_name) == (f"minimax/{model}", alias)
    assert (row.source, row.currency) == ("provider_catalog", "CNY")
    assert row.rates is not None
    assert row.rates.model_dump(exclude_none=True) == {"input_cost_per_token": 0, "output_cost_per_token": 2e-6}
    assert row.fallback_fields == ("output_cost_per_token",)


async def test_preview_checks_current_deployment_credential_and_rate_before_showing_cny_fallback() -> None:
    request: Final = PricingPreviewRequest(provider="minimax", models=(PricingPreviewModel(model="sample-model"),))
    price: Final = {"output_cost_per_token": 2e-6}
    deployment: Final = {
        "model_name": "sample-model",
        "model_info": {"id": "registered"},
        "litellm_params": {
            "model": "sample-model",
            "custom_llm_provider": "minimax",
            "litellm_credential_name": "named",
        },
    }
    ledger: Final = GatewayPricingSettings(
        "CNY", {"models": {"sample-model": {**price, "deployment_id": "previous-deployment"}}}
    )
    hidden: Final = await preview_pricing(
        request, ProviderCatalogRepository(_Database()), ledger, lambda _: (deployment,), {"registered": price}
    )
    scoped: Final = request.model_copy(update={"credential_name": "named"})
    matched: Final = await preview_pricing(
        scoped, ProviderCatalogRepository(_Database()), ledger, lambda _: (deployment,), {"registered": price}
    )
    outdated: Final = await preview_pricing(
        scoped,
        ProviderCatalogRepository(_Database()),
        ledger,
        lambda _: (deployment,),
        {"registered": {"output_cost_per_token": 5e-6}},
    )

    assert [(row.source, row.currency, row.rates) for row in hidden.data + outdated.data] == [
        ("unavailable", None, None), ("unavailable", None, None)
    ]
    row: Final = matched.data[0]
    assert (row.source, row.currency) == ("gateway_fallback", "CNY")
    assert row.rates is not None
    assert row.rates.model_dump(exclude_none=True) == price


async def test_preview_shows_fallback_image_units_without_inventing_token_rates() -> None:
    request: Final = PricingPreviewRequest(provider="openai", models=(PricingPreviewModel(model="sample-image"),))
    preview: Final = await preview_pricing(
        request,
        ProviderCatalogRepository(_Database()),
        GatewayPricingSettings("USD", None),
        lambda _: (),
        {"openai/sample-image": {"litellm_provider": "openai", "output_cost_per_image": 0.012}},
    )

    row: Final = preview.data[0]
    assert (row.source, row.currency, row.rates) == ("gateway_fallback", "USD", None)
    assert row.unit_rates == (PricingPreviewUnitRate(field="output_cost_per_image", unit="image", amount=0.012),)


async def test_preview_preserves_ocr_page_and_duration_fallback_units() -> None:
    request: Final = PricingPreviewRequest(
        provider="openai",
        models=(PricingPreviewModel(model="sample-document"), PricingPreviewModel(model="sample-video")),
    )
    preview: Final = await preview_pricing(
        request,
        ProviderCatalogRepository(_Database()),
        GatewayPricingSettings("USD", None),
        lambda _: (),
        {
            "openai/sample-document": {
                "litellm_provider": "openai",
                "ocr_cost_per_page": 0.012,
                "annotation_cost_per_page": 0,
            },
            "openai/sample-video": {
                "litellm_provider": "openai",
                "cost_per_second": 0.023,
                "input_cost_per_video_per_second": 0.034,
            },
        },
    )

    document, video = preview.data
    assert {(row.source, row.currency, row.rates) for row in preview.data} == {("gateway_fallback", "USD", None)}
    assert set(document.unit_rates) == {
        PricingPreviewUnitRate(field="annotation_cost_per_page", unit="page", amount=0),
        PricingPreviewUnitRate(field="ocr_cost_per_page", unit="page", amount=0.012),
    }
    assert set(video.unit_rates) == {
        PricingPreviewUnitRate(field="cost_per_second", unit="second", amount=0.023),
        PricingPreviewUnitRate(field="input_cost_per_video_per_second", unit="second", amount=0.034),
    }
