from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Final, Literal, Protocol

from litellm.models.credentials import CredentialItem
from litellm.proxy.common_utils.credential_hydration import hydrate_named_credential_authoritative
from litellm.proxy.credential_endpoints.model_discovery import model_discovery_http_client
from litellm.proxy.provider_catalog.sync_repository import SyncRepository
from litellm.proxy.provider_catalog.sync_service import run_catalog_sync_tick
from litellm.proxy.utils import PrismaClient


class _Scheduler(Protocol):
    def add_job(
        self,
        func: Callable[[], Awaitable[None]],
        trigger: Literal["interval"],
        *,
        id: str,
        seconds: int,
        coalesce: bool,
        max_instances: int,
        replace_existing: bool,
    ) -> object: ...


def register_provider_catalog_scheduler(*, scheduler: _Scheduler, prisma_client: PrismaClient) -> None:
    repository: Final = SyncRepository.from_prisma(prisma_client)
    http_client: Final = asynccontextmanager(model_discovery_http_client)

    async def load_credential(name: str) -> CredentialItem | None:
        return await hydrate_named_credential_authoritative(name, prisma_client, allow_missing_db_fallback=False)

    async def sync_tick() -> None:
        await run_catalog_sync_tick(repository, load_credential, http_client)

    scheduler.add_job(
        sync_tick,
        "interval",
        id="provider_catalog_sync_job",
        seconds=5,
        coalesce=True,
        max_instances=1,
        replace_existing=True,
    )
