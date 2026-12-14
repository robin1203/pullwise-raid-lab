"""잘 바뀌지 않는 기준 데이터: 지역, 서버, 직업·특성, 확장팩별 레이드/던전."""

from typing import Any

from app.wcl import queries
from app.wcl.client import WclClient, WclError

WEEK = 7 * 24 * 3600
DAY = 24 * 3600


class Catalog:
    def __init__(self, wcl: WclClient):
        self.wcl = wcl

    async def regions(self) -> list[dict[str, Any]]:
        data = await self.wcl.query(queries.REGIONS, cache_ttl=WEEK)
        return data["worldData"]["regions"] or []

    async def region(self, code: str) -> dict[str, Any]:
        code = code.strip().lower()
        for region in await self.regions():
            if code in (region["compactName"].lower(), region["slug"].lower()):
                return region
        raise WclError(f"알 수 없는 지역입니다: {code}")

    async def servers(self, region_id: int) -> list[dict[str, Any]]:
        servers: list[dict[str, Any]] = []
        page = 1
        while True:
            data = await self.wcl.query(
                queries.REGION_SERVERS,
                {"regionId": region_id, "page": page},
                cache_ttl=WEEK,
            )
            pagination = data["worldData"]["region"]["servers"]
            servers.extend(pagination["data"] or [])
            if not pagination["has_more_pages"] or page >= 50:
                return servers
            page += 1

    async def classes(self) -> list[dict[str, Any]]:
        data = await self.wcl.query(queries.CLASSES, cache_ttl=WEEK)
        return data["gameData"]["classes"] or []

    async def class_by_id(self, class_id: int) -> dict[str, Any] | None:
        for cls in await self.classes():
            if cls["id"] == class_id:
                return cls
        return None

    async def zones(self, expansion_id: int | None = None) -> dict[str, Any]:
        expansions = (await self.wcl.query(queries.EXPANSIONS, cache_ttl=WEEK))[
            "worldData"
        ]["expansions"] or []
        if not expansions:
            raise WclError("확장팩 목록을 받지 못했습니다.")
        if expansion_id is None:
            expansion = max(expansions, key=lambda e: e["id"])
        else:
            expansion = next((e for e in expansions if e["id"] == expansion_id), None)
            if expansion is None:
                raise WclError(f"알 수 없는 확장팩입니다: {expansion_id}")
        data = await self.wcl.query(
            queries.EXPANSION_ZONES, {"expansionId": expansion["id"]}, cache_ttl=DAY
        )
        zones = [annotate_zone(z) for z in data["worldData"]["zones"] or []]
        return {
            "expansion": expansion,
            "expansions": sorted(expansions, key=lambda e: -e["id"]),
            "zones": zones,
        }


def bracket_kind(zone: dict[str, Any]) -> str:
    """쐐기 던전 zone 이면 'keystone', 아니면 'itemLevel'.

    WCL 의 Zone.brackets.type 은 쐐기 시즌에서 "Keystone Level" 이다 (공식 SDK 스냅샷 기준).
    """
    btype = ((zone.get("brackets") or {}).get("type") or "").lower()
    return "keystone" if "keystone" in btype else "itemLevel"


def annotate_zone(zone: dict[str, Any]) -> dict[str, Any]:
    return {**zone, "bracketKind": bracket_kind(zone)}


def spec_slug(cls: dict[str, Any] | None, spec: str | None) -> str | None:
    """랭킹 기록의 spec 문자열(예: "Beast Mastery" 또는 "BeastMastery")을 API 인자용 slug 로."""
    if not spec:
        return None
    if cls:
        for s in cls.get("specs") or []:
            if spec in (s["name"], s["slug"]):
                return s["slug"]
    return spec.replace(" ", "")
