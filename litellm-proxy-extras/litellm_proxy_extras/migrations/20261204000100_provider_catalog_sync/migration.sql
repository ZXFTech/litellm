CREATE TABLE "LiteLLM_ProviderCatalogSyncRun" (
    "id" TEXT PRIMARY KEY,
    "provider_id" TEXT NOT NULL REFERENCES "LiteLLM_ProviderCatalog"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "trigger" TEXT NOT NULL CHECK ("trigger" IN ('manual', 'scheduled')),
    "status" TEXT NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'running', 'succeeded', 'failed')),
    "request_key" TEXT,
    "requested_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "started_at" TIMESTAMPTZ,
    "finished_at" TIMESTAMPTZ,
    "model_count" INTEGER,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lease_token" TEXT,
    "lease_expires_at" TIMESTAMPTZ,
    UNIQUE ("provider_id", "request_key")
);

CREATE INDEX "LiteLLM_ProviderCatalogSyncRun_provider_id_requested_at_idx"
    ON "LiteLLM_ProviderCatalogSyncRun" ("provider_id", "requested_at" DESC);

CREATE UNIQUE INDEX "LiteLLM_ProviderCatalogSyncRun_running_provider_idx"
    ON "LiteLLM_ProviderCatalogSyncRun" ("provider_id") WHERE "status" = 'running';

CREATE INDEX "LiteLLM_ProviderCatalogSyncRun_active_provider_idx"
    ON "LiteLLM_ProviderCatalogSyncRun" ("provider_id", "requested_at", "id")
    WHERE "status" IN ('queued', 'running');
