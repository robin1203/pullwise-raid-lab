/**
 * 화면이 쓰는 데이터 함수. 예전에는 FastAPI 백엔드(/api/...)를 불렀지만,
 * 지금은 브라우저에서 Warcraft Logs API 를 직접 부른다 (GitHub Pages 에서 서버 없이 동작).
 */
import { browserCache } from './lib/wcl/cache'
import { WclClient, WclError } from './lib/wcl/client'
import { getToken, logout, USER_API_URL } from './lib/wcl/auth'
import * as queries from './lib/wcl/queries'
import { Catalog, specSlug } from './lib/services/catalog'
import { characterKills, searchCharacters } from './lib/services/characters'
import { referenceCandidatesByRegion } from './lib/services/references'
import { fightRoster, myCharacters } from './lib/services/me'
import { fightRankingInfo, type FightRankingInfo } from './lib/services/parses'
import { fightMates } from './lib/services/fightMates'
import { loadLog } from './lib/services/reportLog'
import { exportFilename, highlights, render } from './lib/export/markdown'
import type {
  Character,
  ExportResponse,
  FightMatesResponse,
  KillQuery,
  KillsResponse,
  ReferencesResponse,
  Region,
  SelectedLog,
  StatusResponse,
  ZonesResponse,
} from './types'

export class ApiError extends Error {}

// 개발·점검용: VITE_WCL_TEST_TOKEN 을 주면 로그인 없이 그 토큰으로 VITE_WCL_API_URL 을 부른다.
// 배포 빌드에서는 쓰지 않는다.
const testToken = import.meta.env.DEV ? import.meta.env.VITE_WCL_TEST_TOKEN : undefined
export const clientId: string = import.meta.env.VITE_WCL_CLIENT_ID ?? ''

const wcl = new WclClient({
  apiUrl: (testToken && import.meta.env.VITE_WCL_API_URL) || USER_API_URL,
  getToken: () => testToken || getToken(),
  onUnauthorized: () => {
    if (!testToken) logout()
  },
  cache: browserCache(),
})
const catalog = new Catalog(wcl)

export const isLoggedIn = () => Boolean(testToken || getToken())

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof WclError) throw new ApiError(e.message)
    throw e
  }
}

export const api = {
  exportLogs: (logs: { role: 'A' | 'B'; log: SelectedLog }[], metric: string, sections: string[]) =>
    run<ExportResponse>(async () => {
      const items = []
      for (const { role, log } of logs) {
        const bundle = await loadLog(wcl, log.reportCode, log.fightId, log.name, log.server, log.characterId, {
          debuffs: sections.includes('debuffs'),
        })
        // 랭킹·같은 전투에서 고른 B 는 점수를 모르므로 리포트 rankings 에서 채운다
        let rankPercent = log.rankPercent
        if (rankPercent == null) {
          rankPercent = await fightRankingInfo(wcl, log.reportCode, log.fightId, metric, bundle.player.nameInReport ?? log.name, log.server)
            .then((r) => r.rankPercent)
            .catch(() => null)
        }
        items.push({ role, meta: { amount: log.amount, rankPercent }, bundle })
      }
      const markdown = render(items, metric, sections)
      return { filename: exportFilename(items), markdown, chars: markdown.length, highlights: highlights(items, metric, sections) }
    }),

  status: () =>
    run<StatusResponse>(async () => {
      if (!isLoggedIn()) return { configured: false, rateLimit: null }
      const data = await wcl.query(queries.RATE_LIMIT)
      return { configured: true, rateLimit: data.rateLimitData ?? null }
    }),

  regions: () => run<Region[]>(() => catalog.regions() as Promise<Region[]>),

  zones: (expansionId?: number) => run<ZonesResponse>(() => catalog.zones(expansionId) as Promise<ZonesResponse>),

  searchCharacters: (region: string, name: string) =>
    run<Character[]>(() => searchCharacters(wcl, catalog, region, name) as Promise<Character[]>),

  kills: (characterId: number, p: KillQuery) =>
    run<KillsResponse>(async () => {
      const zoneData = await catalog.zones(p.expansionId)
      const zone = zoneData.zones.find((z: { id: number }) => z.id === p.zoneId)
      if (!zone) throw new ApiError(`레이드/던전 zone ${p.zoneId} 를 찾지 못했습니다.`)
      let encounters = zone.encounters ?? []
      if (p.encounterId != null) {
        encounters = encounters.filter((e: { id: number }) => e.id === p.encounterId)
        if (!encounters.length) throw new ApiError(`보스 ${p.encounterId} 를 찾지 못했습니다.`)
      }
      if (!encounters.length) return { character: null, kills: [], bracketKind: zone.bracketKind }
      const result = await characterKills(wcl, characterId, encounters, p.difficulty, p.metric, null, p.days)
      return { ...result, bracketKind: zone.bracketKind } as KillsResponse
    }),

  fightMates: (p: {
    reportCode: string
    fightId: number
    name: string
    server: string | null
    characterId: number | null
    metric: string
  }) =>
    run<FightMatesResponse>(
      () =>
        fightMates(wcl, p.reportCode, p.fightId, p.name, p.server, p.characterId, p.metric as 'dps' | 'hps') as Promise<FightMatesResponse>,
    ),

  references: (p: {
    encounterId: number
    classId: number
    spec: string
    difficulty: number | null
    metric: string
    /** 랭킹을 볼 지역 (KR, US, ...). 비우면 전체 지역 */
    regions: string[]
    pages: number
    refDurationMs: number | null
    refBracket: number | null
    kind: string
    sort: string
  }) =>
    run<ReferencesResponse>(async () => {
      const cls = await catalog.classById(p.classId)
      const serverRegions = []
      for (const r of p.regions) serverRegions.push((await catalog.region(r)).slug)
      return (await referenceCandidatesByRegion(wcl, {
        encounterId: p.encounterId,
        difficulty: p.difficulty,
        metric: p.metric,
        classSlug: cls?.slug ?? null,
        specSlug: specSlug(cls, p.spec),
        serverRegion: null,
        partition: null,
        pages: Math.min(Math.max(p.pages, 1), 5),
        refDurationMs: p.refDurationMs,
        refBracket: p.refBracket,
        kind: p.kind,
        sort: p.sort,
      }, serverRegions)) as ReferencesResponse
    }),

  /** 로그인한 사람의 캐릭터 (한 번 받은 결과를 화면이 닫힐 때까지 쓴다) */
  myCharacters: () => {
    myCharactersPromise ??= run(async () => {
      const r = await myCharacters(wcl, catalog)
      return { ...r, characters: r.characters as Character[] }
    }).catch((e) => {
      myCharactersPromise = null
      throw e
    })
    return myCharactersPromise
  },

  /** 랭킹 후보 한 명의 로그 점수 */
  parse: (p: { reportCode: string; fightId: number; metric: string; name: string; server: string | null }) =>
    run<FightRankingInfo>(() => fightRankingInfo(wcl, p.reportCode, p.fightId, p.metric, p.name, p.server)),

  /** 한 전투에 있던 플레이어 전원 */
  fightRoster: (reportCode: string, fightId: number) =>
    run<{ name: string; server: string | null; className: string | null }[]>(
      () => fightRoster(wcl, reportCode, fightId) as Promise<{ name: string; server: string | null; className: string | null }[]>,
    ),
}

let myCharactersPromise: Promise<{ characters: Character[]; needsRelogin: boolean }> | null = null
