from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Final
from unittest import IsolatedAsyncioTestCase

import httpx
from fastapi import FastAPI
from pydantic import SecretStr

from user_center_team_directory import TeamDirectory, directory_router

_ISSUER: Final = "https://center.example.test/api/auth"
_CLIENT_AUTH: Final = "Bearer client-credential-for-tests"
_SERVICE_AUTH: Final = "Bearer center-credential-for-tests"


@asynccontextmanager
async def _gateway(handler: Callable[[httpx.Request], httpx.Response]) -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(
        base_url="https://center.example.test", transport=httpx.MockTransport(handler)
    ) as upstream:
        app: Final = FastAPI()
        app.state.user_center_team_directory = TeamDirectory(
            upstream, _ISSUER, SecretStr(_SERVICE_AUTH.removeprefix("Bearer "))
        )
        app.include_router(directory_router(SecretStr(_CLIENT_AUTH.removeprefix("Bearer "))))
        async with httpx.AsyncClient(base_url="http://gateway", transport=httpx.ASGITransport(app=app)) as client:
            yield client


class TestTeamDirectory(IsolatedAsyncioTestCase):
    async def test_gates_reads_and_prohibits_team_mutation(self) -> None:
        def unexpected(request: httpx.Request) -> httpx.Response:
            raise AssertionError(f"Unexpected upstream request: {request.method} {request.url.path}")

        async with _gateway(unexpected) as client:
            denied: Final = await client.get("/user-center/v1/teams", headers={"Authorization": _SERVICE_AUTH})
            unauthorized: Final = await client.get("/user-center/v1/teams/example-team")
            unsupported: Final = await client.post("/user-center/v1/teams", headers={"Authorization": _CLIENT_AUTH})
        self.assertEqual(denied.status_code, 401)
        self.assertEqual(unauthorized.headers["WWW-Authenticate"], "Bearer")
        self.assertEqual(unsupported.status_code, 405)

    async def test_reads_live_contract_and_only_returns_directory_fields(self) -> None:
        team: Final = {
            "id": "example-team", "name": "Example team", "status": "active", "revision": 3, "memberCount": 2,
        }
        members: Final = [
            {"userId": "user-1", "name": "One", "role": "admin"},
            {"userId": "user-2", "name": "Two", "role": "member"},
        ]

        def upstream(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.method, "GET")
            self.assertEqual(request.headers["Authorization"], _SERVICE_AUTH)
            self.assertEqual(request.url.host, "center.example.test")
            if request.url.path == "/api/integrations/v1/teams":
                return httpx.Response(200, json={"issuer": _ISSUER, "items": [{**team, "internalField": 7}]})
            self.assertEqual(request.url.path, "/api/integrations/v1/teams/example-team")
            return httpx.Response(200, json={"issuer": _ISSUER, "team": {**team, "members": members}})

        async with _gateway(upstream) as client:
            listing: Final = await client.get("/user-center/v1/teams", headers={"Authorization": _CLIENT_AUTH})
            details: Final = await client.get(
                "/user-center/v1/teams/example-team", headers={"Authorization": _CLIENT_AUTH}
            )
        self.assertEqual(listing.json(), {"issuer": _ISSUER, "items": [team]})
        self.assertEqual(details.json(), {"issuer": _ISSUER, "team": {**team, "members": members}})
        self.assertEqual(details.headers["Cache-Control"], "no-store")

    async def test_fails_closed_on_bad_upstream_responses(self) -> None:
        example_team: Final = {
            "id": "bad-issuer", "name": "Example team", "status": "active", "revision": 1,
            "memberCount": 0, "members": [],
        }

        def upstream(request: httpx.Request) -> httpx.Response:
            match request.url.path.rsplit("/", 1)[-1]:
                case "denied":
                    return httpx.Response(403)
                case "missing":
                    return httpx.Response(404)
                case "upstream-auth":
                    return httpx.Response(401)
                case "bad-issuer":
                    return httpx.Response(
                        200, json={"issuer": "https://different.example/api/auth", "team": example_team}
                    )
                case "wrong-team":
                    return httpx.Response(200, json={"issuer": _ISSUER, "team": {**example_team, "id": "unrequested"}})
                case "wrong-count":
                    return httpx.Response(
                        200, json={"issuer": _ISSUER, "team": {**example_team, "id": "wrong-count", "memberCount": 1}}
                    )
                case "duplicate-user":
                    member: Final = {"userId": "user-1", "name": "One", "role": "admin"}
                    body: Final = {
                        **example_team, "id": "duplicate-user", "memberCount": 2, "members": [member, member],
                    }
                    return httpx.Response(200, json={"issuer": _ISSUER, "team": body})
                case _:
                    return httpx.Response(200, text="not JSON")

        async with _gateway(upstream) as client:
            for team, status in (
                ("denied", 403), ("missing", 404), ("upstream-auth", 503), ("bad-issuer", 503),
                ("bad-payload", 503), ("wrong-team", 503), ("wrong-count", 503), ("duplicate-user", 503),
            ):
                with self.subTest(team=team):
                    response = await client.get(
                        f"/user-center/v1/teams/{team}", headers={"Authorization": _CLIENT_AUTH}
                    )
                    self.assertEqual(response.status_code, status)
                    self.assertEqual(response.headers["Cache-Control"], "no-store")
