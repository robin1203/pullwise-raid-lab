import pytest

from app.services import references
from app.services.catalog import Catalog, spec_slug
from app.services.characters import character_kills, search_characters
from tests.fakes import CLASSES, ZONES

pytestmark = pytest.mark.anyio


async def test_search_finds_name_on_every_server(fake, make_client):
    wcl = make_client()
    results = await search_characters(wcl, Catalog(wcl), "KR", " 민트포도팩 ")
    assert [r["label"] for r in results] == ["민트포도팩-서버119", "민트포도팩-서버7", "민트포도팩-서버55"]
    assert results[0]["className"] == "Demon Hunter"
    assert results[0]["region"] == "KR"
    searches = [b for _, b in fake.graphql_requests if "CharacterSearch" in b["query"]]
    # 120개 서버를 50개씩 3번에 나눠 조회한다
    assert len(searches) == 3
    assert all(b["variables"]["region"] == "kr" for b in searches)


async def test_search_unknown_name_returns_empty(make_client):
    wcl = make_client()
    assert await search_characters(wcl, Catalog(wcl), "kr", "없는캐릭") == []


async def test_zones_default_to_latest_expansion(make_client):
    wcl = make_client()
    data = await Catalog(wcl).zones()
    assert data["expansion"]["id"] == 7
    assert [z["bracketKind"] for z in data["zones"]] == ["itemLevel", "keystone"]


async def test_kills_merge_encounters_newest_first(fake, make_client):
    wcl = make_client()
    result = await character_kills(wcl, 9007, ZONES[0]["encounters"], 5, "dps")
    assert [k["reportCode"] for k in result["kills"]] == ["CCC", "AAA", "BBB"]
    first = result["kills"][0]
    assert first["encounterName"] == "Boss Two"
    assert first["url"] == "https://www.warcraftlogs.com/reports/CCC#fight=9"
    assert first["bracket"] == 655


async def test_kills_days_filter(fake, make_client, monkeypatch):
    monkeypatch.setattr("app.services.characters.time.time", lambda: fake.now_ms / 1000)
    wcl = make_client()
    result = await character_kills(wcl, 9007, ZONES[0]["encounters"], 5, "dps", days=7)
    assert [k["reportCode"] for k in result["kills"]] == ["CCC", "AAA"]


def test_spec_slug():
    hunter = CLASSES[1]
    assert spec_slug(hunter, "Beast Mastery") == "BeastMastery"
    assert spec_slug(hunter, "BeastMastery") == "BeastMastery"
    assert spec_slug(None, "Beast Mastery") == "BeastMastery"


def test_similarity_weights():
    s = references.similarity({"durationMs": 330_000, "bracket": 13}, 300_000, 12, "keystone")
    assert s == {"score": 0.2, "durationDiffPct": 10.0, "bracketDiff": 1}
    s = references.similarity({"durationMs": 300_000, "bracket": 655}, 300_000, 650, "itemLevel")
    assert s["score"] == 0.1


async def test_reference_candidates_sorted_by_similarity(fake, make_client):
    wcl = make_client()
    result = await references.reference_candidates(
        wcl, encounter_id=3001, difficulty=5, metric="dps", class_slug="DemonHunter",
        spec_slug="Havoc", server_region=None, partition=None, pages=3,
        ref_duration_ms=300_000, ref_bracket=650, kind="itemLevel",
    )
    assert [c["name"] for c in result["candidates"]] == ["Close", "Top", "Slow"]
    assert [c["rank"] for c in result["candidates"]] == [2, 1, 3]
    # 2페이지에서 hasMorePages=False 이므로 3페이지는 요청하지 않는다
    calls = [b for _, b in fake.graphql_requests if "EncounterCharacterRankings" in b["query"]]
    assert [b["variables"]["page"] for b in calls] == [1, 2]
    assert calls[0]["variables"]["className"] == "DemonHunter"
