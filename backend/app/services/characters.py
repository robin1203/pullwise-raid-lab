"""캐릭터 검색과 킬 기록 조회."""

import time
from typing import Any

from app.services.catalog import DAY, Catalog
from app.wcl import queries
from app.wcl.client import WclClient

SEARCH_CHUNK = 50  # 한 요청에 넣는 서버 수
KILLS_TTL = 10 * 60


def report_url(code: str, fight_id: int | None) -> str:
    url = f"https://www.warcraftlogs.com/reports/{code}"
    return f"{url}#fight={fight_id}" if fight_id is not None else url


async def search_characters(
    wcl: WclClient, catalog: Catalog, region_code: str, name: str
) -> list[dict[str, Any]]:
    """WCL API 에는 이름으로만 찾는 검색이 없어서, 지역의 모든 서버에서 같은 이름을 조회한다."""
    name = name.strip()
    if not name:
        return []
    region = await catalog.region(region_code)
    servers = await catalog.servers(region["id"])
    classes = {c["id"]: c for c in await catalog.classes()}

    found: dict[int, dict[str, Any]] = {}
    for start in range(0, len(servers), SEARCH_CHUNK):
        chunk = servers[start : start + SEARCH_CHUNK]
        variables: dict[str, Any] = {"name": name, "region": region["slug"]}
        variables.update({f"s{i}": s["slug"] for i, s in enumerate(chunk)})
        data = await wcl.query(
            queries.character_search(len(chunk)),
            variables,
            cache_ttl=DAY,
            allow_partial=True,
        )
        for char in (data.get("characterData") or {}).values():
            if char and char.get("id") not in found:
                found[char["id"]] = char

    results = []
    for char in found.values():
        cls = classes.get(char.get("classID"))
        results.append(
            {
                "id": char["id"],
                "name": char["name"],
                "level": char.get("level"),
                "hidden": char.get("hidden", False),
                "server": char["server"],
                "region": region["compactName"],
                "classId": char.get("classID"),
                "className": cls["name"] if cls else None,
                "classSlug": cls["slug"] if cls else None,
                "label": f'{char["name"]}-{char["server"]["name"]}',
            }
        )
    results.sort(key=lambda c: (-(c["level"] or 0), c["label"]))
    return results


def normalize_rank(rank: dict[str, Any], encounter: dict[str, Any]) -> dict[str, Any]:
    report = rank.get("report") or {}
    return {
        "encounterId": encounter["id"],
        "encounterName": encounter.get("name"),
        "reportCode": report.get("code"),
        "fightId": report.get("fightID"),
        "url": report_url(report.get("code", ""), report.get("fightID")),
        "startTime": rank.get("startTime"),
        "durationMs": rank.get("duration"),
        "amount": rank.get("amount"),
        "rankPercent": rank.get("rankPercent"),
        "spec": rank.get("spec"),
        "bracket": rank.get("bracketData"),
    }


async def character_kills(
    wcl: WclClient,
    character_id: int,
    encounters: list[dict[str, Any]],
    difficulty: int | None,
    metric: str,
    partition: int | None = None,
    days: int | None = None,
) -> dict[str, Any]:
    """캐릭터의 랭킹 기록(=랭킹에 오른 킬)을 보스별로 모아 최신순으로 돌려준다."""
    variables: dict[str, Any] = {
        "characterId": character_id,
        "difficulty": difficulty,
        "metric": metric,
        "partition": partition,
    }
    variables.update({f"e{i}": e["id"] for i, e in enumerate(encounters)})
    data = await wcl.query(
        queries.character_encounter_rankings(len(encounters)),
        variables,
        cache_ttl=KILLS_TTL,
    )
    character = (data.get("characterData") or {}).get("character")
    if not character:
        return {"character": None, "kills": []}

    kills = []
    for i, encounter in enumerate(encounters):
        rankings = character.get(f"e{i}") or {}
        for rank in rankings.get("ranks") or []:
            kills.append(normalize_rank(rank, encounter))

    if days:
        since = (time.time() - days * 86400) * 1000
        kills = [k for k in kills if (k["startTime"] or 0) >= since]
    kills.sort(key=lambda k: -(k["startTime"] or 0))
    return {
        "character": {k: character.get(k) for k in ("id", "name", "classID", "server")},
        "kills": kills,
    }
