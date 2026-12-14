"""우리 GraphQL 쿼리가 Warcraft Logs 공식 스키마와 맞는지 검증한다.

스키마: RPGLogs 공식 SDK(@rpglogs/api-sdk, MIT)의 src/schema.json (tests/wcl_schema/).
"""

import json
from pathlib import Path

import pytest
from graphql import build_client_schema, parse, validate

from app.wcl import queries

SCHEMA_PATH = Path(__file__).parent / "wcl_schema" / "schema.json"


@pytest.fixture(scope="module")
def schema():
    raw = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    return build_client_schema(raw.get("data", raw))


ALL_QUERIES = {
    "REGIONS": queries.REGIONS,
    "REGION_SERVERS": queries.REGION_SERVERS,
    "CLASSES": queries.CLASSES,
    "EXPANSIONS": queries.EXPANSIONS,
    "EXPANSION_ZONES": queries.EXPANSION_ZONES,
    "ENCOUNTER_CHARACTER_RANKINGS": queries.ENCOUNTER_CHARACTER_RANKINGS,
    "RATE_LIMIT": queries.RATE_LIMIT,
    "REPORT_OVERVIEW": queries.REPORT_OVERVIEW,
    "REPORT_PLAYER": queries.REPORT_PLAYER,
    "REPORT_EVENTS": queries.REPORT_EVENTS,
    "CHARACTER_RECENT_REPORTS": queries.CHARACTER_RECENT_REPORTS,
    "REPORT_PLAYERS": queries.REPORT_PLAYERS,
    "REPORT_FIGHT_ROSTER": queries.REPORT_FIGHT_ROSTER,
    "REPORT_ENGLISH_NAMES": queries.REPORT_ENGLISH_NAMES,
    "character_search(3)": queries.character_search(3),
    "character_encounter_rankings(4)": queries.character_encounter_rankings(4),
}


@pytest.mark.parametrize("name", sorted(ALL_QUERIES))
def test_query_is_valid_against_official_schema(schema, name):
    errors = validate(schema, parse(ALL_QUERIES[name]))
    assert not errors, [e.message for e in errors]
