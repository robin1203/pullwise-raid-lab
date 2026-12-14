/** 테스트용 가짜 Warcraft Logs GraphQL 서버. 응답 형태는 RPGLogs 공식 SDK 테스트 스냅샷과 실제 응답(2026-12)을 줄인 것. */
import fx from './fixtures.json'
import { WclClient } from '../src/lib/wcl/client'
import { MemoryCache } from '../src/lib/wcl/cache'

/* eslint-disable @typescript-eslint/no-explicit-any */
type V = Record<string, any>

export { fx }
export const API_URL = 'https://wcl.test/api/v2/user'

function answerReport(op: string, v: V): any {
  if (op === 'ReportOverview') return fx.OVERVIEW
  if (op === 'ReportFightRoster') return v.dataType === 'DamageDone' ? fx.ROSTER_DAMAGE : fx.ROSTER_HEALING
  if (op === 'ReportPlayer') {
    if (v.actorId !== 15) throw new Error(`unexpected actor ${v.actorId}`)
    return fx.PLAYER
  }
  if (op === 'ReportEvents') {
    if (v.dataType === 'Buffs') {
      if (v.sourceId !== 15) throw new Error('buffs for wrong actor')
      return { reportData: { report: { events: { data: fx.BUFF_EVENTS, nextPageTimestamp: null } } } }
    }
    const events: any[] = v.sourceId === 15 ? fx.CASTS : fx.ENEMY_CASTS
    // 두 페이지로 나눠 페이지 넘김을 시험한다
    const half = Math.floor(events.length / 2)
    const [page, next] =
      v.start === fx.FIGHT_START
        ? [events.slice(0, half), events[half].timestamp]
        : [events.filter((e) => e.timestamp >= v.start), null]
    return { reportData: { report: { events: { data: page, nextPageTimestamp: next } } } }
  }
  if (op === 'CharacterRecentReports') return fx.RECENT
  if (op === 'ReportPlayers') return fx.NEW_REPORT_PLAYERS
  if (op === 'ReportEnglishNames') return fx.ENGLISH
  return undefined
}

export class FakeWcl {
  requests: { query: string; variables: V }[] = []
  status = 200
  errors: { message: string }[] | null = null
  overrides: Record<string, any> = {}

  answer(query: string, v: V): any {
    const op = /query (\w+)/.exec(query)![1]
    if (op in this.overrides) return this.overrides[op]
    if (op === 'Regions') return { worldData: { regions: fx.REGIONS } }
    if (op === 'RegionServers') {
      const servers = v.regionId === 3 ? fx.KR_SERVERS : []
      return {
        worldData: {
          region: { servers: { has_more_pages: v.page * 100 < servers.length, data: servers.slice((v.page - 1) * 100, v.page * 100) } },
        },
      }
    }
    if (op === 'Classes') return { gameData: { classes: fx.CLASSES } }
    if (op === 'Expansions') return { worldData: { expansions: fx.EXPANSIONS } }
    if (op === 'ExpansionZones') return { worldData: { zones: v.expansionId === 7 ? fx.ZONES : [] } }
    if (op === 'CharacterSearch') {
      const out: V = {}
      for (const [k, val] of Object.entries(v)) {
        if (/^s\d+$/.test(k)) out[`c${k.slice(1)}`] = v.name === '민트포도팩' ? ((fx.CHARACTERS as V)[val] ?? null) : null
      }
      return { characterData: out }
    }
    if (op === 'CharacterKills') {
      const char: V = { ...fx.CHARACTERS['server-7'] }
      for (const [k, val] of Object.entries(v)) {
        if (/^e\d+$/.test(k)) char[k] = { ranks: (fx.KILLS_BY_ENCOUNTER as V)[val] ?? [], difficulty: v.difficulty }
      }
      return { characterData: { character: char } }
    }
    if (op === 'EncounterCharacterRankings') {
      const rows = (fx.RANKING_PAGES as V)[v.page]
      return {
        worldData: {
          encounter: {
            id: v.encounterId,
            name: 'Boss One',
            characterRankings: { page: v.page, hasMorePages: v.page < 2, count: rows.length, rankings: rows },
          },
        },
      }
    }
    if (op === 'RateLimit') return { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: 12.5, pointsResetIn: 900 } }
    const report = answerReport(op, v)
    if (report !== undefined) return report
    throw new Error(`unexpected op ${op}`)
  }

  fetch: typeof fetch = async (input, init) => {
    if (String(input) !== API_URL) throw new Error(`unexpected url ${input}`)
    const body = JSON.parse(String(init!.body))
    this.requests.push(body)
    if (this.status !== 200) return new Response('{}', { status: this.status })
    if (this.errors) return Response.json({ data: null, errors: this.errors })
    return Response.json({ data: this.answer(body.query, body.variables) })
  }

  client(opts: { token?: string | null; cache?: boolean; onUnauthorized?: () => void } = {}): WclClient {
    return new WclClient({
      apiUrl: API_URL,
      getToken: () => (opts.token === undefined ? 'tok' : opts.token),
      onUnauthorized: opts.onUnauthorized,
      cache: opts.cache === false ? undefined : new MemoryCache(),
      fetch: this.fetch,
    })
  }
}
