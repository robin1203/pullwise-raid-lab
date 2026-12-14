"""Warcraft Logs API v2 클라이언트.

인증: OAuth2 client credentials. 토큰 엔드포인트에 HTTP Basic(client_id:client_secret)으로
grant_type=client_credentials 를 POST 하고, 받은 access_token 을 GraphQL 요청의
Authorization: Bearer 헤더에 넣는다. (RPGLogs 공식 SDK의 downloadSchema.ts / testHelpers.ts 와 같은 방식)
"""

import json
import time
from typing import Any

import httpx

from app.cache import JsonCache


class WclError(Exception):
    """Warcraft Logs API 호출 실패."""


class WclNotConfigured(WclError):
    pass


class WclAuthError(WclError):
    pass


class WclRateLimited(WclError):
    pass


def _oauth_error(resp: httpx.Response) -> str:
    """토큰 엔드포인트가 돌려준 OAuth 오류 코드(예: invalid_client)를 덧붙인다. 비밀값은 들어 있지 않다."""
    try:
        body = resp.json()
    except ValueError:
        return ""
    if not isinstance(body, dict):
        return ""
    parts = [str(body[k]) for k in ("error", "error_description", "message") if body.get(k)]
    return f", {': '.join(parts)}" if parts else ""


class WclClient:
    def __init__(
        self,
        client_id: str,
        client_secret: str,
        token_url: str,
        api_url: str,
        cache: JsonCache | None = None,
        http: httpx.AsyncClient | None = None,
        access_token: str = "",
    ):
        self._client_id = client_id
        self._client_secret = client_secret
        self._token_url = token_url
        self._api_url = api_url
        self._cache = cache
        self._http = http or httpx.AsyncClient(timeout=30)
        self._fixed_token = access_token or None
        self._token: str | None = None
        self._token_expires_at: float | None = None

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _get_token(self) -> str:
        if self._fixed_token:
            return self._fixed_token
        if not (self._client_id and self._client_secret):
            raise WclNotConfigured(
                "WCL_CLIENT_ID / WCL_CLIENT_SECRET 이 .env 에 설정되어 있지 않습니다."
            )
        if self._token and (
            self._token_expires_at is None or time.time() < self._token_expires_at
        ):
            return self._token

        resp = await self._http.post(
            self._token_url,
            auth=(self._client_id, self._client_secret),
            data={"grant_type": "client_credentials"},
        )
        if resp.status_code != 200:
            raise WclAuthError(
                f"토큰 발급 실패 (HTTP {resp.status_code}{_oauth_error(resp)})."
                " 클라이언트 ID/시크릿을 확인하세요."
            )
        body = resp.json()
        token = body.get("access_token")
        if not token:
            raise WclAuthError("토큰 응답에 access_token 이 없습니다.")
        self._token = token
        expires_in = body.get("expires_in")
        # 만료 1분 전에 미리 갱신한다. expires_in 이 없으면 401 을 받을 때 갱신한다.
        self._token_expires_at = (
            time.time() + float(expires_in) - 60 if expires_in else None
        )
        return token

    async def query(
        self,
        query: str,
        variables: dict[str, Any] | None = None,
        cache_ttl: float | None = None,
        allow_partial: bool = False,
    ) -> dict[str, Any]:
        """GraphQL 쿼리를 보내고 data 를 돌려준다.

        allow_partial=True 이면 일부 필드에 오류가 있어도 data 가 있으면 그대로 쓴다
        (여러 서버를 한 번에 조회하는 캐릭터 검색처럼, 없는 항목이 섞여도 되는 경우).
        """
        variables = variables or {}
        cache_key = None
        if self._cache is not None and cache_ttl:
            cache_key = json.dumps(
                {"q": " ".join(query.split()), "v": variables}, sort_keys=True
            )
            cached = self._cache.get(cache_key, cache_ttl)
            if cached is not None:
                return cached

        data = await self._post(query, variables, retry_auth=True, allow_partial=allow_partial)
        if cache_key is not None:
            self._cache.set(cache_key, data)
        return data

    async def _post(
        self,
        query: str,
        variables: dict[str, Any],
        retry_auth: bool,
        allow_partial: bool = False,
    ) -> dict[str, Any]:
        token = await self._get_token()
        resp = await self._http.post(
            self._api_url,
            json={"query": query, "variables": variables},
            headers={"Authorization": f"Bearer {token}"},
        )
        if resp.status_code == 401 and retry_auth:
            self._token = None
            return await self._post(
                query, variables, retry_auth=False, allow_partial=allow_partial
            )
        if resp.status_code == 429:
            raise WclRateLimited(
                "Warcraft Logs API 사용량 한도를 넘었습니다. 잠시 후 다시 시도하세요."
            )
        if resp.status_code != 200:
            raise WclError(f"Warcraft Logs API 오류 (HTTP {resp.status_code})")
        body = resp.json()
        if body.get("errors") and not (allow_partial and body.get("data")):
            messages = "; ".join(e.get("message", "?") for e in body["errors"])
            raise WclError(f"Warcraft Logs API 오류: {messages}")
        return body.get("data") or {}
