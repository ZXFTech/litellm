from collections.abc import Mapping, Sequence
from types import MappingProxyType
from typing import Final, Protocol

from pydantic import BaseModel, ConfigDict, TypeAdapter, ValidationError

from litellm.litellm_core_utils.safe_json_dumps import safe_dumps
from litellm.proxy.credential_endpoints.model_discovery import DiscoveredModel, DiscoveredModels, ModelId

from .types import (
    ApiBase,
    CatalogModel,
    CatalogModelFields,
    CatalogModels,
    CatalogModelWrite,
    CatalogPricing,
    ProviderProfile,
    ProviderProfiles,
    ProviderWrite,
)


class CatalogDatabase(Protocol):
    async def query_raw(self, query: str, *parameters: object) -> Sequence[Mapping[str, object]]: ...


class _ModelRecord(BaseModel):
    model_config = ConfigDict(frozen=True)

    model_id: ModelId
    manual_data: CatalogModelFields
    upstream_data: CatalogModelFields
    upstream_present: bool | None
    version: int

    def management_view(self) -> CatalogModel:
        manual: Final = self.manual_data
        upstream: Final = self.upstream_data
        return CatalogModel(
            id=self.model_id,
            name=manual.name or upstream.name or self.model_id,
            input_modalities=(
                manual.input_modalities if manual.input_modalities is not None else upstream.input_modalities
            ),
            output_modalities=(
                manual.output_modalities if manual.output_modalities is not None else upstream.output_modalities
            ),
            mode=manual.mode or upstream.mode,
            capabilities={**upstream.capabilities, **manual.capabilities},
            parameters={**upstream.parameters, **manual.parameters},
            pricing=manual.pricing,
            upstream_present=self.upstream_present,
            version=self.version,
        )


class _ProviderModelsRecord(BaseModel):
    model_config = ConfigDict(frozen=True)

    models: tuple[_ModelRecord, ...]


_PROFILES: Final = TypeAdapter(tuple[ProviderProfile, ...])
_MODEL_RECORDS: Final = TypeAdapter(tuple[_ModelRecord, ...])
_API_BASE: Final = TypeAdapter(ApiBase | None)
_INSERT_PROFILE: Final = """
INSERT INTO "LiteLLM_ProviderCatalog"
    (id, provider, name, api_base, credential_name, sync_interval_minutes, next_sync_at, version)
VALUES ($1::text, $2::text, $3::text, $4::text, $5::text, $6::integer,
        CASE WHEN $6::integer IS NOT NULL THEN CURRENT_TIMESTAMP END, 1)
ON CONFLICT (id) DO NOTHING
RETURNING *
"""
_UPDATE_PROFILE: Final = """
WITH previous AS (
    SELECT id, api_base IS DISTINCT FROM $4::text
        OR credential_name IS DISTINCT FROM $5::text AS source_changed
    FROM "LiteLLM_ProviderCatalog"
    WHERE id = $1::text AND provider = $2::text AND version = $7::integer
    FOR UPDATE
), saved AS (
    UPDATE "LiteLLM_ProviderCatalog" AS profile
    SET name = $3::text,
        api_base = $4::text,
        credential_name = $5::text,
        sync_interval_minutes = $6::integer,
        next_sync_at = CASE
            WHEN $6::integer IS NULL THEN NULL
            WHEN previous.source_changed OR profile.sync_interval_minutes IS DISTINCT FROM $6::integer
            THEN CURRENT_TIMESTAMP ELSE profile.next_sync_at END,
        version = profile.version + 1
    FROM previous
    WHERE profile.id = previous.id
    RETURNING profile.*, previous.source_changed
), delete_upstream_only AS (
    DELETE FROM "LiteLLM_ProviderCatalogModel" AS model
    USING saved
    WHERE model.provider_id = saved.id AND saved.source_changed AND model.version = 0
), clear_upstream AS (
    UPDATE "LiteLLM_ProviderCatalogModel" AS model
    SET upstream_data = '{}'::jsonb, upstream_present = NULL
    FROM saved
    WHERE model.provider_id = saved.id AND saved.source_changed AND model.version > 0
)
SELECT id, provider, name, api_base, credential_name, sync_interval_minutes, next_sync_at, version
FROM saved
"""
_INSERT_MANUAL_MODEL: Final = """
INSERT INTO "LiteLLM_ProviderCatalogModel" (provider_id, model_id, manual_data, version)
SELECT id, $2::text, $3::jsonb, 1 FROM "LiteLLM_ProviderCatalog" WHERE id = $1::text FOR KEY SHARE
ON CONFLICT (provider_id, model_id) DO UPDATE
SET manual_data = EXCLUDED.manual_data, version = 1
WHERE "LiteLLM_ProviderCatalogModel".version = 0
RETURNING *
"""
_UPDATE_MANUAL_MODEL: Final = """
WITH profile AS MATERIALIZED (
    SELECT id FROM "LiteLLM_ProviderCatalog" WHERE id = $1::text FOR KEY SHARE
)
UPDATE "LiteLLM_ProviderCatalogModel" AS model
SET manual_data = (manual_data - ARRAY(SELECT jsonb_array_elements_text($4::jsonb))) || $3::jsonb,
    version = version + 1
FROM profile
WHERE model.provider_id = profile.id AND model.model_id = $2::text AND model.version = $5::integer
RETURNING model.*
"""
_LIST_MODELS: Final = """
SELECT COALESCE(
    jsonb_agg(to_jsonb(model) ORDER BY model.model_id) FILTER (WHERE model.model_id IS NOT NULL),
    '[]'::jsonb
) AS models
FROM "LiteLLM_ProviderCatalog" AS provider
LEFT JOIN "LiteLLM_ProviderCatalogModel" AS model ON model.provider_id = provider.id
WHERE provider.id = $1::text
GROUP BY provider.id
"""
_SCOPED_MODELS: Final = """
WITH candidates AS (
    SELECT id, CASE WHEN credential_name IS NOT DISTINCT FROM $3::text THEN 0
        WHEN credential_name IS NULL THEN 1 ELSE 2 END AS rank
    FROM "LiteLLM_ProviderCatalog"
    WHERE provider = $1::text
      AND ($2::text IS NULL OR api_base = $2::text)
      AND (credential_name IS NULL OR credential_name = $3::text OR ($4::boolean AND $3::text IS NULL))
), selected AS (
    SELECT min(id) AS id
    FROM candidates
    WHERE rank = (SELECT min(rank) FROM candidates)
    HAVING count(*) = 1
)
SELECT model.*
FROM "LiteLLM_ProviderCatalogModel" AS model
WHERE provider_id = (SELECT id FROM selected)
  AND (upstream_present IS DISTINCT FROM FALSE OR version > 0)
ORDER BY model_id
"""
_SCOPED_PRICING: Final = """
WITH candidates AS (
    SELECT id, CASE WHEN credential_name IS NOT DISTINCT FROM $4::text THEN 0 ELSE 1 END AS rank
    FROM "LiteLLM_ProviderCatalog"
    WHERE provider = $1::text
      AND api_base IS NOT DISTINCT FROM $3::text
      AND (credential_name IS NULL OR credential_name = $4::text)
), selected AS (
    SELECT min(id) AS id
    FROM candidates
    WHERE rank = (SELECT min(rank) FROM candidates)
    HAVING count(*) = 1
)
SELECT model_id, manual_data -> 'pricing' AS pricing
FROM "LiteLLM_ProviderCatalogModel"
WHERE provider_id = (SELECT id FROM selected)
  AND model_id IN (SELECT jsonb_array_elements_text($2::jsonb))
  AND (upstream_present IS DISTINCT FROM FALSE OR version > 0)
  AND manual_data -> 'pricing' ->> 'currency' = $5::text
"""


class ProviderCatalogRepository:
    def __init__(self, database: CatalogDatabase) -> None:
        self.database = database

    async def list_providers(self) -> ProviderProfiles:
        rows: Final = await self.database.query_raw('SELECT * FROM "LiteLLM_ProviderCatalog" ORDER BY name, id')
        profiles: Final = _PROFILES.validate_python(rows)
        return ProviderProfiles(
            data=tuple(
                profile
                if profile.credential_name is not None
                else profile.model_copy(update={"sync_interval_minutes": None, "next_sync_at": None})
                for profile in profiles
            )
        )

    async def save_provider(self, provider_id: str, body: ProviderWrite) -> ProviderProfile | None:
        parameters: Final = (
            provider_id,
            body.provider,
            body.name,
            body.api_base,
            body.credential_name,
            body.sync_interval_minutes,
        )
        rows: Final = (
            await self.database.query_raw(_INSERT_PROFILE, *parameters)
            if body.version == 0
            else await self.database.query_raw(_UPDATE_PROFILE, *parameters, body.version)
        )
        return ProviderProfile.model_validate(rows[0]) if rows else None

    async def list_models(self, provider_id: str) -> CatalogModels | None:
        rows: Final = await self.database.query_raw(_LIST_MODELS, provider_id)
        if not rows:
            return None
        models: Final = _ProviderModelsRecord.model_validate(rows[0]).models
        return CatalogModels(data=tuple(model.management_view() for model in models))

    async def save_model(self, provider_id: str, model_id: str, body: CatalogModelWrite) -> CatalogModel | None:
        fields: Final = body.model_dump(mode="json", exclude={"version"}, exclude_unset=True)
        data: Final = safe_dumps({name: value for name, value in fields.items() if value is not None})
        cleared: Final = safe_dumps(tuple(name for name, value in fields.items() if value is None))
        rows: Final = (
            await self.database.query_raw(_INSERT_MANUAL_MODEL, provider_id, model_id, data)
            if body.version == 0
            else await self.database.query_raw(_UPDATE_MANUAL_MODEL, provider_id, model_id, data, cleared, body.version)
        )
        return _ModelRecord.model_validate(rows[0]).management_view() if rows else None

    async def resolve_models(
        self, provider: str, api_base: str | None, credential_name: str | None, *, is_admin: bool
    ) -> DiscoveredModels:
        rows: Final = await self.database.query_raw(_SCOPED_MODELS, provider, api_base, credential_name, is_admin)
        models: Final = tuple(record.management_view() for record in _MODEL_RECORDS.validate_python(rows))
        return DiscoveredModels(
            data=tuple(
                DiscoveredModel(
                    id=model.id,
                    name=model.name,
                    input_modalities=model.input_modalities,
                    output_modalities=model.output_modalities,
                )
                for model in models
            )
        )

    async def resolve_pricing(
        self,
        provider: str,
        model_id: str,
        api_base: str | None,
        credential_name: str | None,
        currency: str,
    ) -> CatalogPricing | None:
        prices: Final = await self.resolve_prices(provider, (model_id,), api_base, credential_name, currency)
        return prices.get(model_id)

    async def resolve_prices(
        self,
        provider: str,
        model_ids: tuple[str, ...],
        api_base: str | None,
        credential_name: str | None,
        currency: str,
    ) -> Mapping[str, CatalogPricing]:
        try:
            normalized_base: Final = _API_BASE.validate_python(api_base)
        except ValidationError:
            return MappingProxyType({})
        rows: Final = await self.database.query_raw(
            _SCOPED_PRICING, provider, safe_dumps(model_ids), normalized_base, credential_name, currency
        )
        entries: Final = (_pricing_entry(row) for row in rows)
        return MappingProxyType(dict(entry for entry in entries if entry is not None))


def _pricing_entry(row: Mapping[str, object]) -> tuple[str, CatalogPricing] | None:
    model_id: Final = row.get("model_id")
    if not isinstance(model_id, str):
        return None
    try:
        return model_id, CatalogPricing.model_validate(row.get("pricing"))
    except ValidationError:
        return None
