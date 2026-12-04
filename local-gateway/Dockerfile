FROM ghcr.io/berriai/litellm:v1.111.1@sha256:83ead050a8e93842f3468a6cad3c43a0abb267915cdc84a0db8354cfd42dfd7c

USER 0:0
COPY patch_litellm_1_111_1.py /tmp/patch_litellm_1_111_1.py
COPY --from=litellm_source /proxy/common_utils/credential_hydration.py /tmp/model-discovery-source/common_utils/credential_hydration.py
COPY --from=litellm_source /proxy/credential_endpoints/endpoints.py /proxy/credential_endpoints/model_discovery.py /tmp/model-discovery-source/credential_endpoints/
COPY --from=litellm_source /proxy/provider_catalog/ /tmp/provider-catalog-source/
COPY --from=prisma_source /schema.prisma /tmp/provider-catalog-prisma/schema.prisma
COPY --from=prisma_source /migrations/20261204000000_provider_catalog/ /tmp/provider-catalog-prisma/migrations/20261204000000_provider_catalog/
COPY --from=prisma_source /migrations/20261204000100_provider_catalog_sync/ /tmp/provider-catalog-prisma/migrations/20261204000100_provider_catalog_sync/
RUN python /tmp/patch_litellm_1_111_1.py && \
    grep -Fq 'location / { return 404; }' /etc/nginx/nginx.conf && \
    sed -i 's|location / { return 404; }|location / { client_max_body_size 11m; proxy_pass http://gateway:4000; proxy_http_version 1.1; proxy_set_header Host $http_host; proxy_set_header X-Forwarded-Proto $scheme; proxy_buffering off; }|' /etc/nginx/nginx.conf && \
    rm /tmp/patch_litellm_1_111_1.py \
       /tmp/model-discovery-source/common_utils/credential_hydration.py \
       /tmp/model-discovery-source/credential_endpoints/endpoints.py \
        /tmp/model-discovery-source/credential_endpoints/model_discovery.py && \
    rm -r /tmp/provider-catalog-source /tmp/provider-catalog-prisma
USER 65532:65532
