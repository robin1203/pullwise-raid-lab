/** 캐릭터 검색과 킬 기록 조회. */
import * as queries from '../wcl/queries'
import type { Json, WclClient } from '../wcl/client'
import { type Catalog, DAY } from './catalog'

const SEARCH_CHUNK = 50 // 한 요청에 넣는 서버 수
const KILLS_TTL = 10 * 60

export function reportUrl(code: string, fightId: number | null | undefined): string {
  const url = `https://www.warcraftlogs.com/reports/${code}`
  return fightId != null ? `${url}#fight=${fightId}` : url
}

/** WCL API 에는 이름으로만 찾는 검색이 없어서, 지역의 모든 서버에서 같은 이름을 조회한다. */
export async function searchCharacters(wcl: WclClient, catalog: Catalog, regionCode: string, rawName: string): Promise<Json[]> {
  const name = rawName.trim()
  if (!name) return []
  const region = await catalog.region(regionCode)
  const servers = await catalog.servers(region.id)
  const classes = new Map((await catalog.classes()).map((c) => [c.id, c]))

  const found = new Map<number, Json>()
  for (let start = 0; start < servers.length; start += SEARCH_CHUNK) {
    const chunk = servers.slice(start, start + SEARCH_CHUNK)
    const variables: Json = { name, region: region.slug }
    chunk.forEach((s, i) => (variables[`s${i}`] = s.slug))
    const data = await wcl.query(queries.characterSearch(chunk.length), variables, { cacheTtl: DAY, allowPartial: true })
    for (const char of Object.values<Json | null>(data.characterData ?? {})) {
      if (char && !found.has(char.id)) found.set(char.id, char)
    }
  }

  const results = [...found.values()].map((char) => {
    const cls = classes.get(char.classID)
    return {
      id: char.id,
      name: char.name,
      level: char.level ?? null,
      hidden: char.hidden ?? false,
      server: char.server,
      region: region.compactName,
      classId: char.classID ?? null,
      className: cls?.name ?? null,
      classSlug: cls?.slug ?? null,
      label: `${char.name}-${char.server.name}`,
    }
  })
  results.sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
  return results
}

export function normalizeRank(rank: Json, encounter: Json): Json {
  const report = rank.report ?? {}
  return {
    encounterId: encounter.id,
    encounterName: encounter.name ?? null,
    reportCode: report.code ?? null,
    fightId: report.fightID ?? null,
    url: reportUrl(report.code ?? '', report.fightID),
    startTime: rank.startTime ?? null,
    durationMs: rank.duration ?? null,
    amount: rank.amount ?? null,
    rankPercent: rank.rankPercent ?? null,
    spec: rank.spec ?? null,
    bracket: rank.bracketData ?? null,
  }
}

/** 캐릭터의 랭킹 기록(=랭킹에 오른 킬)을 보스별로 모아 최신순으로 돌려준다. */
export async function characterKills(
  wcl: WclClient,
  characterId: number,
  encounters: Json[],
  difficulty: number | null,
  metric: string,
  partition: number | null = null,
  days: number | null = null,
  now: number = Date.now(),
): Promise<Json> {
  const variables: Json = { characterId, difficulty, metric, partition }
  encounters.forEach((e, i) => (variables[`e${i}`] = e.id))
  const data = await wcl.query(queries.characterEncounterRankings(encounters.length), variables, { cacheTtl: KILLS_TTL })
  const character = data.characterData?.character
  if (!character) return { character: null, kills: [] }

  let kills: Json[] = []
  encounters.forEach((encounter, i) => {
    for (const rank of character[`e${i}`]?.ranks ?? []) kills.push(normalizeRank(rank, encounter))
  })
  if (days) {
    const since = now - days * 86_400_000
    kills = kills.filter((k) => (k.startTime ?? 0) >= since)
  }
  kills.sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0))
  return {
    character: { id: character.id, name: character.name, classID: character.classID, server: character.server },
    kills,
  }
}
