from __future__ import annotations

import os
import ssl
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from enum import Enum
from hmac import compare_digest
from types import MappingProxyType
from typing import Annotated, Final, Literal, NoReturn, TypeVar
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Path, Request, Response, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError
from typing_extensions import assert_never

_UPSTREAM_PATH: Final = "/api/integrations/v1/teams"
_NO_STORE: Final = MappingProxyType({"Cache-Control": "no-store"})
_TEAM_ID: Final = r"^[A-Za-z0-9_-]{1,128}$"
_BEARER: Final = HTTPBearer(auto_error=False)


class TeamSummary(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True)

    id: str = Field(pattern=_TEAM_ID)
    name: str
    status: Literal["active", "archived"]
    revision: int = Field(ge=0)
    member_count: int = Field(alias="memberCount", ge=0)


class TeamMember(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True)

    user_id: str = Field(alias="userId", min_length=1)
    name: str
    role: Literal["admin", "member"]


class TeamDetails(TeamSummary):
    members: tuple[TeamMember, ...]


class TeamList(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True)

    issuer: str
    items: tuple[TeamSummary, ...]


class TeamDetail(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True)

    issuer: str
    team: TeamDetails


class DirectoryFailure(Enum):
    DENIED = "TEAM_DIRECTORY_DENIED"
    NOT_FOUND = "TEAM_NOT_FOUND"
    UNAVAILABLE = "TEAM_DIRECTORY_UNAVAILABLE"


DirectoryResponse = TypeVar("DirectoryResponse", TeamList, TeamDetail)


class TeamDirectory:
    def __init__(self, client: httpx.AsyncClient, issuer: str, token: SecretStr) -> None:
        self._client = client
        self._issuer = issuer
        self._token = token

    async def _read(self, path: str, model: type[DirectoryResponse]) -> DirectoryResponse | DirectoryFailure:
        try:
            response: Final = await self._client.get(
                path, headers={"Authorization": "Bearer " + self._token.get_secret_value()}
            )
            if response.status_code == 403:
                return DirectoryFailure.DENIED
            if response.status_code == 404:
                return DirectoryFailure.NOT_FOUND
            if response.status_code != 200:
                return DirectoryFailure.UNAVAILABLE
            result: Final = model.model_validate_json(response.content)
        except (httpx.HTTPError, ValidationError):
            return DirectoryFailure.UNAVAILABLE
        if result.issuer != self._issuer:
            return DirectoryFailure.UNAVAILABLE
        return result

    async def list_teams(self) -> TeamList | DirectoryFailure:
        return await self._read(_UPSTREAM_PATH, TeamList)

    async def read_team(self, team_id: str) -> TeamDetail | DirectoryFailure:
        result: Final = await self._read(f"{_UPSTREAM_PATH}/{team_id}", TeamDetail)
        if isinstance(result, DirectoryFailure):
            return result
        team: Final = result.team
        distinct_members: Final = frozenset(member.user_id for member in team.members)
        if team.id != team_id or not (team.member_count == len(team.members) == len(distinct_members)):
            return DirectoryFailure.UNAVAILABLE
        return result


def _raise_public(failure: DirectoryFailure) -> NoReturn:
    match failure:
        case DirectoryFailure.DENIED:
            raise HTTPException(403, failure.value, headers=_NO_STORE)
        case DirectoryFailure.NOT_FOUND:
            raise HTTPException(404, failure.value, headers=_NO_STORE)
        case DirectoryFailure.UNAVAILABLE:
            raise HTTPException(503, failure.value, headers=_NO_STORE)
    assert_never(failure)


def _active_directory(request: Request) -> TeamDirectory:
    directory: Final[object] = getattr(request.app.state, "user_center_team_directory", None)
    if isinstance(directory, TeamDirectory):
        return directory
    _raise_public(DirectoryFailure.UNAVAILABLE)


def directory_router(read_token: SecretStr) -> APIRouter:
    async def authorize(credentials: Annotated[HTTPAuthorizationCredentials | None, Security(_BEARER)]) -> None:
        if credentials is None or not compare_digest(
            credentials.credentials.encode(), read_token.get_secret_value().encode()
        ):
            raise HTTPException(
                401, "TEAM_DIRECTORY_UNAUTHORIZED", headers={"WWW-Authenticate": "Bearer", **_NO_STORE}
            )

    router: Final = APIRouter(prefix="/user-center/v1/teams", dependencies=[Depends(authorize)])

    @router.get("", response_model=TeamList, responses={401: {}, 403: {}, 503: {}})
    async def list_teams(
        response: Response, directory: Annotated[TeamDirectory, Depends(_active_directory)]
    ) -> TeamList:
        response.headers["Cache-Control"] = "no-store"
        result: Final = await directory.list_teams()
        if isinstance(result, TeamList):
            return result
        _raise_public(result)

    @router.get("/{team_id}", response_model=TeamDetail, responses={401: {}, 403: {}, 404: {}, 503: {}})
    async def read_team(
        team_id: Annotated[str, Path(pattern=_TEAM_ID)],
        response: Response,
        directory: Annotated[TeamDirectory, Depends(_active_directory)],
    ) -> TeamDetail:
        response.headers["Cache-Control"] = "no-store"
        result: Final = await directory.read_team(team_id)
        if isinstance(result, TeamDetail):
            return result
        _raise_public(result)

    return router


@asynccontextmanager
async def _directory_client(origin: str, ca_file: str | None) -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(
        base_url=origin,
        verify=ssl.create_default_context(cafile=ca_file),
        follow_redirects=False,
        trust_env=False,
        timeout=5.0,
    ) as client:
        yield client


def create_app() -> FastAPI:
    from litellm.proxy.proxy_server import app

    origin: Final = os.environ["USER_CENTER_TEAM_DIRECTORY_ORIGIN"]
    parsed: Final = urlsplit(origin)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("User Center team directory requires an HTTPS origin")
    issuer: Final = os.environ["USER_CENTER_TEAM_DIRECTORY_ISSUER"]
    service_token: Final = SecretStr(os.environ["USER_CENTER_TEAM_DIRECTORY_TOKEN"])
    read_token: Final = SecretStr(os.environ["LITELLM_TEAM_DIRECTORY_READ_TOKEN"])
    if (
        len(service_token.get_secret_value()) < 32
        or len(read_token.get_secret_value()) < 32
        or service_token == read_token
    ):
        raise ValueError("Team directory requires distinct service credentials")

    ca_file: Final = os.environ.get("USER_CENTER_TEAM_DIRECTORY_CA_FILE")
    original_lifespan: Final = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(running: FastAPI) -> AsyncIterator[dict[str, object] | None]:
        async with original_lifespan(running) as state, _directory_client(origin, ca_file) as client:
            running.state.user_center_team_directory = TeamDirectory(client, issuer, service_token)
            try:
                yield state
            finally:
                del running.state.user_center_team_directory

    app.router.lifespan_context = lifespan
    app.include_router(directory_router(read_token))
    return app
