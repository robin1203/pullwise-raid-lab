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
