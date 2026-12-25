/**
 * Warcraft Logs API v2 GraphQL 쿼리.
 *
 * 필드·인자 이름은 RPGLogs 공식 SDK(@rpglogs/api-sdk 2.0.1)의 schema.json 기준이다.
 * queries.test.ts 가 모든 쿼리를 그 스키마로 검증한다.
 */

export const REGIONS = `
query Regions {
  worldData {
    regions { id slug compactName name }
  }
}
`

export const REGION_SERVERS = `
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
`

export const CLASSES = `
query Classes {
  gameData {
    classes { id name slug specs { id name slug } }
  }
}
`

export const EXPANSIONS = `
query Expansions {
  worldData {
    expansions { id name }
  }
}
`

export const EXPANSION_ZONES = `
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
`

export const ENCOUNTER_CHARACTER_RANKINGS = `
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
`

export const RATE_LIMIT = `
query RateLimit {
  rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }
}
`

export const REPORT_OVERVIEW = `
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
      phases { encounterID phases { id name isIntermission } }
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
        phaseTransitions { id startTime }
        enemyNPCs { id }
      }
    }
  }
}
`

export const REPORT_PLAYER = `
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
`

/**
 * 내가 보스에게 건 약화 효과. 보스 수만큼 표를 한 요청에 담는다 (표 하나에 약 1포인트).
 * 적의 Debuffs 표에서는 필터가 이름과 반대다: sourceID 가 효과가 걸린 대상, targetID 가 건 사람.
 * 이름대로 넣으면 빈 표가 온다. 원본 이벤트로 계산한 시간과 맞는 것을 확인했다 (공식 API 실측, 2026-12).
 */
export function reportDebuffs(bosses: number): string {
  const ids = Array.from({ length: bosses }, (_, i) => i)
  return `
query ReportDebuffs($code: String!, $fightId: Int!, $actorId: Int!, $start: Float, $end: Float, ${ids.map((i) => `$b${i}: Int!`).join(', ')}) {
  reportData {
    report(code: $code) {
${ids
  .map(
    (i) => `      t${i}: table(fightIDs: [$fightId], dataType: Debuffs, hostilityType: Enemies, sourceID: $b${i}, targetID: $actorId,
                startTime: $start, endTime: $end, translate: false)`,
  )
  .join('\n')}
    }
  }
}
`
}

export const REPORT_EVENTS = `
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
`

export const CHARACTER_RECENT_REPORTS = `
query CharacterRecentReports($characterId: Int!) {
  characterData {
    character(id: $characterId) {
      recentReports(limit: 5) { data { code } }
    }
  }
}
`

export const REPORT_PLAYERS = `
query ReportPlayers($code: String!) {
  reportData {
    report(code: $code) {
      masterData(translate: false) { actors(type: "Player") { id name server gameID } }
    }
  }
}
`

export const REPORT_FIGHT_ROSTER = `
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
`

export const REPORT_ENGLISH_NAMES = `
query ReportEnglishNames($code: String!, $fightId: Int!, $start: Float, $end: Float) {
  reportData {
    report(code: $code) {
      masterData(translate: true) { abilities { gameID name } }
      players: playerDetails(fightIDs: [$fightId], startTime: $start, endTime: $end,
                             includeCombatantInfo: true, translate: true)
    }
  }
}
`

const CHARACTER_FIELDS = 'id name level classID hidden server { name slug }'

/** 이름 하나를 여러 서버에서 한 번에 찾는 쿼리 (서버마다 별칭 c0, c1, ...). */
export function characterSearch(serverCount: number): string {
  const idx = [...Array(serverCount).keys()]
  const varDefs = idx.map((i) => `$s${i}: String!`).join(' ')
  const fields = idx
    .map((i) => `    c${i}: character(name: $name, serverSlug: $s${i}, serverRegion: $region) { ${CHARACTER_FIELDS} }`)
    .join('\n')
  return `query CharacterSearch($name: String!, $region: String!, ${varDefs}) {\n  characterData {\n${fields}\n  }\n}\n`
}

/** 한 캐릭터의 여러 보스(또는 던전) 랭킹 기록을 한 번에 가져온다 (별칭 e0, e1, ...). */
export function characterEncounterRankings(encounterCount: number): string {
  const idx = [...Array(encounterCount).keys()]
  const varDefs = idx.map((i) => `$e${i}: Int!`).join(' ')
  const fields = idx
    .map((i) => `      e${i}: encounterRankings(encounterID: $e${i}, difficulty: $difficulty, metric: $metric, partition: $partition)`)
    .join('\n')
  return (
    'query CharacterKills($characterId: Int!, $difficulty: Int, $metric: CharacterRankingMetricType, $partition: Int, ' +
    `${varDefs}) {\n  characterData {\n    character(id: $characterId) {\n      ${CHARACTER_FIELDS}\n${fields}\n    }\n  }\n}\n`
  )
}

/** 로그인한 사람이 Warcraft Logs 에서 '내 캐릭터'로 등록(claim)한 캐릭터. view-user-profile 권한이 필요하다. */
export const CURRENT_USER_CHARACTERS = `
query CurrentUserCharacters {
  userData {
    currentUser {
      id
      name
      characters { id name level classID hidden server { name slug region { slug compactName } } }
    }
  }
}
`

/** 한 전투의 로그 점수(rankPercent). 랭킹 목록에는 점수가 없어서 리포트마다 따로 받는다 */
export const REPORT_FIGHT_RANKINGS = `
query ReportFightRankings($code: String!, $fightId: Int!, $metric: ReportRankingMetricType) {
  reportData {
    report(code: $code) {
      rankings(fightIDs: [$fightId], playerMetric: $metric)
    }
  }
}
`
