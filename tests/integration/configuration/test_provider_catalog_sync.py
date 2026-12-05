from datetime import date
from typing import Final
from uuid import uuid4

from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModel
from litellm.proxy.provider_catalog.repository import ProviderCatalogRepository
from litellm.proxy.provider_catalog.sync_repository import SyncClaim, SyncRepository
from litellm.proxy.provider_catalog.types import CatalogModelWrite, CatalogPricing, CatalogTokenRates, ProviderWrite
from tests.integration._support.database import read_rows, write_rows
from tests.integration._support.prisma_clients import connected_proxy_prisma


async def test_successful_sync_marks_an_unreturned_manual_model_as_not_listed() -> None:
    profile_id: Final = f"provider-catalog-test-{uuid4().hex}"
    lease_token: Final = uuid4().hex
    write_rows(
        'INSERT INTO "LiteLLM_ProviderCatalog" (id, provider, name, credential_name) VALUES (%s, %s, %s, %s)',
        (profile_id, "deepseek", "Test catalog", "test-credential"),
    )
    try:
        write_rows(
            'INSERT INTO "LiteLLM_ProviderCatalogModel" (provider_id, model_id, manual_data, version) '
            'VALUES (%s, %s, %s::jsonb, 1)',
            (profile_id, "curated", '{"name":"Curated model"}'),
        )
        write_rows(
            'INSERT INTO "LiteLLM_ProviderCatalogSyncRun" '
            "(id, provider_id, trigger, status, lease_token, lease_expires_at) "
            "VALUES (%s, %s, 'manual', 'running', %s, now() + interval '5 minutes')",
            (profile_id, profile_id, lease_token),
        )
        claim: Final = SyncClaim(
            id=profile_id,
            provider_id=profile_id,
            lease_token=lease_token,
            provider="deepseek",
            api_base=None,
            credential_name="test-credential",
            version=1,
        )
        async with connected_proxy_prisma() as prisma:
            repository: Final = SyncRepository.from_prisma(prisma)
            listed: Final = DiscoveredModel(
                id="listed", name="Listed model", input_modalities=None, output_modalities=None
            )
            await repository.publish(claim, (listed,))
            runs: Final = await repository.list_runs(profile_id)

        assert [(run.status, run.model_count) for run in runs] == [("succeeded", 1)]
        assert read_rows(
            'SELECT model_id, upstream_present, manual_data FROM "LiteLLM_ProviderCatalogModel" '
            "WHERE provider_id = %s ORDER BY model_id",
            (profile_id,),
        ) == [
            {"model_id": "curated", "upstream_present": False, "manual_data": {"name": "Curated model"}},
            {"model_id": "listed", "upstream_present": True, "manual_data": {}},
        ]
    finally:
        write_rows('DELETE FROM "LiteLLM_ProviderCatalog" WHERE id = %s', (profile_id,))


async def test_catalog_pricing_respects_deployment_scope_and_keeps_rates_when_metadata_changes() -> None:
    provider: Final = f"test_{uuid4().hex}"
    model_id: Final = "upstream-model"
    catalog_price: Final = CatalogPricing(
        currency="CNY",
        source_url="https://example.test/prices",
        verified_on=date(2026, 1, 1),
        rates=CatalogTokenRates(input_cost_per_token=0.000002),
    )
    credential_price: Final = catalog_price.model_copy(update={"rates": CatalogTokenRates(input_cost_per_token=0)})
    remote_price: Final = catalog_price.model_copy(update={"rates": CatalogTokenRates(input_cost_per_token=0.000009)})
    try:
        async with connected_proxy_prisma() as prisma:
            repository: Final = ProviderCatalogRepository(prisma.db)
            public_id: Final = f"{provider}-public"
            scoped_id: Final = f"{provider}-scoped"
            custom_id: Final = f"{provider}-custom"
            await repository.save_provider(public_id, ProviderWrite(provider=provider, name="Public"))
            await repository.save_provider(
                scoped_id, ProviderWrite(provider=provider, name="Scoped", credential_name="test-credential")
            )
            await repository.save_provider(
                custom_id, ProviderWrite(provider=provider, name="Custom", api_base="https://example.test/v1")
            )
            await repository.save_model(public_id, model_id, CatalogModelWrite(pricing=catalog_price))
            await repository.save_model(scoped_id, model_id, CatalogModelWrite(pricing=credential_price))
            original: Final = await repository.save_model(custom_id, model_id, CatalogModelWrite(pricing=remote_price))
            assert original is not None
            revised: Final = await repository.save_model(
                custom_id, model_id, CatalogModelWrite(name="Renamed", version=original.version)
            )
            assert revised is not None
            assert revised.pricing == remote_price

            assert await repository.resolve_pricing(provider, model_id, None, None, "CNY") == catalog_price
            assert (
                await repository.resolve_pricing(provider, model_id, None, "test-credential", "CNY") == credential_price
            )
            assert (
                await repository.resolve_pricing(provider, model_id, "https://EXAMPLE.test/v1/", None, "CNY")
                == remote_price
            )
            assert await repository.resolve_pricing(provider, model_id, "https://other.test/v1", None, "CNY") is None
            assert await repository.resolve_pricing(provider, model_id, None, "test-credential", "USD") is None
            assert await repository.resolve_pricing(provider, "different-model", None, "test-credential", "CNY") is None

            await repository.save_provider(
                f"{provider}-duplicate",
                ProviderWrite(provider=provider, name="Duplicate", credential_name="test-credential"),
            )
            assert await repository.resolve_pricing(provider, model_id, None, "test-credential", "CNY") is None
    finally:
        write_rows('DELETE FROM "LiteLLM_ProviderCatalog" WHERE provider = %s', (provider,))
