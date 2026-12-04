from typing import Annotated, Final, assert_never

from fastapi import APIRouter, Depends, Header, HTTPException, Path
from pydantic import BaseModel, ConfigDict

from litellm.proxy.provider_catalog.endpoints import require_catalog_admin
from litellm.proxy.provider_catalog.sync_repository import EnqueueFailure, SyncRepository, SyncRun

provider_catalog_sync_router: Final = APIRouter(
    prefix="/provider-catalog", tags=["Provider Catalog"], dependencies=[Depends(require_catalog_admin)]
)

_ProviderId = Annotated[str, Path(min_length=1, max_length=128)]


class SyncHistory(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[SyncRun, ...]


async def _admin_sync_repository() -> SyncRepository:
    from litellm.proxy.proxy_server import prisma_client

    if prisma_client is None:
        raise HTTPException(status_code=503, detail="The provider catalog database is unavailable.")
    return SyncRepository.from_prisma(prisma_client)


_AdminSyncRepository = Annotated[SyncRepository, Depends(_admin_sync_repository)]


@provider_catalog_sync_router.post("/providers/{provider_id}/sync", status_code=202)
async def sync_provider_catalog(
    provider_id: _ProviderId,
    repository: _AdminSyncRepository,
    request_key: Annotated[str | None, Header(alias="Idempotency-Key", min_length=1, max_length=128)] = None,
) -> SyncRun:
    """Request a refresh of the saved provider model catalog."""
    result: Final = await repository.enqueue(provider_id, request_key)
    match result:
        case EnqueueFailure.PROVIDER_NOT_FOUND:
            raise HTTPException(status_code=404, detail=result.value)
        case EnqueueFailure.CREDENTIAL_REQUIRED:
            raise HTTPException(status_code=409, detail=result.value)
        case SyncRun():
            return result
        case _:
            assert_never(result)


@provider_catalog_sync_router.get("/providers/{provider_id}/sync")
async def list_provider_catalog_refreshes(provider_id: _ProviderId, repository: _AdminSyncRepository) -> SyncHistory:
    """List recent refreshes for a saved provider model catalog."""
    return SyncHistory(data=await repository.list_runs(provider_id))
