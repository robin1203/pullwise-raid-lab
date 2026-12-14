"""pullwise-raid-lab 백엔드 (FastAPI).

브라우저는 이 서버의 /api 만 호출하고, Warcraft Logs API 키와 토큰은 서버에만 둔다.
"""

from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.cache import JsonCache
from app.config import get_settings
from app.export.markdown import render, safe_filename
from app.services import references
from app.services.fight_mates import fight_mates
from app.services.report_log import load_log
from app.services.catalog import Catalog, spec_slug
from app.services.characters import character_kills, search_characters
from app.wcl import queries
from app.wcl.client import (
    WclAuthError,
    WclClient,
    WclError,
    WclNotConfigured,
    WclRateLimited,
)

Metric = Literal["dps", "hps"]


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    app.state.wcl = WclClient(
        settings.wcl_client_id,
        settings.wcl_client_secret,
        settings.wcl_token_url,
        settings.wcl_api_url,
        cache=JsonCache(settings.cache_dir),
        access_token=settings.wcl_access_token,
    )
    yield
    await app.state.wcl.aclose()


app = FastAPI(title="pullwise-raid-lab", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.exception_handler(WclError)
async def wcl_error_handler(request: Request, exc: WclError):
    status = 502
    if isinstance(exc, WclNotConfigured):
        status = 503
    elif isinstance(exc, WclRateLimited):
        status = 429
    elif isinstance(exc, WclAuthError):
        status = 502
    return JSONResponse(status_code=status, content={"detail": str(exc)})


def get_wcl(request: Request) -> WclClient:
    return request.app.state.wcl


def get_catalog(wcl: WclClient = Depends(get_wcl)) -> Catalog:
    return Catalog(wcl)


@app.get("/api/status")
async def status(wcl: WclClient = Depends(get_wcl)):
    settings = get_settings()
    if not settings.wcl_configured:
        return {"configured": False, "rateLimit": None}
    data = await wcl.query(queries.RATE_LIMIT)
    return {"configured": True, "rateLimit": data.get("rateLimitData")}


@app.get("/api/regions")
async def regions(catalog: Catalog = Depends(get_catalog)):
    return await catalog.regions()


@app.get("/api/zones")
async def zones(
    expansion_id: int | None = None, catalog: Catalog = Depends(get_catalog)
):
    return await catalog.zones(expansion_id)


@app.get("/api/characters/search")
async def character_search(
    region: str,
    name: str = Query(min_length=1, max_length=24),
    wcl: WclClient = Depends(get_wcl),
    catalog: Catalog = Depends(get_catalog),
):
    return await search_characters(wcl, catalog, region, name)


@app.get("/api/characters/{character_id}/kills")
async def kills(
    character_id: int,
    zone_id: int,
    difficulty: int | None = None,
    encounter_id: int | None = None,
    metric: Metric = "dps",
    days: int | None = Query(default=None, ge=1, le=365),
    expansion_id: int | None = None,
    partition: int | None = None,
    wcl: WclClient = Depends(get_wcl),
    catalog: Catalog = Depends(get_catalog),
):
    zone_data = await catalog.zones(expansion_id)
    zone = next((z for z in zone_data["zones"] if z["id"] == zone_id), None)
    if zone is None:
        raise HTTPException(404, f"레이드/던전 zone {zone_id} 를 찾지 못했습니다.")
    encounters = zone["encounters"] or []
    if encounter_id is not None:
        encounters = [e for e in encounters if e["id"] == encounter_id]
        if not encounters:
            raise HTTPException(404, f"보스 {encounter_id} 를 찾지 못했습니다.")
    if not encounters:
        return {"character": None, "kills": [], "bracketKind": zone["bracketKind"]}
    result = await character_kills(
        wcl, character_id, encounters, difficulty, metric, partition, days
    )
    return {**result, "bracketKind": zone["bracketKind"]}


@app.get("/api/references")
async def reference_list(
    encounter_id: int,
    class_id: int,
    spec: str,
    difficulty: int | None = None,
    metric: Metric = "dps",
    region: str | None = None,
    partition: int | None = None,
    pages: int = Query(default=2, ge=1, le=5),
    ref_duration_ms: float | None = None,
    ref_bracket: float | None = None,
    kind: Literal["keystone", "itemLevel"] = "itemLevel",
    sort: Literal["similar", "rank"] = "similar",
    wcl: WclClient = Depends(get_wcl),
    catalog: Catalog = Depends(get_catalog),
):
    cls = await catalog.class_by_id(class_id)
    server_region = None
    if region:
        server_region = (await catalog.region(region))["slug"]
    return await references.reference_candidates(
        wcl,
        encounter_id=encounter_id,
        difficulty=difficulty,
        metric=metric,
        class_slug=cls["slug"] if cls else None,
        spec_slug=spec_slug(cls, spec),
        server_region=server_region,
        partition=partition,
        pages=pages,
        ref_duration_ms=ref_duration_ms,
        ref_bracket=ref_bracket,
        kind=kind,
        sort=sort,
    )


@app.get("/api/fight-mates")
async def fight_mate_list(
    report_code: str = Query(pattern=r"^[A-Za-z0-9]{8,40}$"),
    fight_id: int = Query(ge=0),
    name: str = Query(min_length=1, max_length=40),
    server: str | None = None,
    character_id: int | None = None,
    metric: Metric = "dps",
    wcl: WclClient = Depends(get_wcl),
):
    """내 킬과 같은 전투에 있던, 직업·특성이 같은 플레이어."""
    return await fight_mates(wcl, report_code, fight_id, name, server, character_id, metric)


class ExportLog(BaseModel):
    role: Literal["A", "B"]
    reportCode: str = Field(pattern=r"^[A-Za-z0-9]{8,40}$")
    fightId: int
    name: str = Field(min_length=1, max_length=40)
    server: str | None = None
    characterId: int | None = None
    amount: float | None = None
    rankPercent: float | None = None


class ExportRequest(BaseModel):
    logs: list[ExportLog] = Field(min_length=1, max_length=2)
    metric: Metric = "dps"
    sections: list[str] | None = None


@app.post("/api/export")
async def export(req: ExportRequest, wcl: WclClient = Depends(get_wcl)):
    """선택한 로그를 Warcraft Logs 에서 받아 AI용 마크다운으로 만든다."""
    items = []
    for log in req.logs:
        bundle = await load_log(
            wcl, log.reportCode, log.fightId, log.name, log.server, log.characterId
        )
        items.append({"role": log.role, "meta": log.model_dump(), "bundle": bundle})
    markdown = render(items, req.metric, req.sections)
    # 파일 이름은 영문·숫자만 쓴다 (한글·한자 이름은 일부 브라우저가 'download' 로 바꿔 버린다)
    fight = items[0]["bundle"]["fight"]
    parts = [f"{i['role']}-{i['bundle']['report']['code'][:8]}-{i['bundle']['fight']['id']}" for i in items]
    filename = safe_filename(f"pullwise_boss{fight.get('encounterId')}_{'_'.join(parts)}") + ".md"
    return {"filename": filename, "markdown": markdown, "chars": len(markdown)}
