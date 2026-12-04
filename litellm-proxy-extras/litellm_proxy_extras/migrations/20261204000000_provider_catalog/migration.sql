CREATE TABLE "LiteLLM_ProviderCatalog" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "api_base" TEXT,
    "credential_name" TEXT,
    "sync_interval_minutes" INTEGER,
    "next_sync_at" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "LiteLLM_ProviderCatalog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LiteLLM_ProviderCatalog_sync_interval_check" CHECK ("sync_interval_minutes" BETWEEN 1 AND 525600),
    CONSTRAINT "LiteLLM_ProviderCatalog_version_check" CHECK ("version" > 0)
);

CREATE INDEX "LiteLLM_ProviderCatalog_provider_credential_name_api_base_idx"
    ON "LiteLLM_ProviderCatalog" ("provider", "credential_name", "api_base");

CREATE TABLE "LiteLLM_ProviderCatalogModel" (
    "provider_id" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "manual_data" JSONB NOT NULL DEFAULT '{}',
    "upstream_data" JSONB NOT NULL DEFAULT '{}',
    "upstream_present" BOOLEAN,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "LiteLLM_ProviderCatalogModel_pkey" PRIMARY KEY ("provider_id", "model_id"),
    CONSTRAINT "LiteLLM_ProviderCatalogModel_provider_id_fkey" FOREIGN KEY ("provider_id")
        REFERENCES "LiteLLM_ProviderCatalog" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LiteLLM_ProviderCatalogModel_version_check" CHECK ("version" >= 0)
);
