from collections.abc import Mapping
from typing import Final

import httpx
import pytest

from litellm.models.credentials import CredentialItem
from litellm.proxy.credential_endpoints.model_discovery import (
    CatalogCredentialFailure,
    DiscoveredModel,
    DiscoveredModels,
    DiscoveryFailure,
)
from litellm.proxy.provider_catalog.sync_repository import SyncClaim
from litellm.proxy.provider_catalog.sync_service import SyncInputFailure, fetch_catalog


def _claim(api_base: str | None, provider: str = "minimax") -> SyncClaim:
    return SyncClaim(
        id="catalog-refresh",
        provider_id="catalog",
        provider=provider,
        lease_token="lease",
        credential_name="saved-minimax",
        api_base=api_base,
        version=1,
    )


def _credential(api_base: str | None, provider: str = "MiniMax") -> CredentialItem:
    return CredentialItem(
        credential_name="saved-minimax",
        credential_info={"custom_llm_provider": provider},
        credential_values={"api_key": "fixture-api-key", "api_base": api_base},
    )


@pytest.mark.asyncio
async def test_refresh_uses_official_catalog_across_credential_base_aliases():
    async def load_credential(name: str) -> CredentialItem:
        assert name == "saved-minimax"
        return _credential("https://api.minimaxi.com/anthropic")

    def catalog(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert str(request.url) == "https://api.minimax.cn/v1/models"
        assert request.headers["authorization"] == "Bearer fixture-api-key"
        return httpx.Response(200, json={"data": [{"id": "fixture-chat", "input_modalities": ["Text"]}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(catalog)) as client:
        result: Final = await fetch_catalog(_claim("https://api.minimax.cn/v1"), load_credential, client)

    assert result == DiscoveredModels(
        data=(
            DiscoveredModel(id="fixture-chat", name="fixture-chat", input_modalities=("text",), output_modalities=None),
        )
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("catalog_provider", "catalog_base", "saved_provider", "saved_base"),
    (
        ("minimax", "https://api.minimax.cn/v1", "MiniMax", "https://api.minimax.io/v1"),
        ("minimax", None, "DeepSeek", "https://api.deepseek.com/v1"),
        ("openai_compatible", "https://api.minimax.cn/v1", "OpenAI_Compatible", None),
    ),
)
async def test_refresh_refuses_a_credential_bound_to_another_scope(
    catalog_provider: str, catalog_base: str | None, saved_provider: str, saved_base: str | None
):
    async def load_credential(name: str) -> CredentialItem:
        return _credential(saved_base, saved_provider)

    def upstream(request: httpx.Request) -> httpx.Response:
        pytest.fail("A mismatched credential must not be sent to the provider.")

    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        result: Final = await fetch_catalog(_claim(catalog_base, catalog_provider), load_credential, client)

    assert result is CatalogCredentialFailure.SCOPE_MISMATCH


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status", "expected"),
    ((200, SyncInputFailure.EMPTY_RESPONSE), (503, DiscoveryFailure.UPSTREAM_RESPONSE)),
)
async def test_refresh_does_not_publish_empty_or_failed_catalog(
    status: int, expected: SyncInputFailure | DiscoveryFailure
):
    async def load_credential(name: str) -> CredentialItem:
        return _credential(None)

    def upstream(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"data": []})

    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        result: Final = await fetch_catalog(_claim(None), load_credential, client)

    assert result is expected


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("provider", "api_base", "body"),
    (
        ("minimax", None, {"data": [{"id": "fixture-chat"}], "has_more": True}),
        (
            "dashscope",
            "https://dashscope.aliyuncs.com",
            {
                "success": True,
                "output": {
                    "total": 2,
                    "page_no": 1,
                    "page_size": 100,
                    "models": [{"model": "fixture-chat"}],
                },
            },
        ),
    ),
)
async def test_refresh_does_not_publish_a_partial_catalog(
    provider: str, api_base: str | None, body: Mapping[str, object]
):
    async def load_credential(name: str) -> CredentialItem:
        return _credential(api_base, provider)

    def upstream(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=body)

    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        result: Final = await fetch_catalog(_claim(api_base, provider), load_credential, client)

    assert result is DiscoveryFailure.UPSTREAM_RESPONSE
