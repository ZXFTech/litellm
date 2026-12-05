from collections.abc import Mapping, Sequence
from typing import Annotated, Final, cast  # noqa: TID251  # PrismaWrapper exposes generated methods dynamically

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query

from litellm.proxy._types import LitellmUserRoles, UserAPIKeyAuth
from litellm.proxy.auth.user_api_key_auth import user_api_key_auth
from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModels, ModelId

from .pricing_preview import preview_pricing
from .pricing_runtime import gateway_pricing_settings
from .repository import CatalogDatabase, ProviderCatalogRepository
from .types import (
    ApiBase,
    CatalogModel,
    CatalogModels,
    CatalogModelWrite,
    CredentialName,
    PricingPreview,
    PricingPreviewRequest,
    ProviderId,
    ProviderProfile,
    ProviderProfiles,
    ProviderSlug,
    ProviderWrite,
)

router = APIRouter(prefix="/provider-catalog", tags=["provider catalog"])


def get_catalog_repository() -> ProviderCatalogRepository | None:
    from litellm.proxy.proxy_server import prisma_client

    if prisma_client is None:
        return None
    database: Final = getattr(prisma_client, "writer_db", prisma_client.db)
    return ProviderCatalogRepository(cast(CatalogDatabase, database))  # cast-ok: generated Prisma methods are dynamic


def require_catalog_admin(auth: Annotated[UserAPIKeyAuth, Depends(user_api_key_auth)]) -> None:
    if auth.user_role != LitellmUserRoles.PROXY_ADMIN:
        raise HTTPException(status_code=403, detail="Only proxy admins can manage the provider catalog.")


def require_catalog_repository(
    repository: Annotated[ProviderCatalogRepository | None, Depends(get_catalog_repository)],
) -> ProviderCatalogRepository:
    if repository is None:
        raise HTTPException(status_code=503, detail="The provider catalog database is unavailable.")
    return repository


CatalogRepository = Annotated[ProviderCatalogRepository, Depends(require_catalog_repository)]


@router.get("/providers", dependencies=[Depends(require_catalog_admin)])
async def list_catalog_providers(repository: CatalogRepository) -> ProviderProfiles:
    """List the provider profiles maintained by the proxy admin."""
    return await repository.list_providers()


@router.put("/providers/{provider_id}", dependencies=[Depends(require_catalog_admin)])
async def save_catalog_provider(
    provider_id: Annotated[ProviderId, Path()],
    profile: Annotated[ProviderWrite, Body(embed=True)],
    repository: CatalogRepository,
) -> ProviderProfile:
    """Create or replace a provider profile using its current version."""
    if profile.sync_interval_minutes is not None and profile.credential_name is None:
        raise HTTPException(status_code=422, detail="A sync credential is required for scheduled synchronization.")
    provider: Final = await repository.save_provider(provider_id, profile)
    if provider is None:
        raise HTTPException(status_code=409, detail="The provider has changed. Refresh and try again.")
    return provider


@router.get("/providers/{provider_id}/models", dependencies=[Depends(require_catalog_admin)])
async def list_catalog_provider_models(
    provider_id: Annotated[ProviderId, Path()], repository: CatalogRepository
) -> CatalogModels:
    """List the upstream and curated models associated with a provider profile."""
    models: Final = await repository.list_models(provider_id)
    if models is None:
        raise HTTPException(status_code=404, detail="The provider was not found.")
    return models


@router.put("/providers/{provider_id}/models/{model_id:path}", dependencies=[Depends(require_catalog_admin)])
async def save_catalog_model(
    provider_id: Annotated[ProviderId, Path()],
    model_id: Annotated[ModelId, Path()],
    body: CatalogModelWrite,
    repository: CatalogRepository,
) -> CatalogModel:
    """Create or replace curated metadata for a model using its current version."""
    model: Final = await repository.save_model(provider_id, model_id, body)
    if model is None:
        if await repository.list_models(provider_id) is None:
            raise HTTPException(status_code=404, detail="The provider was not found.")
        raise HTTPException(status_code=409, detail="The model has changed. Refresh and try again.")
    return model


@router.get("/models")
async def resolve_catalog_models(
    provider: Annotated[ProviderSlug, Query()],
    auth: Annotated[UserAPIKeyAuth, Depends(user_api_key_auth)],
    repository: Annotated[ProviderCatalogRepository | None, Depends(get_catalog_repository)],
    api_base: Annotated[ApiBase | None, Query()] = None,
    credential_name: Annotated[CredentialName | None, Query()] = None,
) -> DiscoveredModels:
    """List the models available from an unambiguous provider catalog profile."""
    is_admin: Final = auth.user_role == LitellmUserRoles.PROXY_ADMIN
    if repository is None or (credential_name is not None and not is_admin):
        return DiscoveredModels(data=())
    return await repository.resolve_models(provider, api_base, credential_name, is_admin=is_admin)


@router.post("/pricing/preview", dependencies=[Depends(require_catalog_admin)])
async def preview_catalog_pricing(
    preview: Annotated[PricingPreviewRequest, Body(embed=True)], repository: CatalogRepository
) -> PricingPreview:
    """Preview scoped provider catalog rates and verified gateway fallback rates without creating a deployment."""
    from litellm import model_cost
    from litellm.proxy.proxy_server import llm_router

    def deployments_for(alias: str) -> Sequence[Mapping[str, object]]:
        return llm_router.get_model_list(model_name=alias) or () if llm_router is not None else ()

    return await preview_pricing(preview, repository, gateway_pricing_settings(), deployments_for, model_cost)
