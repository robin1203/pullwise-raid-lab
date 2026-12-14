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

# ---- 2단계: 로그 내려받기 ----
# translate: false 이면 로그 원문 언어(한국어 클라이언트 로그는 한국어)로 이름을 받는다.

REPORT_OVERVIEW = """
query ReportOverview($code: String!, $fightId: Int!) {
  reportData {
    report(code: $code) {
      code
      title
      startTime
      region { compactName }
      masterData(translate: false) {
        lang
        abilities { gameID name type }
        actors { id name server type subType petOwner gameID }
      }
      fights(fightIDs: [$fightId], translate: false) {
        id
        name
        encounterID
        difficulty
        kill
        startTime
        endTime
        averageItemLevel
        size
        bossPercentage
        keystoneLevel
        keystoneAffixes
        keystoneTime
        friendlyPlayers
        friendlySpecs
      }
    }
  }
}
"""

REPORT_PLAYER = """
query ReportPlayer($code: String!, $fightId: Int!, $actorId: Int!, $start: Float, $end: Float) {
  reportData {
    report(code: $code) {
      fights(fightIDs: [$fightId]) { talentImportCode(actorID: $actorId) }
      damage: table(fightIDs: [$fightId], sourceID: $actorId, dataType: DamageDone,
                    startTime: $start, endTime: $end, translate: false)
      healing: table(fightIDs: [$fightId], sourceID: $actorId, dataType: Healing,
                     startTime: $start, endTime: $end, translate: false)
      buffs: table(fightIDs: [$fightId], sourceID: $actorId, dataType: Buffs,
                   startTime: $start, endTime: $end, translate: false)
      deaths: table(fightIDs: [$fightId], dataType: Deaths,
                    startTime: $start, endTime: $end, translate: false)
      players: playerDetails(fightIDs: [$fightId], startTime: $start, endTime: $end,
                             includeCombatantInfo: true, translate: false)
    }
  }
}
"""

REPORT_EVENTS = """
query ReportEvents(
  $code: String!,
  $fightId: Int!,
  $start: Float,
  $end: Float,
  $dataType: EventDataType,
  $sourceId: Int,
  $hostility: HostilityType
) {
  reportData {
    report(code: $code) {
      events(fightIDs: [$fightId], dataType: $dataType, sourceID: $sourceId,
             hostilityType: $hostility, startTime: $start, endTime: $end,
             limit: 10000, translate: false) {
        nextPageTimestamp
        data
      }
    }
  }
}
"""

CHARACTER_RECENT_REPORTS = """
query CharacterRecentReports($characterId: Int!) {
  characterData {
    character(id: $characterId) {
      recentReports(limit: 5) { data { code } }
    }
  }
}
"""

REPORT_PLAYERS = """
query ReportPlayers($code: String!) {
  reportData {
    report(code: $code) {
      masterData(translate: false) { actors(type: "Player") { id name server gameID } }
    }
  }
}
"""


# 같은 전투(풀)에 있던 플레이어 명단 + 각자의 피해/치유 총량
REPORT_FIGHT_ROSTER = """
query ReportFightRoster($code: String!, $fightId: Int!, $dataType: TableDataType!) {
  reportData {
    report(code: $code) {
      masterData(translate: false) { actors(type: "Player") { id name server subType gameID } }
      fights(fightIDs: [$fightId], translate: false) {
        id
        encounterID
        startTime
        endTime
        friendlyPlayers
        friendlySpecs
        friendlyItemLevels
      }
      totals: table(fightIDs: [$fightId], dataType: $dataType, translate: false)
    }
  }
}
"""


# 한국어·영어가 아닌 로그(중국어 등)의 스킬·장비 이름을 영어로 받는다
REPORT_ENGLISH_NAMES = """
query ReportEnglishNames($code: String!, $fightId: Int!, $start: Float, $end: Float) {
  reportData {
    report(code: $code) {
      masterData(translate: true) { abilities { gameID name } }
      players: playerDetails(fightIDs: [$fightId], startTime: $start, endTime: $end,
                             includeCombatantInfo: true, translate: true)
    }
  }
}
"""
