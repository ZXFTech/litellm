import ast
import re
import shutil
from functools import reduce
from importlib.metadata import version
from itertools import chain
from pathlib import Path
from sysconfig import get_path
from types import MappingProxyType
from typing import Final


LITELLM_VERSION: Final = "1.111.1"
MODEL_DISCOVERY_SOURCE: Final = Path("/tmp/model-discovery-source")
PROVIDER_CATALOG_SOURCE: Final = Path("/tmp/provider-catalog-source")
PROVIDER_CATALOG_PRISMA: Final = Path("/tmp/provider-catalog-prisma")
CREDENTIAL_ENDPOINTS: Final = "credential_endpoints/endpoints.py"
CREDENTIAL_HYDRATION: Final = "common_utils/credential_hydration.py"
MODEL_DISCOVERY: Final = "credential_endpoints/model_discovery.py"
PRICING_FIELDS: Final = (
    (
        "cache_creation_input_token_cost_above_272k_tokens",
        "",
        (
            "cache_creation_input_token_cost_above_512k_tokens",
            "cache_creation_input_token_cost_above_512k_tokens_priority",
        ),
    ),
    ("cache_read_input_token_cost_above_512k_tokens", "", ("cache_read_input_token_cost_above_512k_tokens_priority",)),
    (
        "input_cost_per_token_above_512k_tokens",
        "  # MiniMax-M3: prompts >512K priced at 2x input",
        ("input_cost_per_token_above_512k_tokens_priority",),
    ),
    (
        "output_cost_per_token_above_512k_tokens",
        "  # MiniMax-M3: prompts >512K priced at 2x output",
        ("output_cost_per_token_above_512k_tokens_priority",),
    ),
)


def pricing_replacements(name: str, note: str, additional_fields: tuple[str, ...]) -> tuple[tuple[str, str], ...]:
    model_info: Final = f"    {name}: float | None{note}\n"
    custom_pricing: Final = f"    {name}: float | None = None\n"
    return (
        (model_info, model_info + "".join(f"    {field}: ReadOnly[float | None]\n" for field in additional_fields)),
        (
            custom_pricing,
            custom_pricing + "".join(f"    {field}: float | None = None\n" for field in additional_fields),
        ),
    )


PRICING_REPLACEMENTS: Final = tuple(chain.from_iterable(pricing_replacements(*fields) for fields in PRICING_FIELDS))
REPLACEMENTS: Final = MappingProxyType({
    "proxy/_types.py": (
        ('    info_routes = [\n', '    info_routes = [\n        "/provider-catalog/models",\n'),
    ),
    "proxy/proxy_server.py": (
        (
            "from litellm.proxy.credential_endpoints.endpoints import router as credential_router\n",
            "from litellm.proxy.credential_endpoints.endpoints import router as credential_router\n"
            "from litellm.proxy.provider_catalog.endpoints import router as provider_catalog_router\n"
            "from litellm.proxy.provider_catalog.scheduler import register_provider_catalog_scheduler\n"
            "from litellm.proxy.provider_catalog.sync_endpoints import provider_catalog_sync_router\n",
        ),
        (
            "        attach_job_timing_logger(scheduler)\n",
            "        register_provider_catalog_scheduler(scheduler=scheduler, prisma_client=prisma_client)\n"
            "        attach_job_timing_logger(scheduler)\n",
        ),
        (
            "app.include_router(credential_router)\n",
            "app.include_router(credential_router)\n"
            "app.include_router(provider_catalog_router)\n"
            "app.include_router(provider_catalog_sync_router)\n",
        ),
    ),
    "litellm_core_utils/llm_cost_calc/utils.py": ((
        "        resolved_n: Final = n if n is not None else "
        "(len(completion_response.data) if completion_response.data else 0)\n",
        "        resolved_n: Final = (\n"
        "            len(completion_response.data or [])\n"
        "            if custom_llm_provider in litellm._custom_providers or n is None\n"
        "            else n\n"
        "        )\n",
    ),),
    "litellm_core_utils/litellm_logging.py": (
        (
            "    custom_model_info: ModelInfo | None = None\n",
            "    custom_model_info: ModelInfo | None = None\n"
            "    provider_catalog_model_info: ModelInfo | None = None\n",
        ),
        (
            "        custom_pricing: Final = self.custom_pricing_for(priced_result)\n",
            "        catalog_model_info: Final = (\n"
            "            None if self.spilled_over_ptu_for(priced_result) else self.provider_catalog_model_info\n"
            "        )\n"
            "        custom_pricing: Final = catalog_model_info is not None or self.custom_pricing_for(priced_result)\n",
        ),
        (
            '                "custom_cost_per_token": self.custom_cost_per_token if custom_pricing else None,\n'
            '                "custom_cost_per_second": self.custom_cost_per_second if custom_pricing else None,\n'
            '                "requested_model_info_override": self.custom_model_info if custom_pricing else None,\n',
            '                "custom_cost_per_token": (\n'
            "                    self.custom_cost_per_token if custom_pricing and catalog_model_info is None else None\n"
            "                ),\n"
            '                "custom_cost_per_second": (\n'
            "                    self.custom_cost_per_second if custom_pricing and catalog_model_info is None else None\n"
            "                ),\n"
            '                "requested_model_info_override": (\n'
            "                    catalog_model_info if catalog_model_info is not None else self.custom_model_info\n"
            "                ) if custom_pricing else None,\n",
        ),
    ),
    "types/utils.py": (
        *PRICING_REPLACEMENTS,
        (
            r'ABOVE_THRESHOLD_COST_KEY_PATTERN: Final = re.compile(r"_above_\d+k?_tokens(?:_batches)?$")',
            r'ABOVE_THRESHOLD_COST_KEY_PATTERN: Final = re.compile(r"_above_\d+k?_tokens(?:_batches|_priority)?$")',
        ),
    ),
    "llms/minimax/chat/transformation.py": (
        ("from typing import Final\n", "from typing import Final\nfrom urllib.parse import urlsplit, urlunsplit\n"),
        (
            '        base_url: Final = self.get_api_base(api_base=api_base).rstrip("/")\n',
            '        base_url: Final = self.get_api_base(api_base=api_base).rstrip("/")\n'
            "        parsed_base: Final = urlsplit(base_url)\n"
            '        if parsed_base.hostname in ("api.minimax.cn", "api.minimax.io", "api.minimaxi.com") and (\n'
            '            parsed_base.path.rstrip("/") in ("/anthropic", "/anthropic/v1", "/anthropic/v1/messages")\n'
            "        ):\n"
            '            return urlunsplit(parsed_base._replace(path="/v1/chat/completions"))\n',
        ),
    ),
    "utils.py": (
        (
            "        or custom_llm_provider in litellm.openai_compatible_providers\n",
            "        or custom_llm_provider in litellm.openai_compatible_providers\n"
            "        or custom_llm_provider in litellm._custom_providers\n",
        ),
        (
            "            from litellm.llms.github_copilot.per_user_auth import aattach_github_copilot_user_session\n",
            "            from litellm.llms.github_copilot.per_user_auth import aattach_github_copilot_user_session\n"
            "            from litellm.proxy.provider_catalog.pricing_runtime import resolve_request_catalog_pricing\n"
            "\n"
            "            logging_obj.provider_catalog_model_info = await resolve_request_catalog_pricing(kwargs, call_type)\n",
        ),
    ),
    "proxy/public_endpoints/public_endpoints.py": (
        (
            "from litellm.litellm_core_utils.get_blog_posts import (\n"
            "    BlogPostsResponse,\n"
            "    GetBlogPosts,\n"
            ")\n",
            "",
        ),
        (
            '''@router.get(
    "/public/litellm_blog_posts",
    tags=["public"],
    response_model=BlogPostsResponse,
)
async def get_litellm_blog_posts() -> BlogPostsResponse:
    """
    Public endpoint to get the latest LiteLLM blog posts, each with its RSS categories as ``tags``.

    Fetches the docs RSS feed with a 1-hour in-process cache.
    Falls back to the bundled local backup on any failure.
    """
    try:
        return BlogPostsResponse(
            posts=await GetBlogPosts.aget_blog_posts(url=litellm.blog_posts_url, fetch=_fetch_remote_bytes)
        )
    except Exception as e:
        verbose_logger.warning("LiteLLM: get_litellm_blog_posts endpoint fallback triggered: %s", str(e))
        return BlogPostsResponse(posts=GetBlogPosts.load_local_blog_posts())


''',
            "",
        ),
    ),
})


def prepare_overlay(path: Path, replacements: tuple[tuple[str, str], ...]) -> tuple[Path, str]:
    source: Final = path.read_text(encoding="utf-8")
    if any(source.count(before) != 1 for before, _ in replacements):
        raise SystemExit(f"Unexpected LiteLLM source at {path}")
    patched: Final = reduce(lambda current, change: current.replace(*change, 1), replacements, source)
    compile(patched, str(path), "exec")
    return path, patched


def async_definition(path: Path, name: str) -> str:
    source: Final = path.read_text(encoding="utf-8")
    definition: Final = next(
        node for node in ast.parse(source).body if isinstance(node, ast.AsyncFunctionDef) and node.name == name
    )
    first_line: Final = min((decorator.lineno for decorator in definition.decorator_list), default=definition.lineno)
    return "".join(source.splitlines(keepends=True)[first_line - 1 : definition.end_lineno]).rstrip()


def model_discovery_overlays(proxy_dir: Path) -> tuple[tuple[Path, str], ...]:
    hydration_name: Final = "hydrate_named_credential_authoritative"
    hydration_path: Final = proxy_dir / CREDENTIAL_HYDRATION
    old_hydration: Final = async_definition(hydration_path, hydration_name)
    new_hydration: Final = async_definition(MODEL_DISCOVERY_SOURCE / CREDENTIAL_HYDRATION, hydration_name)
    compatible_hydration: Final = new_hydration.replace("_decrypted(", "decrypted_credential(")
    route: Final = async_definition(
        MODEL_DISCOVERY_SOURCE / CREDENTIAL_ENDPOINTS, "get_credential_available_models"
    )
    route_anchor: Final = '@router.get(\n    "/credentials/by_name/{credential_name:path}",'
    fastapi_import: Final = "from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response, status"
    module: Final = (MODEL_DISCOVERY_SOURCE / MODEL_DISCOVERY).read_text(encoding="utf-8")
    compile(module, str(proxy_dir / MODEL_DISCOVERY), "exec")
    return (
        prepare_overlay(hydration_path, ((old_hydration, compatible_hydration),)),
        prepare_overlay(
            proxy_dir / CREDENTIAL_ENDPOINTS,
            (
                (
                    fastapi_import,
                    "import httpx\n"
                    + fastapi_import.replace("Path, Request", "Path, Query, Request")
                    + "\nfrom typing_extensions import assert_never",
                ),
                (
                    "from .user_provider_credentials import (",
                    "from .model_discovery import (DiscoveredModels, DiscoveryFailure, discover_credential_models, "
                    "model_discovery_http_client)\n"
                    "from .user_provider_credentials import (",
                ),
                (route_anchor, route + "\n\n\n" + route_anchor),
            ),
        ),
        (proxy_dir / MODEL_DISCOVERY, module),
    )


def install_provider_catalog(package_dir: Path) -> None:
    extras_dir: Final = package_dir.parent / "litellm_proxy_extras"
    schema_path: Final = extras_dir / "schema.prisma"
    base_schema: Final = schema_path.read_text(encoding="utf-8")
    new_schema: Final = (PROVIDER_CATALOG_PRISMA / "schema.prisma").read_text(encoding="utf-8")
    models: Final = re.findall(r"^model LiteLLM_ProviderCatalog\w* \{[\s\S]+?^\}", new_schema, re.MULTILINE)
    if len(models) != 3 or "model LiteLLM_ProviderCatalog " in base_schema:
        raise SystemExit("Unexpected provider catalog Prisma schema")
    schema_path.write_text(base_schema.rstrip() + "\n\n" + "\n\n".join(models) + "\n", encoding="utf-8")
    for migration in (PROVIDER_CATALOG_PRISMA / "migrations").iterdir():
        shutil.copytree(migration, extras_dir / "migrations" / migration.name)
    shutil.copytree(
        PROVIDER_CATALOG_SOURCE,
        package_dir / "proxy" / "provider_catalog",
        ignore=shutil.ignore_patterns("__pycache__"),
    )


def main() -> None:
    installed_version: Final = version("litellm")
    if installed_version != LITELLM_VERSION:
        raise SystemExit(f"Expected LiteLLM {LITELLM_VERSION}, found {installed_version}")
    package_dir: Final = Path(get_path("purelib")) / "litellm"
    overlays: Final = (
        *(prepare_overlay(package_dir / name, changes) for name, changes in REPLACEMENTS.items()),
        *model_discovery_overlays(package_dir / "proxy"),
    )
    for path, patched in overlays:
        path.write_text(patched, encoding="utf-8")
    install_provider_catalog(package_dir)


if __name__ == "__main__":
    main()
