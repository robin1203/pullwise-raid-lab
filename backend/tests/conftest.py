import httpx
import pytest

from app.cache import JsonCache
from app.wcl.client import WclClient
from tests.fakes import API_URL, TOKEN_URL, FakeWcl


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def fake():
    return FakeWcl()


@pytest.fixture
def make_client(fake, tmp_path):
    def _make(client_id="id", client_secret="secret", cache=True):
        return WclClient(
            client_id, client_secret, TOKEN_URL, API_URL,
            cache=JsonCache(tmp_path / "cache") if cache else None,
            http=httpx.AsyncClient(transport=fake.transport()),
        )
    return _make
