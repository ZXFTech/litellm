import json
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from datetime import datetime, timedelta
from enum import Enum
from typing import (
    Final,
    Literal,
    Protocol,
    cast,  # noqa: TID251  # Prisma raw transaction methods need a typed boundary
)
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, TypeAdapter

from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModel
from litellm.proxy.db.create_views import SupportsRawQueries
from litellm.proxy.utils import PrismaClient


class SyncRun(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    provider_id: str
    trigger: Literal["manual", "scheduled"]
    status: Literal["queued", "running", "succeeded", "failed"]
    requested_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    model_count: int | None
    error: str | None


class SyncClaim(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    provider_id: str
    lease_token: str
    provider: str
    api_base: str | None
    credential_name: str | None
    version: int


class _Provider(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    credential_name: str | None
    version: int


class EnqueueFailure(Enum):
    PROVIDER_NOT_FOUND = "Provider catalog entry was not found."
    CREDENTIAL_REQUIRED = "Select a saved credential before refreshing this provider."


class _TransactionSource(Protocol):
    def tx(self, *, timeout: timedelta) -> AbstractAsyncContextManager[SupportsRawQueries]: ...


_RUNS: Final = TypeAdapter(tuple[SyncRun, ...])
_CLAIMS: Final = TypeAdapter(tuple[SyncClaim, ...])
_PROVIDERS: Final = TypeAdapter(tuple[_Provider, ...])
_MAX_ATTEMPTS: Final = 3
_LEASE_SECONDS: Final = 90
_TRANSACTION_TIMEOUT: Final = timedelta(seconds=10)

_LOCK_PROVIDER: Final = """
SELECT id, credential_name, version FROM "LiteLLM_ProviderCatalog" WHERE id = $1 FOR UPDATE
"""

_FIND_MANUAL_RUN: Final = """
SELECT * FROM "LiteLLM_ProviderCatalogSyncRun"
WHERE provider_id = $1 AND (
    request_key = $2::text OR ($2::text IS NULL AND status IN ('queued', 'running'))
)
ORDER BY requested_at DESC, id DESC LIMIT 1
"""

_INSERT_MANUAL_RUN: Final = """
INSERT INTO "LiteLLM_ProviderCatalogSyncRun" (id, provider_id, trigger, request_key)
VALUES ($1, $2, 'manual', $3) RETURNING *
"""

_LIST_RUNS: Final = """
SELECT * FROM "LiteLLM_ProviderCatalogSyncRun"
WHERE provider_id = $1 ORDER BY requested_at DESC, id DESC LIMIT 25
"""

_LOCK_DUE_PROVIDERS: Final = """
SELECT id, credential_name, version FROM "LiteLLM_ProviderCatalog"
WHERE credential_name IS NOT NULL AND sync_interval_minutes IS NOT NULL AND next_sync_at <= statement_timestamp()
ORDER BY next_sync_at, id LIMIT $1::integer FOR UPDATE SKIP LOCKED
"""

_QUEUE_DUE_RUNS: Final = """
WITH advanced AS (
    UPDATE "LiteLLM_ProviderCatalog" AS p
    SET next_sync_at = clock_timestamp() + p.sync_interval_minutes * INTERVAL '1 minute'
    FROM jsonb_array_elements_text($1::jsonb) AS due WHERE p.id = due.value RETURNING p.id
)
INSERT INTO "LiteLLM_ProviderCatalogSyncRun" (id, provider_id, trigger)
SELECT gen_random_uuid()::text, advanced.id, 'scheduled' FROM advanced
WHERE NOT EXISTS (
    SELECT 1 FROM "LiteLLM_ProviderCatalogSyncRun" AS r
    WHERE r.provider_id = advanced.id AND r.status IN ('queued', 'running')
)
"""

_LOCK_READY_PROVIDERS: Final = """
SELECT p.id, p.credential_name, p.version
FROM "LiteLLM_ProviderCatalog" AS p
JOIN LATERAL (
    SELECT requested_at, status, lease_expires_at FROM "LiteLLM_ProviderCatalogSyncRun"
    WHERE provider_id = p.id AND status IN ('queued', 'running')
    ORDER BY (status = 'running') DESC, requested_at, id LIMIT 1
) AS head ON head.status = 'queued' OR head.lease_expires_at <= clock_timestamp()
ORDER BY head.requested_at, p.id LIMIT $1::integer FOR UPDATE OF p SKIP LOCKED
"""

_CLAIM: Final = """
WITH head AS (
    SELECT candidate.id FROM jsonb_array_elements_text($1::jsonb) AS provider_id
    CROSS JOIN LATERAL (
        SELECT r.id FROM "LiteLLM_ProviderCatalogSyncRun" AS r
        WHERE r.provider_id = provider_id.value AND r.status IN ('queued', 'running')
        ORDER BY (r.status = 'running') DESC, r.requested_at, r.id LIMIT 1
    ) AS candidate
), claimed AS (
    UPDATE "LiteLLM_ProviderCatalogSyncRun" AS r
    SET status = CASE WHEN attempts >= $2::integer THEN 'failed' ELSE 'running' END,
        lease_token = CASE WHEN attempts >= $2::integer THEN NULL ELSE $3::text END,
        lease_expires_at = CASE WHEN attempts >= $2::integer THEN NULL
                                ELSE clock_timestamp() + $4::integer * INTERVAL '1 second' END,
        error = CASE WHEN attempts >= $2::integer THEN 'The refresh worker stopped before completing the update.' END,
        finished_at = CASE WHEN attempts >= $2::integer THEN clock_timestamp() END,
        started_at = COALESCE(started_at, clock_timestamp()),
        attempts = attempts + 1
    FROM head WHERE r.id = head.id
      AND (r.status = 'queued' OR r.lease_expires_at <= clock_timestamp())
    RETURNING r.id, r.provider_id, r.lease_token, r.status
)
SELECT claimed.id, claimed.provider_id, claimed.lease_token, p.provider, p.api_base, p.credential_name, p.version
FROM claimed JOIN "LiteLLM_ProviderCatalog" AS p ON p.id = claimed.provider_id
WHERE claimed.status = 'running'
"""

_FINISH: Final = """
UPDATE "LiteLLM_ProviderCatalogSyncRun"
SET status = $3, finished_at = clock_timestamp(), model_count = $4, error = $5,
    lease_token = NULL, lease_expires_at = NULL
WHERE id = $1 AND lease_token = $2 AND status = 'running' AND lease_expires_at > clock_timestamp()
"""

_MARK_ABSENT: Final = """
UPDATE "LiteLLM_ProviderCatalogModel" AS model SET upstream_present = FALSE
WHERE provider_id = $1 AND upstream_present IS DISTINCT FROM FALSE
AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements($2::jsonb) AS item WHERE item->>'id' = model.model_id
)
"""

_UPSERT_MODELS: Final = """
INSERT INTO "LiteLLM_ProviderCatalogModel" AS model (provider_id, model_id, upstream_data, upstream_present, version)
SELECT $1, item->>'id', item, TRUE, 0 FROM jsonb_array_elements($2::jsonb) AS item
ON CONFLICT (provider_id, model_id) DO UPDATE
SET upstream_data = model.upstream_data || EXCLUDED.upstream_data, upstream_present = TRUE
"""


async def _lock_provider(db: SupportsRawQueries, provider_id: str) -> _Provider | None:
    rows: Final = _PROVIDERS.validate_python(await db.query_raw(_LOCK_PROVIDER, provider_id))
    return rows[0] if rows else None


def _catalog_payload(models: tuple[DiscoveredModel, ...]) -> str:
    observed: Final = tuple(
        DiscoveredModel(
            id=model.id,
            name=model.name,
            input_modalities=model.input_modalities or None,
            output_modalities=model.output_modalities or None,
        ).model_dump(mode="json", exclude_none=True)
        for model in models
    )
    return json.dumps(observed)


class SyncRepository:
    def __init__(self, transaction: Callable[[], AbstractAsyncContextManager[SupportsRawQueries]]) -> None:
        self.transaction = transaction

    @classmethod
    def from_prisma(cls, prisma_client: PrismaClient) -> "SyncRepository":
        source: Final[object] = (
            prisma_client
            if callable(getattr(prisma_client, "tx", None))
            else getattr(prisma_client, "writer_db", prisma_client.db)
        )
        transactions: Final = cast("_TransactionSource", source)  # cast-ok: raw writer clients have untyped tx methods
        return cls(lambda: transactions.tx(timeout=_TRANSACTION_TIMEOUT))

    async def enqueue(self, provider_id: str, request_key: str | None) -> SyncRun | EnqueueFailure:
        async with self.transaction() as db:
            provider: Final = await _lock_provider(db, provider_id)
            if provider is None:
                return EnqueueFailure.PROVIDER_NOT_FOUND
            existing: Final = _RUNS.validate_python(await db.query_raw(_FIND_MANUAL_RUN, provider_id, request_key))
            if existing:
                return existing[0]
            if provider.credential_name is None:
                return EnqueueFailure.CREDENTIAL_REQUIRED
            created: Final = await db.query_raw(_INSERT_MANUAL_RUN, str(uuid4()), provider_id, request_key)
            return _RUNS.validate_python(created)[0]

    async def list_runs(self, provider_id: str) -> tuple[SyncRun, ...]:
        async with self.transaction() as db:
            return _RUNS.validate_python(await db.query_raw(_LIST_RUNS, provider_id))

    async def queue_due(self, limit: int) -> None:
        async with self.transaction() as db:
            providers: Final = _PROVIDERS.validate_python(await db.query_raw(_LOCK_DUE_PROVIDERS, limit))
            if not providers:
                return
            provider_ids: Final = json.dumps(tuple(provider.id for provider in providers))
            await db.execute_raw(_QUEUE_DUE_RUNS, provider_ids)

    async def claim_ready(self, limit: int) -> tuple[SyncClaim, ...]:
        async with self.transaction() as db:
            providers: Final = _PROVIDERS.validate_python(await db.query_raw(_LOCK_READY_PROVIDERS, limit))
            if not providers:
                return ()
            provider_ids: Final = json.dumps(tuple(provider.id for provider in providers))
            return _CLAIMS.validate_python(
                await db.query_raw(_CLAIM, provider_ids, _MAX_ATTEMPTS, str(uuid4()), _LEASE_SECONDS)
            )

    async def fail(self, claim: SyncClaim, message: str) -> None:
        async with self.transaction() as db:
            await db.execute_raw(_FINISH, claim.id, claim.lease_token, "failed", None, message)

    async def publish(self, claim: SyncClaim, models: tuple[DiscoveredModel, ...]) -> None:
        payload: Final = _catalog_payload(models)
        async with self.transaction() as db:
            provider: Final = await _lock_provider(db, claim.provider_id)
            if provider is None:
                return
            if provider.version != claim.version:
                await db.execute_raw(
                    _FINISH,
                    claim.id,
                    claim.lease_token,
                    "failed",
                    None,
                    "Provider configuration changed during refresh.",
                )
                return
            completed: Final = await db.execute_raw(
                _FINISH, claim.id, claim.lease_token, "succeeded", len(models), None
            )
            if completed == 0:
                return
            await db.execute_raw(_MARK_ABSENT, claim.provider_id, payload)
            await db.execute_raw(_UPSERT_MODELS, claim.provider_id, payload)
