"""같은 전투(같은 풀)에 함께 있던, 나와 직업·특성이 같은 플레이어를 찾는다."""

from typing import Any, Literal

from app.services.report_log import REPORT_TTL, resolve_player
from app.wcl import queries
from app.wcl.client import WclClient, WclError


def _norm_spec(spec: str | None) -> str:
    return (spec or "").replace(" ", "").lower()


async def fight_mates(
    wcl: WclClient,
    code: str,
    fight_id: int,
    name: str,
    server: str | None,
    character_id: int | None = None,
    metric: Literal["dps", "hps"] = "dps",
) -> dict[str, Any]:
    data = await wcl.query(
        queries.REPORT_FIGHT_ROSTER,
        {"code": code, "fightId": fight_id, "dataType": "Healing" if metric == "hps" else "DamageDone"},
        cache_ttl=REPORT_TTL,
    )
    report = (data.get("reportData") or {}).get("report")
    if not report:
        raise WclError(f"리포트 {code} 를 찾지 못했습니다. 비공개 로그일 수 있습니다.")
    fights = report.get("fights") or []
    if not fights:
        raise WclError(f"리포트 {code} 에서 전투 {fight_id} 를 찾지 못했습니다.")
    fight = fights[0]
    actors = (report.get("masterData") or {}).get("actors") or []
    me = await resolve_player(wcl, actors, name, server, character_id)

    totals = report.get("totals") or {}
    entries = {e.get("id"): e for e in (totals.get("data", totals) or {}).get("entries") or []}
    duration_ms = (fight.get("endTime") or 0) - (fight.get("startTime") or 0)

    # friendlyPlayers / friendlySpecs / friendlyItemLevels 는 같은 순서로 맞춰진 배열이다
    ids = fight.get("friendlyPlayers") or []
    specs = fight.get("friendlySpecs") or []
    ilvls = fight.get("friendlyItemLevels") or []
    roster: dict[int, dict[str, Any]] = {}
    for i, actor_id in enumerate(ids):
        entry = entries.get(actor_id) or {}
        spec = specs[i] if i < len(specs) else None
        if not spec and "-" in (entry.get("icon") or ""):
            spec = entry["icon"].split("-", 1)[1]
        roster[actor_id] = {
            "spec": spec,
            "itemLevel": (ilvls[i] if i < len(ilvls) else None) or entry.get("itemLevel"),
            "total": entry.get("total"),
        }

    actor_by_id = {a["id"]: a for a in actors}
    my_spec = (roster.get(me["id"]) or {}).get("spec")

    def describe(actor_id: int) -> dict[str, Any]:
        a = actor_by_id.get(actor_id) or {}
        r = roster.get(actor_id) or {}
        total = r.get("total")
        return {
            "actorId": actor_id,
            "name": a.get("name"),
            "server": a.get("server"),
            "class": a.get("subType"),
            "spec": r.get("spec"),
            "itemLevel": r.get("itemLevel"),
            "amount": round(total / (duration_ms / 1000), 1) if total is not None and duration_ms > 0 else None,
            "url": f"https://www.warcraftlogs.com/reports/{code}#fight={fight_id}&source={actor_id}",
        }

    mates = [
        describe(actor_id)
        for actor_id in roster
        if actor_id != me["id"]
        and (actor_by_id.get(actor_id) or {}).get("subType") == me.get("subType")
        and my_spec
        and _norm_spec(roster[actor_id]["spec"]) == _norm_spec(my_spec)
    ]
    mates.sort(key=lambda m: -(m["amount"] or 0))
    return {
        "reportCode": code,
        "fightId": fight_id,
        "encounterId": fight.get("encounterID"),
        "durationMs": duration_ms,
        "me": describe(me["id"]),
        "mates": mates,
    }
