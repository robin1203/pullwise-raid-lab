"""선택한 로그(리포트 + 전투 + 캐릭터)에서 분석 자료에 필요한 데이터를 모은다.

모든 시각은 전투 시작을 0으로 한 밀리초(ms)로 바꾼다.
"""

from collections import Counter
from typing import Any

from app.wcl import queries
from app.wcl.client import WclClient, WclError

KOREAN_LANGS = ("kr", "ko", "kokr", "ko-kr")
REPORT_TTL = 30 * 24 * 3600  # 지난 로그는 바뀌지 않으므로 오래 캐시한다
MAX_EVENT_PAGES = 50


def _norm_server(name: str | None) -> str:
    return (name or "").replace(" ", "").replace("'", "").lower()


def find_player(
    actors: list[dict[str, Any]], name: str, server: str | None
) -> dict[str, Any] | None:
    players = [a for a in actors if a.get("type", "Player") == "Player" and a.get("name") == name]
    if not players:
        return None
    if len(players) > 1 and server:
        same = [a for a in players if _norm_server(a.get("server")) == _norm_server(server)]
        if same:
            return same[0]
    return players[0]


async def _game_id_from_recent_reports(
    wcl: WclClient, character_id: int, name: str, server: str | None
) -> int | None:
    """이름을 바꾼 캐릭터: 최근 리포트에서 지금 이름으로 게임 고유 번호(GUID)를 알아낸다."""
    data = await wcl.query(
        queries.CHARACTER_RECENT_REPORTS, {"characterId": character_id}, cache_ttl=24 * 3600
    )
    character = (data.get("characterData") or {}).get("character") or {}
    for rep in ((character.get("recentReports") or {}).get("data") or []):
        players = await wcl.query(queries.REPORT_PLAYERS, {"code": rep["code"]}, cache_ttl=REPORT_TTL)
        actors = (((players.get("reportData") or {}).get("report") or {}).get("masterData") or {}).get("actors") or []
        found = find_player(actors, name, server)
        if found and found.get("gameID"):
            return found["gameID"]
    return None


async def resolve_player(
    wcl: WclClient,
    actors: list[dict[str, Any]],
    name: str,
    server: str | None,
    character_id: int | None,
) -> dict[str, Any]:
    """리포트의 플레이어 목록에서 캐릭터를 찾는다. 이름을 바꿨으면 GUID로 찾는다."""
    player = find_player(actors, name, server)
    if player is None and character_id:
        game_id = await _game_id_from_recent_reports(wcl, character_id, name, server)
        player = next(
            (a for a in actors if a.get("type", "Player") == "Player" and game_id and a.get("gameID") == game_id),
            None,
        )
    if player is None:
        raise WclError(
            f"리포트에서 '{name}' 캐릭터를 찾지 못했습니다. 이름을 바꾼 캐릭터라면 예전 이름으로 기록돼 있을 수 있습니다."
        )
    return player


async def _events(
    wcl: WclClient, code: str, fight: dict[str, Any], **filters: Any
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    start = fight["startTime"]
    for _ in range(MAX_EVENT_PAGES):
        data = await wcl.query(
            queries.REPORT_EVENTS,
            {"code": code, "fightId": fight["id"], "start": start, "end": fight["endTime"], **filters},
            cache_ttl=REPORT_TTL,
        )
        page = data["reportData"]["report"]["events"]
        out.extend(page.get("data") or [])
        start = page.get("nextPageTimestamp")
        if not start:
            break
    return out


def _table_data(table: Any) -> dict[str, Any]:
    if isinstance(table, dict):
        return table.get("data", table) or {}
    return {}


def summarize_damage(table: Any, key: str = "total") -> list[dict[str, Any]]:
    rows = []
    for e in _table_data(table).get("entries") or []:
        rows.append(
            {
                "id": e.get("guid"),
                "name": e.get("name"),
                "total": e.get("total") or 0,
                "overheal": e.get("overheal") or 0,
                "hits": (e.get("hitCount") or 0) + (e.get("tickCount") or 0),
            }
        )
    rows.sort(key=lambda r: -r["total"])
    return rows


def buff_origins(events: list[dict[str, Any]], own_ids: set[int]) -> dict[int, str]:
    """버프 ID → 'self'(내가 건 것) / 'external'(다른 사람이 건 것).

    Buffs 이벤트를 sourceID(버프를 받은 대상)로 걸러 받으면, 각 이벤트의 sourceID 는 버프를 건 쪽이다.
    전투 전에 걸려 끝까지 유지된 버프(영약, 음식, 공대 버프)는 이벤트가 없어 여기에 나오지 않는다.
    """
    appliers: dict[int, set[int]] = {}
    for e in events:
        if e.get("abilityGameID") is None:
            continue
        appliers.setdefault(e["abilityGameID"], set()).add(e.get("sourceID"))
    return {k: "self" if v & own_ids else "external" for k, v in appliers.items()}


def summarize_buffs(
    table: Any, fight_start: float, origins: dict[int, str] | None = None
) -> list[dict[str, Any]]:
    rows = []
    for a in _table_data(table).get("auras") or []:
        rows.append(
            {
                "id": a.get("guid"),
                "name": a.get("name"),
                "icon": a.get("abilityIcon"),
                "origin": (origins or {}).get(a.get("guid"), "unknown"),
                "uptimeMs": a.get("totalUptime") or 0,
                "uses": a.get("totalUses") or 0,
                "bands": [
                    (b["startTime"] - fight_start, b["endTime"] - fight_start)
                    for b in a.get("bands") or []
                ],
            }
        )
    rows.sort(key=lambda r: -r["uptimeMs"])
    return rows


def find_player_details(players: Any, actor_id: int) -> dict[str, Any]:
    details = _table_data(players).get("playerDetails") or {}
    for role, entries in details.items():
        for p in entries or []:
            if p.get("id") == actor_id:
                return {**p, "role": role}
    return {}


def summarize_deaths(table: Any, actor_id: int, fight_start: float) -> list[dict[str, Any]]:
    out = []
    for d in _table_data(table).get("entries") or []:
        if d.get("id") != actor_id:
            continue
        abilities = (d.get("damage") or {}).get("abilities") or []
        abilities = sorted(abilities, key=lambda a: -(a.get("total") or 0))[:3]
        out.append(
            {
                "t": d.get("timestamp", fight_start) - fight_start,
                "abilities": [{"id": a.get("guid"), "name": a.get("name"), "total": a.get("total")} for a in abilities],
            }
        )
    return out


async def load_log(
    wcl: WclClient,
    code: str,
    fight_id: int,
    name: str,
    server: str | None,
    character_id: int | None = None,
) -> dict[str, Any]:
    ov = await wcl.query(
        queries.REPORT_OVERVIEW, {"code": code, "fightId": fight_id}, cache_ttl=REPORT_TTL
    )
    report = (ov.get("reportData") or {}).get("report")
    if not report:
        raise WclError(f"리포트 {code} 를 찾지 못했습니다. 비공개 로그일 수 있습니다.")
    fights = report.get("fights") or []
    if not fights:
        raise WclError(f"리포트 {code} 에서 전투 {fight_id} 를 찾지 못했습니다.")
    fight = fights[0]
    master = report.get("masterData") or {}
    actors = master.get("actors") or []
    player = await resolve_player(wcl, actors, name, server, character_id)
    start, end = fight["startTime"], fight["endTime"]

    pdata = await wcl.query(
        queries.REPORT_PLAYER,
        {"code": code, "fightId": fight_id, "actorId": player["id"], "start": start, "end": end},
        cache_ttl=REPORT_TTL,
    )
    pr = pdata["reportData"]["report"]

    casts = await _events(wcl, code, fight, dataType="Casts", sourceId=player["id"])
    enemy_casts = await _events(wcl, code, fight, dataType="Casts", hostility="Enemies")
    # Buffs 이벤트의 sourceID 필터는 '버프를 받은 대상'이다 (공식 API 실측, 2026-12)
    buff_events = await _events(wcl, code, fight, dataType="Buffs", sourceId=player["id"])

    lang = (master.get("lang") or "").lower()
    english: dict[str, Any] = {}
    if lang and lang not in KOREAN_LANGS and lang != "en":
        english = (
            await wcl.query(
                queries.REPORT_ENGLISH_NAMES,
                {"code": code, "fightId": fight_id, "start": start, "end": end},
                cache_ttl=REPORT_TTL,
            )
        )["reportData"]["report"]
    english_details = find_player_details(english.get("players"), player["id"]) if english else {}
    english_gear = {
        g.get("slot"): g for g in (english_details.get("combatantInfo") or {}).get("gear") or []
    }

    actor_by_id = {a["id"]: a for a in actors}
    own_ids = {player["id"]} | {a["id"] for a in actors if a.get("petOwner") == player["id"]}
    boss_ids = {a["id"] for a in actors if a.get("subType") == "Boss"}

    details = find_player_details(pr.get("players"), player["id"])
    info = details.get("combatantInfo") or {}
    talent_code = None
    if pr.get("fights"):
        talent_code = pr["fights"][0].get("talentImportCode")

    ability_names = {
        a["gameID"]: a["name"] for a in master.get("abilities") or [] if a.get("gameID") is not None
    }
    damage = summarize_damage(pr.get("damage"))
    healing = summarize_damage(pr.get("healing"))
    buffs = summarize_buffs(pr.get("buffs"), start, buff_origins(buff_events, own_ids))
    deaths = summarize_deaths(pr.get("deaths"), player["id"], start)
    # 마스터 데이터에 없는 스킬(장신구 효과 등)은 표에 적힌 이름으로 채운다
    for row in [*damage, *healing, *buffs, *(a for d in deaths for a in d["abilities"])]:
        if row.get("id") is not None and row.get("name"):
            ability_names.setdefault(row["id"], row["name"])

    return {
        "report": {
            "code": code,
            "title": report.get("title"),
            "lang": master.get("lang"),
            "region": (report.get("region") or {}).get("compactName"),
            "startTime": report.get("startTime"),
            "url": f"https://www.warcraftlogs.com/reports/{code}#fight={fight_id}&source={player['id']}",
        },
        "fight": {
            "id": fight["id"],
            "name": fight.get("name"),
            "encounterId": fight.get("encounterID"),
            "difficulty": fight.get("difficulty"),
            "kill": fight.get("kill"),
            "durationMs": end - start,
            "absoluteStart": (report.get("startTime") or 0) + start,
            "averageItemLevel": fight.get("averageItemLevel"),
            "size": fight.get("size"),
            "keystoneLevel": fight.get("keystoneLevel"),
            "raidSpecs": dict(Counter(s for s in fight.get("friendlySpecs") or [] if s)),
        },
        "player": {
            "name": name,
            "nameInReport": player["name"] if player["name"] != name else None,
            "server": player.get("server"),
            "class": player.get("subType"),
            "spec": ", ".join(s.get("spec", "") for s in details.get("specs") or []) or None,
            "role": details.get("role"),
            "itemLevel": details.get("maxItemLevel") or details.get("minItemLevel"),
            "stats": {k: v.get("max") for k, v in (info.get("stats") or {}).items() if isinstance(v, dict)},
            "gear": [
                {
                    "slot": g.get("slot"),
                    "id": g.get("id"),
                    "name": g.get("name"),
                    "nameEn": (english_gear.get(g.get("slot")) or {}).get("name"),
                    "itemLevel": g.get("itemLevel"),
                    "enchant": (english_gear.get(g.get("slot")) or {}).get("permanentEnchantName")
                    or g.get("permanentEnchantName"),
                    "gems": len(g.get("gems") or []),
                    "setId": g.get("setID"),
                }
                for g in info.get("gear") or []
                if g.get("id")
            ],
            "talentImportCode": talent_code,
        },
        "abilityNames": ability_names,
        "abilityNamesEn": {
            a["gameID"]: a["name"]
            for a in ((english.get("masterData") or {}).get("abilities") or [])
            if a.get("gameID") is not None
        },
        "npcNames": {
            a["gameID"]: a["name"] for a in actors if a.get("type") == "NPC" and a.get("gameID")
        },
        "casts": [
            {"t": e["timestamp"] - start, "id": e.get("abilityGameID")}
            for e in casts
            if e.get("type") == "cast" and not e.get("fake")
        ],
        "damage": damage,
        "healing": healing,
        "buffs": buffs,
        "deaths": deaths,
        "bossCasts": [
            {
                "t": e["timestamp"] - start,
                "id": e.get("abilityGameID"),
                "source": (actor_by_id.get(e.get("sourceID")) or {}).get("name"),
                "sourceGameId": (actor_by_id.get(e.get("sourceID")) or {}).get("gameID"),
            }
            for e in enemy_casts
            if e.get("type") == "cast" and e.get("sourceID") in boss_ids
        ],
    }
