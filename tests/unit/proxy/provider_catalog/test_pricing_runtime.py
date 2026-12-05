from datetime import date, datetime, timezone
from typing import Final, cast
from unittest import TestCase

from litellm.litellm_core_utils.llm_cost_calc.utils import generic_cost_per_token
from litellm.proxy.provider_catalog.pricing_runtime import _PriceScope, _model_info_with_catalog_pricing
from litellm.proxy.provider_catalog.types import CatalogOffPeakPricing, CatalogPricing, CatalogTokenRates
from litellm.types.utils import ModelInfo, PromptTokensDetailsWrapper, Usage

_FALLBACK: Final[ModelInfo] = {
    "key": "deepseek/test-pricing",
    "max_tokens": None,
    "max_input_tokens": None,
    "max_output_tokens": None,
    "mode": "chat",
    "litellm_provider": "deepseek",
    "supported_openai_params": None,
    "input_cost_per_token": 8e-6,
    "output_cost_per_token": 4e-6,
}
_USAGE: Final = Usage(prompt_tokens=1000, completion_tokens=500, total_tokens=1500)
_SCOPE: Final = _PriceScope("deepseek", "test-pricing", None, None)


def _cost(pricing: CatalogPricing, when: datetime, base: ModelInfo = _FALLBACK) -> float:
    effective: Final = _model_info_with_catalog_pricing(base, _SCOPE, pricing, when)
    return sum(
        generic_cost_per_token(
            model="test-pricing", usage=_USAGE, custom_llm_provider="deepseek", model_info=effective, current_time=when
        )
    )


class TestCatalogPricing(TestCase):
    def test_catalog_rates_take_priority_and_keep_the_unconfigured_output_price(self) -> None:
        pricing: Final = CatalogPricing(
            currency="CNY",
            source_url="https://example.com/pricing",
            verified_on=date(2026, 1, 1),
            rates=CatalogTokenRates(input_cost_per_token=2e-6),
        )
        deployment_base: Final = cast("ModelInfo", {**_FALLBACK, "litellm_provider": None, "mode": None, "key": None})
        self.assertAlmostEqual(_cost(pricing, datetime(2026, 1, 6, 2, tzinfo=timezone.utc), deployment_base), 0.004)

    def test_catalog_holiday_uses_off_peak_price_during_normal_peak_hours(self) -> None:
        holiday: Final = date(2026, 1, 6)
        pricing: Final = CatalogPricing(
            currency="CNY",
            source_url="https://example.com/pricing",
            verified_on=date(2026, 1, 1),
            rates=CatalogTokenRates(input_cost_per_token=2e-6, output_cost_per_token=4e-6),
            off_peak_pricing=CatalogOffPeakPricing(
                hours_utc=("04:00-06:00", "10:00-01:00"),
                weekday_timezone="Asia/Shanghai",
                input_cost_per_token=1e-6,
                output_cost_per_token=2e-6,
            ),
            off_peak_holidays=(holiday,),
        )
        self.assertAlmostEqual(_cost(pricing, datetime(2026, 1, 6, 2, tzinfo=timezone.utc)), 0.002)
        self.assertAlmostEqual(_cost(pricing, datetime(2026, 1, 7, 2, tzinfo=timezone.utc)), 0.004)

    def test_catalog_priority_long_context_includes_cached_token_rate(self) -> None:
        pricing: Final = CatalogPricing(
            currency="CNY",
            source_url="https://example.com/pricing",
            verified_on=date(2026, 1, 1),
            rates=CatalogTokenRates(
                input_cost_per_token=2e-6,
                output_cost_per_token=4e-6,
                input_cost_per_token_priority=3e-6,
                output_cost_per_token_priority=5e-6,
                input_cost_per_token_above_512k_tokens_priority=6e-6,
                output_cost_per_token_above_512k_tokens_priority=7e-6,
                cache_read_input_token_cost_above_512k_tokens_priority=8e-7,
            ),
        )
        usage: Final = Usage(
            prompt_tokens=513000,
            completion_tokens=500,
            total_tokens=513500,
            prompt_tokens_details=PromptTokensDetailsWrapper(cached_tokens=1000),
        )
        when: Final = datetime(2026, 1, 6, 2, tzinfo=timezone.utc)
        scope: Final = _PriceScope("minimax", "test-pricing", None, None)
        effective: Final = _model_info_with_catalog_pricing(_FALLBACK, scope, pricing, when)
        input_cost, output_cost = generic_cost_per_token(
            model=scope.model_id,
            custom_llm_provider=scope.provider,
            usage=usage,
            service_tier="priority",
            model_info=effective,
            current_time=when,
        )
        self.assertAlmostEqual(input_cost, 512000 * 6e-6 + 1000 * 8e-7)
        self.assertAlmostEqual(output_cost, 500 * 7e-6)
