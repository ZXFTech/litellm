import asyncio
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from enum import Enum
from typing import Final, Protocol

import httpx

from litellm._logging import verbose_proxy_logger
from litellm.models.credentials import CredentialItem
from litellm.proxy.credential_endpoints.model_discovery import (
    CatalogCredentialFailure,
    DiscoveredModel,
    DiscoveredModels,
    DiscoveryFailure,
    credential_for_catalog_scope,
    discover_credential_models,
)
from litellm.proxy.provider_catalog.sync_repository import SyncClaim

_RUN_TIMEOUT_SECONDS: Final = 45
_BATCH_SIZE: Final = 4
_DUE_LIMIT: Final = 32

CredentialLoader = Callable[[str], Awaitable[CredentialItem | None]]
DiscoveryClientFactory = Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]]


class SyncInputFailure(Enum):
    CREDENTIAL_REQUIRED = "Select a saved credential before refreshing this provider."
    CREDENTIAL_UNAVAILABLE = "The saved credential is unavailable."
    EMPTY_RESPONSE = "The provider returned an empty model list."
    TIMEOUT = "The provider refresh timed out."


class SyncStore(Protocol):
    async def queue_due(self, limit: int) -> None: ...

    async def claim_ready(self, limit: int) -> tuple[SyncClaim, ...]: ...

    async def fail(self, claim: SyncClaim, message: str) -> None: ...

    async def publish(self, claim: SyncClaim, models: tuple[DiscoveredModel, ...]) -> None: ...


async def fetch_catalog(
    claim: SyncClaim, load_credential: CredentialLoader, client: httpx.AsyncClient
) -> DiscoveredModels | DiscoveryFailure | CatalogCredentialFailure | SyncInputFailure:
    if claim.credential_name is None:
        return SyncInputFailure.CREDENTIAL_REQUIRED
    credential: Final = await load_credential(claim.credential_name)
    if credential is None:
        return SyncInputFailure.CREDENTIAL_UNAVAILABLE
    scoped: Final = credential_for_catalog_scope(credential, claim.provider, claim.api_base)
    if not isinstance(scoped, CredentialItem):
        return scoped
    result: Final = await discover_credential_models(scoped, client, require_complete=True)
    if isinstance(result, DiscoveredModels) and not result.data:
        return SyncInputFailure.EMPTY_RESPONSE
    return result


async def _refresh_claim(
    store: SyncStore, claim: SyncClaim, load_credential: CredentialLoader, client: httpx.AsyncClient
) -> None:
    try:
        result: Final = await asyncio.wait_for(fetch_catalog(claim, load_credential, client), _RUN_TIMEOUT_SECONDS)
    except TimeoutError:
        await store.fail(claim, SyncInputFailure.TIMEOUT.value)
        return
    except Exception:  # noqa: BLE001  # hydration errors may carry encrypted or plaintext credential values
        await store.fail(claim, SyncInputFailure.CREDENTIAL_UNAVAILABLE.value)
        return
    if isinstance(result, DiscoveredModels):
        await store.publish(claim, result.data)
        return
    await store.fail(claim, result.value)


async def _guarded_refresh(
    store: SyncStore, claim: SyncClaim, load_credential: CredentialLoader, client: httpx.AsyncClient
) -> None:
    try:
        await _refresh_claim(store, claim, load_credential, client)
    except Exception:  # noqa: BLE001  # storage failure leaves the durable lease available for recovery
        verbose_proxy_logger.warning("Could not persist provider catalog refresh %s", claim.id)


async def run_catalog_sync_tick(
    store: SyncStore, load_credential: CredentialLoader, open_client: DiscoveryClientFactory
) -> None:
    await store.queue_due(_DUE_LIMIT)
    claims: Final = await store.claim_ready(_BATCH_SIZE)
    if not claims:
        return
    async with open_client() as client:
        await asyncio.gather(*(_guarded_refresh(store, claim, load_credential, client) for claim in claims))
