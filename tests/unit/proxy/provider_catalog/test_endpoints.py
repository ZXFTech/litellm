from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Final

from fastapi import FastAPI
from fastapi.testclient import TestClient

from litellm.proxy._types import LitellmUserRoles, UserAPIKeyAuth
from litellm.proxy.auth.auth_utils import is_request_body_safe
from litellm.proxy.auth.user_api_key_auth import user_api_key_auth
from litellm.proxy.provider_catalog.endpoints import get_catalog_repository, router
from litellm.proxy.provider_catalog.repository import ProviderCatalogRepository


@dataclass(frozen=True, slots=True)
class _Database:
    rows: Sequence[Mapping[str, object]]

    async def query_raw(self, query: str, *parameters: object) -> Sequence[Mapping[str, object]]:
        return self.rows


def _client(role: LitellmUserRoles, rows: Sequence[Mapping[str, object]]) -> TestClient:
    app: Final = FastAPI()
    app.include_router(router)
    repository: Final = ProviderCatalogRepository(_Database(rows))
    app.dependency_overrides[user_api_key_auth] = lambda: UserAPIKeyAuth(user_role=role)
    app.dependency_overrides[get_catalog_repository] = lambda: repository
    return TestClient(app)


def test_model_discovery_keeps_existing_fields_and_explicit_empty_modalities() -> None:
    model: Final = {
        "model_id": "org/sample-model",
        "manual_data": {
            "input_modalities": ["text", "image"],
            "output_modalities": [],
            "mode": "chat",
            "pricing": {
                "currency": "CNY",
                "source_url": "https://example.test/prices",
                "verified_on": "2026-01-01",
                "rates": {"input_cost_per_token": 0.000002},
            },
        },
        "upstream_data": {"name": "Sample", "input_modalities": ["text"], "output_modalities": ["text"]},
        "upstream_present": True,
        "version": 2,
    }
    with _client(LitellmUserRoles.PROXY_ADMIN, (model,)) as client:
        response: Final = client.get("/provider-catalog/models", params={"provider": "openai_compatible"})

    assert response.status_code == 200
    assert response.json() == {
        "data": [
            {
                "id": "org/sample-model",
                "name": "Sample",
                "input_modalities": ["text", "image"],
                "output_modalities": [],
            }
        ]
    }


def test_non_admin_cannot_read_credential_scoped_catalog_models() -> None:
    model: Final = {
        "model_id": "private-model",
        "manual_data": {},
        "upstream_data": {"name": "Private"},
        "upstream_present": True,
        "version": 0,
    }
    with _client(LitellmUserRoles.INTERNAL_USER, (model,)) as client:
        response: Final = client.get(
            "/provider-catalog/models", params={"provider": "openai_compatible", "credential_name": "private"}
        )
        management: Final = client.get("/provider-catalog/providers")

    assert response.status_code == 200
    assert response.json() == {"data": []}
    assert management.status_code == 403


def test_pricing_preview_is_admin_only_and_its_scope_passes_proxy_request_checks() -> None:
    route: Final = "/provider-catalog/pricing/preview"
    request_body: Final = {
        "preview": {"provider": "minimax", "api_base": "https://example.test/v1", "models": [{"model": "unpriced"}]}
    }
    assert is_request_body_safe(request_body, {}, None, "", route=route)
    with _client(LitellmUserRoles.INTERNAL_USER, ()) as client:
        denied: Final = client.post(route, json=request_body)
    with _client(LitellmUserRoles.PROXY_ADMIN, ()) as client:
        allowed: Final = client.post(route, json=request_body)

    assert denied.status_code == 403
    assert allowed.status_code == 200
    assert allowed.json()["data"][0]["source"] == "unavailable"


def test_model_inventory_combines_upstream_metadata_with_manual_overrides() -> None:
    model: Final = {
        "model_id": "sample-model",
        "manual_data": {
            "name": "Curated",
            "capabilities": {"supports_vision": False},
            "parameters": {"reasoning_effort": {"options": ["low", "high"]}},
        },
        "upstream_data": {
            "name": "Upstream",
            "input_modalities": ["text"],
            "capabilities": {"supports_vision": True, "supports_tools": True},
            "parameters": {"temperature": {"type": "number"}},
        },
        "upstream_present": True,
        "version": 3,
    }
    with _client(LitellmUserRoles.PROXY_ADMIN, ({"models": (model,)},)) as client:
        response: Final = client.get("/provider-catalog/providers/sample/models")

    assert response.status_code == 200
    assert response.json() == {
        "data": [
            {
                "id": "sample-model",
                "name": "Curated",
                "input_modalities": ["text"],
                "output_modalities": None,
                "mode": None,
                "capabilities": {"supports_tools": True, "supports_vision": False},
                "parameters": {"temperature": {"type": "number"}, "reasoning_effort": {"options": ["low", "high"]}},
                "pricing": None,
                "upstream_present": True,
                "version": 3,
            }
        ]
    }


def test_catalog_price_write_distinguishes_free_tokens_from_invalid_rates() -> None:
    route: Final = "/provider-catalog/providers/sample/models/sample-model"
    pricing: Final = {
        "currency": "CNY",
        "source_url": "https://example.test/prices",
        "verified_on": "2026-01-01",
        "rates": {"input_cost_per_token": 0},
    }
    record: Final = {
        "model_id": "sample-model",
        "manual_data": {"pricing": pricing},
        "upstream_data": {},
        "upstream_present": True,
        "version": 1,
    }
    with _client(LitellmUserRoles.PROXY_ADMIN, (record,)) as client:
        saved: Final = client.put(route, json={"pricing": pricing})
        rejected: Final = client.put(
            route, json={"pricing": {**pricing, "rates": {"input_cost_per_token": -0.000001}}}
        )

    assert saved.status_code == 200
    assert saved.json()["pricing"]["rates"]["input_cost_per_token"] == 0
    assert saved.json()["pricing"]["currency"] == "CNY"
    assert rejected.status_code == 422


def test_provider_profile_with_api_base_passes_proxy_request_checks() -> None:
    route: Final = "/provider-catalog/providers/sample"
    profile: Final = {
        "provider": "openai_compatible",
        "name": "Sample",
        "api_base": "https://example.test/v1",
    }
    request_body: Final = {"profile": profile}
    saved_profile: Final = {"id": "sample", **profile, "version": 1}

    assert is_request_body_safe(request_body, {}, None, "", route=route)
    with _client(LitellmUserRoles.PROXY_ADMIN, (saved_profile,)) as client:
        response: Final = client.put(route, json=request_body)

    assert response.status_code == 200
    assert response.json()["api_base"] == profile["api_base"]


def test_provider_cannot_save_a_sync_interval_without_a_credential() -> None:
    route: Final = "/provider-catalog/providers/sample"
    profile: Final = {"provider": "openai_compatible", "name": "Sample", "sync_interval_minutes": 30}
    scheduled: Final = {**profile, "credential_name": "sample-credential"}
    with _client(LitellmUserRoles.PROXY_ADMIN, ({"id": "sample", **scheduled, "version": 1},)) as client:
        rejected: Final = client.put(route, json={"profile": profile})
        saved: Final = client.put(route, json={"profile": scheduled})

    assert rejected.status_code == 422
    assert "credential" in rejected.json()["detail"]
    assert saved.status_code == 200
    assert saved.json()["sync_interval_minutes"] == scheduled["sync_interval_minutes"]


def test_a_legacy_provider_without_a_credential_has_no_active_schedule() -> None:
    legacy: Final = {
        "id": "legacy",
        "provider": "openai_compatible",
        "name": "Legacy",
        "sync_interval_minutes": 30,
        "next_sync_at": "2026-01-01T00:00:00Z",
        "version": 3,
    }
    scheduled: Final = {**legacy, "id": "scheduled", "name": "Scheduled", "credential_name": "sample-credential"}
    with _client(LitellmUserRoles.PROXY_ADMIN, (legacy, scheduled)) as client:
        response: Final = client.get("/provider-catalog/providers")

    assert response.status_code == 200
    assert response.json()["data"] == [
        {**legacy, "api_base": None, "credential_name": None, "sync_interval_minutes": None, "next_sync_at": None},
        {**scheduled, "api_base": None},
    ]
