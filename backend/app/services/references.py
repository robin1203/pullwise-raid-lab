"""참고 캐릭터 후보: 같은 보스·난이도·직업·특성 랭킹에서 내 킬과 조건이 비슷한 순으로 정렬."""

from typing import Any

from app.services.characters import report_url
from app.wcl import queries
from app.wcl.client import WclClient

RANKINGS_TTL = 30 * 60

# 유사도 가중치: 전투 시간 차이 1% = 0.01.
# 쐐기 단수 1단 차이 = 전투 시간 10% 차이, 아이템 레벨 1 차이 = 전투 시간 2% 차이로 본다.
BRACKET_WEIGHT = {"keystone": 0.10, "itemLevel": 0.02}


def similarity(
    candidate: dict[str, Any],
    ref_duration_ms: float | None,
    ref_bracket: float | None,
    kind: str,
) -> dict[str, Any]:
    """값이 작을수록 내 킬과 비슷하다."""
    score = 0.0
    duration_diff_pct = None
    bracket_diff = None
    if ref_duration_ms and candidate.get("durationMs"):
        duration_diff_pct = (candidate["durationMs"] - ref_duration_ms) / ref_duration_ms * 100
        score += abs(duration_diff_pct) / 100
    if ref_bracket is not None and candidate.get("bracket") is not None:
        bracket_diff = candidate["bracket"] - ref_bracket
        score += abs(bracket_diff) * BRACKET_WEIGHT.get(kind, 0.02)
    return {
        "score": round(score, 4),
        "durationDiffPct": None if duration_diff_pct is None else round(duration_diff_pct, 1),
        "bracketDiff": bracket_diff,
    }


def normalize_ranking(entry: dict[str, Any], rank_no: int) -> dict[str, Any]:
    report = entry.get("report") or {}
    server = entry.get("server") or {}
    return {
        "rank": rank_no,
        "name": entry.get("name"),
        "server": server.get("name"),
        "region": server.get("region"),
        "label": f'{entry.get("name")}-{server.get("name")}',
        "spec": entry.get("spec"),
        "amount": entry.get("amount"),
        "durationMs": entry.get("duration"),
        "bracket": entry.get("bracketData"),
        "startTime": entry.get("startTime"),
        "reportCode": report.get("code"),
        "fightId": report.get("fightID"),
        "url": report_url(report.get("code", ""), report.get("fightID")),
        "guild": (entry.get("guild") or {}).get("name"),
    }


async def reference_candidates(
    wcl: WclClient,
    encounter_id: int,
    difficulty: int | None,
    metric: str,
    class_slug: str | None,
    spec_slug: str | None,
    server_region: str | None,
    partition: int | None,
    pages: int,
    ref_duration_ms: float | None,
    ref_bracket: float | None,
    kind: str,
    sort: str = "similar",
) -> dict[str, Any]:
    candidates: list[dict[str, Any]] = []
    encounter_name = None
    has_more = False
    for page in range(1, pages + 1):
        data = await wcl.query(
            queries.ENCOUNTER_CHARACTER_RANKINGS,
            {
                "encounterId": encounter_id,
                "difficulty": difficulty,
                "metric": metric,
                "className": class_slug,
                "specName": spec_slug,
                "serverRegion": server_region,
                "partition": partition,
                "page": page,
            },
            cache_ttl=RANKINGS_TTL,
        )
        encounter = (data.get("worldData") or {}).get("encounter") or {}
        encounter_name = encounter.get("name")
        result = encounter.get("characterRankings") or {}
        for entry in result.get("rankings") or []:
            candidates.append(normalize_ranking(entry, len(candidates) + 1))
        has_more = bool(result.get("hasMorePages"))
        if not has_more:
            break

    for c in candidates:
        c["similarity"] = similarity(c, ref_duration_ms, ref_bracket, kind)
    if sort == "similar" and (ref_duration_ms or ref_bracket is not None):
        candidates.sort(key=lambda c: (c["similarity"]["score"], c["rank"]))
    return {
        "encounterId": encounter_id,
        "encounterName": encounter_name,
        "hasMorePages": has_more,
        "candidates": candidates,
    }
