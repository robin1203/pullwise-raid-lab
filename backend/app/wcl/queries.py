"""Warcraft Logs API v2 GraphQL 쿼리.

필드·인자 이름은 RPGLogs 공식 SDK(@rpglogs/api-sdk 2.0.1)의 schema.json 기준이다.
tests/test_queries_schema.py 가 모든 쿼리를 그 스키마로 검증한다.
"""

REGIONS = """
query Regions {
  worldData {
    regions { id slug compactName name }
  }
}
"""

REGION_SERVERS = """
query RegionServers($regionId: Int!, $page: Int) {
  worldData {
    region(id: $regionId) {
      servers(limit: 100, page: $page) {
        has_more_pages
        data { id name slug }
      }
    }
  }
}
"""

CLASSES = """
query Classes {
  gameData {
    classes { id name slug specs { id name slug } }
  }
}
"""

EXPANSIONS = """
query Expansions {
  worldData {
    expansions { id name }
  }
}
"""

EXPANSION_ZONES = """
query ExpansionZones($expansionId: Int!) {
  worldData {
    zones(expansion_id: $expansionId) {
      id
      name
      frozen
      brackets { type min max bucket }
      difficulties { id name sizes }
      encounters { id name }
      partitions { id name compactName default }
    }
  }
}
"""

_CHARACTER_FIELDS = "id name level classID hidden server { name slug }"


def character_search(server_count: int) -> str:
    """이름 하나를 여러 서버에서 한 번에 찾는 쿼리 (서버마다 별칭 c0, c1, ...)."""
    var_defs = " ".join(f"$s{i}: String!" for i in range(server_count))
    fields = "\n".join(
        f"    c{i}: character(name: $name, serverSlug: $s{i}, serverRegion: $region)"
        f" {{ {_CHARACTER_FIELDS} }}"
        for i in range(server_count)
    )
    return (
        f"query CharacterSearch($name: String!, $region: String!, {var_defs}) {{\n"
        f"  characterData {{\n{fields}\n  }}\n}}\n"
    )


def character_encounter_rankings(encounter_count: int) -> str:
    """한 캐릭터의 여러 보스(또는 던전) 랭킹 기록을 한 번에 가져온다 (별칭 e0, e1, ...)."""
    var_defs = " ".join(f"$e{i}: Int!" for i in range(encounter_count))
    fields = "\n".join(
        f"      e{i}: encounterRankings(encounterID: $e{i}, difficulty: $difficulty,"
        f" metric: $metric, partition: $partition)"
        for i in range(encounter_count)
    )
    return (
        "query CharacterKills($characterId: Int!, $difficulty: Int,"
        " $metric: CharacterRankingMetricType, $partition: Int, "
        f"{var_defs}) {{\n"
        "  characterData {\n"
        "    character(id: $characterId) {\n"
        f"      {_CHARACTER_FIELDS}\n"
        f"{fields}\n"
        "    }\n  }\n}\n"
    )


ENCOUNTER_CHARACTER_RANKINGS = """
query EncounterCharacterRankings(
  $encounterId: Int!,
  $difficulty: Int,
  $metric: CharacterRankingMetricType,
  $className: String,
  $specName: String,
  $serverRegion: String,
  $partition: Int,
  $page: Int
) {
  worldData {
    encounter(id: $encounterId) {
      id
      name
      characterRankings(
        difficulty: $difficulty,
        metric: $metric,
        className: $className,
        specName: $specName,
        serverRegion: $serverRegion,
        partition: $partition,
        page: $page
      )
    }
  }
}
"""

RATE_LIMIT = """
query RateLimit {
  rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }
}
"""
