import pytest
from fastapi.testclient import TestClient

from app import main
from app.config import Settings


@pytest.fixture
def api(make_client, monkeypatch):
    monkeypatch.setattr(main, "get_settings", lambda: Settings(wcl_client_id="id", wcl_client_secret="s"))
    with TestClient(main.app) as client:
        main.app.dependency_overrides[main.get_wcl] = lambda: make_client()
        yield client
        main.app.dependency_overrides.clear()


def test_status(api):
    body = api.get("/api/status").json()
    assert body["configured"] is True
    assert body["rateLimit"]["limitPerHour"] == 3600


def test_status_not_configured(monkeypatch):
    monkeypatch.setattr(main, "get_settings", lambda: Settings(wcl_client_id="", wcl_client_secret=""))
    with TestClient(main.app) as client:
        assert client.get("/api/status").json() == {"configured": False, "rateLimit": None}


def test_not_configured_error_is_503(make_client, monkeypatch):
    with TestClient(main.app) as client:
        main.app.dependency_overrides[main.get_wcl] = lambda: make_client(client_id="", client_secret="")
        resp = client.get("/api/regions")
        main.app.dependency_overrides.clear()
    assert resp.status_code == 503
    assert ".env" in resp.json()["detail"]


def test_search_endpoint(api):
    body = api.get("/api/characters/search", params={"region": "KR", "name": "민트포도팩"}).json()
    assert body[0]["label"] == "민트포도팩-서버119"


def test_kills_endpoint_single_boss(api):
    body = api.get("/api/characters/9007/kills",
                   params={"zone_id": 50, "difficulty": 5, "encounter_id": 3001}).json()
    assert body["bracketKind"] == "itemLevel"
    assert [k["reportCode"] for k in body["kills"]] == ["AAA", "BBB"]


def test_kills_endpoint_unknown_zone(api):
    assert api.get("/api/characters/9007/kills", params={"zone_id": 999}).status_code == 404


def test_references_endpoint(api):
    body = api.get("/api/references", params={
        "encounter_id": 3001, "class_id": 12, "spec": "Havoc", "difficulty": 5,
        "ref_duration_ms": 300000, "ref_bracket": 650, "region": "KR",
    }).json()
    assert body["candidates"][0]["name"] == "Close"
