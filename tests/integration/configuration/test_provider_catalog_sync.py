from typing import Final
from uuid import uuid4

from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModel
from litellm.proxy.provider_catalog.sync_repository import SyncClaim, SyncRepository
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
