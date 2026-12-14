import pytest

from app.wcl.client import WclError, WclNotConfigured
from tests.fakes import basic_auth

pytestmark = pytest.mark.anyio


async def test_token_uses_basic_auth_and_client_credentials(fake, make_client):
    wcl = make_client()
    await wcl.query("query RateLimit { rateLimitData { limitPerHour } }")
    (token_req,) = fake.token_requests
    assert basic_auth(token_req) == ("id", "secret")
    assert token_req.content == b"grant_type=client_credentials"
    gql_req, _ = fake.graphql_requests[0]
    assert gql_req.headers["authorization"] == "Bearer tok1"


async def test_token_is_reused(fake, make_client):
    wcl = make_client(cache=False)
    await wcl.query("query RateLimit { x }")
    await wcl.query("query RateLimit { x }")
    assert len(fake.token_requests) == 1
    assert len(fake.graphql_requests) == 2


async def test_401_refreshes_token_once(fake, make_client):
    wcl = make_client(cache=False)
    await wcl.query("query RateLimit { x }")
    fake.fail_next_with_401 = True
    await wcl.query("query RateLimit { x }")
    assert len(fake.token_requests) == 2
    assert fake.graphql_requests[-1][0].headers["authorization"] == "Bearer tok2"


async def test_missing_credentials(make_client):
    with pytest.raises(WclNotConfigured):
        await make_client(client_id="", client_secret="").query("query RateLimit { x }")


async def test_graphql_errors_raise(fake, make_client):
    fake.errors = [{"message": "Unknown field"}]
    with pytest.raises(WclError, match="Unknown field"):
        await make_client().query("query RateLimit { x }")


async def test_cache_avoids_second_request(fake, make_client):
    wcl = make_client()
    a = await wcl.query("query RateLimit { x }", cache_ttl=60)
    b = await wcl.query("query RateLimit { x }", cache_ttl=60)
    assert a == b
    assert len(fake.graphql_requests) == 1


async def test_token_error_includes_oauth_error_code(make_client):
    import httpx

    from app.wcl.client import WclAuthError, WclClient
    from tests.fakes import API_URL, TOKEN_URL

    def handler(request):
        return httpx.Response(401, json={"error": "invalid_client", "error_description": "Client authentication failed"})

    wcl = WclClient("id", "bad", TOKEN_URL, API_URL, http=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    with pytest.raises(WclAuthError, match="HTTP 401, invalid_client: Client authentication failed"):
        await wcl.query("query RateLimit { x }")


def test_settings_strip_quotes_and_spaces():
    from app.config import Settings

    s = Settings(wcl_client_id=' "abc" ', wcl_client_secret="xyz\n")
    assert (s.wcl_client_id, s.wcl_client_secret) == ("abc", "xyz")


async def test_fixed_access_token_skips_oauth(fake):
    import httpx

    from app.wcl.client import WclClient
    from tests.fakes import API_URL, TOKEN_URL

    wcl = WclClient("", "", TOKEN_URL, API_URL, http=httpx.AsyncClient(transport=fake.transport()),
                    access_token="given")
    await wcl.query("query RateLimit { x }")
    assert fake.token_requests == []
    assert fake.graphql_requests[0][0].headers["authorization"] == "Bearer given"
