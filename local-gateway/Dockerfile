FROM ghcr.io/berriai/litellm:v1.111.1@sha256:83ead050a8e93842f3468a6cad3c43a0abb267915cdc84a0db8354cfd42dfd7c

USER 0:0
COPY patch_litellm_1_111_1.py /tmp/patch_litellm_1_111_1.py
RUN python /tmp/patch_litellm_1_111_1.py && \
    grep -Fq 'location / { return 404; }' /etc/nginx/nginx.conf && \
    sed -i 's|location / { return 404; }|location / { client_max_body_size 11m; proxy_pass http://gateway:4000; proxy_http_version 1.1; proxy_set_header Host $http_host; proxy_set_header X-Forwarded-Proto $scheme; proxy_buffering off; }|' /etc/nginx/nginx.conf && \
    rm /tmp/patch_litellm_1_111_1.py
USER 65532:65532
