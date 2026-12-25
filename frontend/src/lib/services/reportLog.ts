/**
 * 선택한 로그(리포트 + 전투 + 캐릭터)에서 분석 자료에 필요한 데이터를 모은다.
 * 모든 시각은 전투 시작을 0으로 한 밀리초(ms)로 바꾼다.
 */
import * as queries from '../wcl/queries'
import { type Json, WclClient, WclError } from '../wcl/client'
import { toCastEvents } from '../analysis/castEvents'
import type { DebuffTarget } from '../analysis/debuffs'
import { fightPhases } from '../analysis/phases'

export const KOREAN_LANGS = ['kr', 'ko', 'kokr', 'ko-kr']
export const REPORT_TTL = 30 * 24 * 3600 // 지난 로그는 바뀌지 않으므로 오래 캐시한다
const MAX_EVENT_PAGES = 50

const normServer = (name: string | null | undefined) => (name ?? '').replace(/[ ']/g, '').toLowerCase()

export function findPlayer(actors: Json[], name: string, server: string | null | undefined): Json | null {
  const players = actors.filter((a) => (a.type ?? 'Player') === 'Player' && a.name === name)
  if (!players.length) return null
  if (players.length > 1 && server) {
    const same = players.find((a) => normServer(a.server) === normServer(server))
    if (same) return same
  }
  return players[0]
}

/** 이름을 바꾼 캐릭터: 최근 리포트에서 지금 이름으로 게임 고유 번호(GUID)를 알아낸다. */
async function gameIdFromRecentReports(wcl: WclClient, characterId: number, name: string, server: string | null | undefined) {
  const data = await wcl.query(queries.CHARACTER_RECENT_REPORTS, { characterId }, { cacheTtl: 24 * 3600 })
  for (const rep of data.characterData?.character?.recentReports?.data ?? []) {
    const players = await wcl.query(queries.REPORT_PLAYERS, { code: rep.code }, { cacheTtl: REPORT_TTL })
    const found = findPlayer(players.reportData?.report?.masterData?.actors ?? [], name, server)
    if (found?.gameID) return found.gameID as number
  }
  return null
}

/** 리포트의 플레이어 목록에서 캐릭터를 찾는다. 이름을 바꿨으면 GUID로 찾는다. */
export async function resolvePlayer(
  wcl: WclClient,
  actors: Json[],
  name: string,
  server: string | null | undefined,
  characterId: number | null | undefined,
): Promise<Json> {
  let player = findPlayer(actors, name, server)
  if (!player && characterId) {
    const gameId = await gameIdFromRecentReports(wcl, characterId, name, server)
    player = actors.find((a) => (a.type ?? 'Player') === 'Player' && gameId && a.gameID === gameId) ?? null
  }
  if (!player) {
    throw new WclError(
      `리포트에서 '${name}' 캐릭터를 찾지 못했습니다. 이름을 바꾼 캐릭터라면 예전 이름으로 기록돼 있을 수 있습니다.`,
    )
  }
  return player
}

async function events(wcl: WclClient, code: string, fight: Json, filters: Json): Promise<Json[]> {
  const out: Json[] = []
  let start: number | null = fight.startTime
  for (let i = 0; i < MAX_EVENT_PAGES && start; i++) {
    const data = await wcl.query(
      queries.REPORT_EVENTS,
      { code, fightId: fight.id, start, end: fight.endTime, ...filters },
      { cacheTtl: REPORT_TTL },
    )
    const page = data.reportData.report.events
    out.push(...(page.data ?? []))
    start = page.nextPageTimestamp ?? null
  }
  return out
}

function tableData(table: unknown): Json {
  if (table && typeof table === 'object') return ((table as Json).data ?? table) || {}
  return {}
}

async function supportFor(wcl: WclClient, code: string, fightId: number, actorId: number): Promise<{ taken: number; given: number }> {
  try {
    const data = await wcl.query(
      queries.REPORT_FIGHT_ROSTER,
      { code, fightId, dataType: 'DamageDone' },
      { cacheTtl: REPORT_TTL },
    )
    const entry = (tableData(data.reportData?.report?.totals).entries ?? []).find((e: Json) => e.id === actorId)
    return { taken: entry?.totalRDPSTaken || 0, given: entry?.totalRDPSGiven || 0 }
  } catch {
    return { taken: 0, given: 0 }
  }
}

// 한 요청에 담을 보스 수. 의회형 보스나 쐐기 던전도 보통 이 안에 든다
const MAX_DEBUFF_BOSSES = 8

/** 이 전투의 보스마다 내가 건 약화 효과. 받지 못하면 null (걸지 않은 것과 구분한다) */
async function debuffsFor(wcl: WclClient, code: string, fight: Json, actors: Json[], actorId: number): Promise<DebuffTarget[] | null> {
  const inFight = new Set<number>((fight.enemyNPCs ?? []).map((n: Json) => n.id))
  const bosses = actors.filter((a) => a.subType === 'Boss' && inFight.has(a.id)).slice(0, MAX_DEBUFF_BOSSES)
  if (!bosses.length) return []
  try {
    const data = await wcl.query(
      queries.reportDebuffs(bosses.length),
      {
        code,
        fightId: fight.id,
        actorId,
        start: fight.startTime,
        end: fight.endTime,
        ...Object.fromEntries(bosses.map((b, i) => [`b${i}`, b.id])),
      },
      { cacheTtl: REPORT_TTL },
    )
    return bosses.map((b, i) => ({
      actorId: b.id,
      gameId: b.gameID ?? null,
      name: b.name ?? null,
      auras: (tableData(data.reportData?.report?.[`t${i}`]).auras ?? []).map((a: Json) => ({
        id: a.guid,
        name: a.name ?? null,
        uptimeMs: a.totalUptime || 0,
        uses: a.totalUses || 0,
      })),
    }))
  } catch {
    return null
  }
}

export function summarizeDamage(table: unknown): Json[] {
  const rows = (tableData(table).entries ?? []).map((e: Json) => ({
    id: e.guid ?? null,
    name: e.name ?? null,
    total: e.total || 0,
    overheal: e.overheal || 0,
    hits: (e.hitCount || 0) + (e.tickCount || 0),
  }))
  return rows.sort((a: Json, b: Json) => b.total - a.total)
}

/**
 * 버프 ID → 'self'(내가 건 것) / 'external'(다른 사람이 건 것).
 * Buffs 이벤트를 sourceID(버프를 받은 대상)로 걸러 받으면, 각 이벤트의 sourceID 는 버프를 건 쪽이다.
 * 전투 전에 걸려 끝까지 유지된 버프(영약, 음식, 공대 버프)는 이벤트가 없어 여기에 나오지 않는다.
 */
export function buffOrigins(evts: Json[], ownIds: Set<number>): Record<string, 'self' | 'external'> {
  const appliers = new Map<number, Set<number>>()
  for (const e of evts) {
    if (e.abilityGameID == null) continue
    if (!appliers.has(e.abilityGameID)) appliers.set(e.abilityGameID, new Set())
    appliers.get(e.abilityGameID)!.add(e.sourceID)
  }
  const out: Record<string, 'self' | 'external'> = {}
  for (const [id, sources] of appliers) out[id] = [...sources].some((s) => ownIds.has(s)) ? 'self' : 'external'
  return out
}

export function summarizeBuffs(table: unknown, fightStart: number, origins: Record<string, string> = {}): Json[] {
  const rows = (tableData(table).auras ?? []).map((a: Json) => ({
    id: a.guid ?? null,
    name: a.name ?? null,
    icon: a.abilityIcon ?? null,
    origin: origins[a.guid] ?? 'unknown',
    uptimeMs: a.totalUptime || 0,
    uses: a.totalUses || 0,
    bands: (a.bands ?? []).map((b: Json) => [b.startTime - fightStart, b.endTime - fightStart]),
  }))
  return rows.sort((a: Json, b: Json) => b.uptimeMs - a.uptimeMs)
}

export function findPlayerDetails(players: unknown, actorId: number): Json {
  const details = tableData(players).playerDetails ?? {}
  for (const [role, entries] of Object.entries<Json[]>(details)) {
    for (const p of entries ?? []) if (p.id === actorId) return { ...p, role }
  }
  return {}
}

export function summarizeDeaths(table: unknown, actorId: number, fightStart: number): Json[] {
  return (tableData(table).entries ?? [])
    .filter((d: Json) => d.id === actorId)
    .map((d: Json) => {
      const abilities = [...(d.damage?.abilities ?? [])].sort((a: Json, b: Json) => (b.total || 0) - (a.total || 0)).slice(0, 3)
      return {
        t: (d.timestamp ?? fightStart) - fightStart,
        abilities: abilities.map((a: Json) => ({ id: a.guid ?? null, name: a.name ?? null, total: a.total ?? null })),
      }
    })
}

export type LogBundle = Json

export async function loadLog(
  wcl: WclClient,
  code: string,
  fightId: number,
  name: string,
  server: string | null | undefined,
  characterId: number | null = null,
  /** 약화 효과는 요청이 하나 더 들어서, 쓰지 않을 때는 받지 않는다 */
  opts: { debuffs?: boolean } = {},
): Promise<LogBundle> {
  const ov = await wcl.query(queries.REPORT_OVERVIEW, { code, fightId }, { cacheTtl: REPORT_TTL })
  const report = ov.reportData?.report
  if (!report) throw new WclError(`리포트 ${code} 를 찾지 못했습니다. 비공개 로그일 수 있습니다.`)
  const fight = report.fights?.[0]
  if (!fight) throw new WclError(`리포트 ${code} 에서 전투 ${fightId} 를 찾지 못했습니다.`)
  const master = report.masterData ?? {}
  const actors: Json[] = master.actors ?? []
  const player = await resolvePlayer(wcl, actors, name, server, characterId)
  const start: number = fight.startTime
  const end: number = fight.endTime

  const pdata = await wcl.query(
    queries.REPORT_PLAYER,
    { code, fightId, actorId: player.id, start, end },
    { cacheTtl: REPORT_TTL },
  )
  const pr = pdata.reportData.report

  const casts = await events(wcl, code, fight, { dataType: 'Casts', sourceId: player.id })
  const enemyCasts = await events(wcl, code, fight, { dataType: 'Casts', hostility: 'Enemies' })
  // Buffs 이벤트의 sourceID 필터는 '버프를 받은 대상'이다 (공식 API 실측, 2026-12)
  const buffEvents = await events(wcl, code, fight, { dataType: 'Buffs', sourceId: player.id })

  const lang = String(master.lang ?? '').toLowerCase()
  let english: Json = {}
  if (lang && !KOREAN_LANGS.includes(lang) && lang !== 'en') {
    english = (await wcl.query(queries.REPORT_ENGLISH_NAMES, { code, fightId, start, end }, { cacheTtl: REPORT_TTL }))
      .reportData.report
  }
  const englishDetails = english.players ? findPlayerDetails(english.players, player.id) : {}
  const englishGear = new Map<number, Json>((englishDetails.combatantInfo?.gear ?? []).map((g: Json) => [g.slot, g]))

  const actorById = new Map<number, Json>(actors.map((a) => [a.id, a]))
  const ownIds = new Set<number>([player.id, ...actors.filter((a) => a.petOwner === player.id).map((a) => a.id)])
  const bossIds = new Set<number>(actors.filter((a) => a.subType === 'Boss').map((a) => a.id))

  const details = findPlayerDetails(pr.players, player.id)
  const info = details.combatantInfo ?? {}
  const talentCode = pr.fights?.[0]?.talentImportCode ?? null

  const abilityNames: Record<string, string> = {}
  for (const a of master.abilities ?? []) if (a.gameID != null) abilityNames[a.gameID] = a.name
  const damage = summarizeDamage(pr.damage)
  // 증강 기원사의 기여분: WCL 은 칠흑의 힘·예지 등으로 늘어난 피해를 받은 사람의 피해에서 빼고(taken)
  // 기원사의 피해에 더한다(given). 표의 피해·DPS 는 이미 반영된 값이다.
  // 스킬별 값을 더하면 일부가 빠져서, 전투 전체 표의 플레이어 합계를 쓴다 (같은 전투 같은 특성 탭과 같은 요청).
  const supportDamage = await supportFor(wcl, code, fightId, player.id)
  const debuffs = opts.debuffs ? await debuffsFor(wcl, code, fight, actors, player.id) : null
  const healing = summarizeDamage(pr.healing)
  const buffs = summarizeBuffs(pr.buffs, start, buffOrigins(buffEvents, ownIds))
  const deaths = summarizeDeaths(pr.deaths, player.id, start)
  // 마스터 데이터에 없는 스킬(장신구 효과 등)은 표에 적힌 이름으로 채운다
  for (const row of [...damage, ...healing, ...buffs, ...deaths.flatMap((d) => d.abilities), ...(debuffs ?? []).flatMap((t) => t.auras as Json[])]) {
    if (row.id != null && row.name && !(row.id in abilityNames)) abilityNames[row.id] = row.name
  }

  const raidSpecs: Record<string, number> = {}
  for (const s of fight.friendlySpecs ?? []) if (s) raidSpecs[s] = (raidSpecs[s] ?? 0) + 1
  const stats: Record<string, number | null> = {}
  for (const [k, v] of Object.entries<Json>(info.stats ?? {})) if (v && typeof v === 'object') stats[k] = v.max ?? null

  const abilityNamesEn: Record<string, string> = {}
  for (const a of english.masterData?.abilities ?? []) if (a.gameID != null) abilityNamesEn[a.gameID] = a.name
  const npcNames: Record<string, string> = {}
  for (const a of actors) if (a.type === 'NPC' && a.gameID) npcNames[a.gameID] = a.name

  return {
    report: {
      code,
      title: report.title ?? null,
      lang: master.lang ?? null,
      region: report.region?.compactName ?? null,
      startTime: report.startTime ?? null,
      url: `https://www.warcraftlogs.com/reports/${code}#fight=${fightId}&source=${player.id}`,
    },
    fight: {
      id: fight.id,
      name: fight.name ?? null,
      encounterId: fight.encounterID ?? null,
      difficulty: fight.difficulty ?? null,
      kill: fight.kill ?? null,
      durationMs: end - start,
      absoluteStart: (report.startTime || 0) + start,
      averageItemLevel: fight.averageItemLevel ?? null,
      size: fight.size ?? null,
      keystoneLevel: fight.keystoneLevel ?? null,
      raidSpecs,
      phases: fightPhases(
        fight.phaseTransitions,
        (report.phases ?? []).find((p: Json) => p.encounterID === fight.encounterID)?.phases,
        start,
        end,
      ),
    },
    player: {
      name,
      nameInReport: player.name !== name ? player.name : null,
      server: player.server ?? null,
      class: player.subType ?? null,
      spec: (details.specs ?? []).map((s: Json) => s.spec ?? '').join(', ') || null,
      role: details.role ?? null,
      itemLevel: details.maxItemLevel || details.minItemLevel || null,
      supportDamage,
      stats,
      gear: (info.gear ?? [])
        .filter((g: Json) => g.id)
        .map((g: Json) => ({
          slot: g.slot ?? null,
          id: g.id ?? null,
          name: g.name ?? null,
          nameEn: englishGear.get(g.slot)?.name ?? null,
          itemLevel: g.itemLevel ?? null,
          enchant: englishGear.get(g.slot)?.permanentEnchantName || g.permanentEnchantName || null,
          gems: (g.gems ?? []).length,
          setId: g.setID ?? null,
        })),
      talentImportCode: talentCode,
    },
    abilityNames,
    abilityNamesEn,
    npcNames,
    casts: casts
      .filter((e) => e.type === 'cast' && !e.fake)
      .map((e) => ({ t: e.timestamp - start, id: e.abilityGameID ?? null })),
    // 시전 시작까지 포함한 이벤트 (시전 공백·취소한 시전 계산용)
    castEvents: toCastEvents(casts as Parameters<typeof toCastEvents>[0], start),
    damage,
    healing,
    buffs,
    debuffs,
    deaths,
    bossCasts: enemyCasts
      .filter((e) => e.type === 'cast' && bossIds.has(e.sourceID))
      .map((e) => ({
        t: e.timestamp - start,
        id: e.abilityGameID ?? null,
        source: actorById.get(e.sourceID)?.name ?? null,
        sourceGameId: actorById.get(e.sourceID)?.gameID ?? null,
      })),
  }
}
