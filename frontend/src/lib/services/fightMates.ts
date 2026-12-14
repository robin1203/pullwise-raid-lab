/** 같은 전투(같은 풀)에 함께 있던, 나와 직업·특성이 같은 플레이어를 찾는다. */
import * as queries from '../wcl/queries'
import { type Json, WclClient, WclError } from '../wcl/client'
import { REPORT_TTL, resolvePlayer } from './reportLog'

const normSpec = (spec: string | null | undefined) => (spec ?? '').replace(/ /g, '').toLowerCase()

export async function fightMates(
  wcl: WclClient,
  code: string,
  fightId: number,
  name: string,
  server: string | null | undefined,
  characterId: number | null = null,
  metric: 'dps' | 'hps' = 'dps',
): Promise<Json> {
  const data = await wcl.query(
    queries.REPORT_FIGHT_ROSTER,
    { code, fightId, dataType: metric === 'hps' ? 'Healing' : 'DamageDone' },
    { cacheTtl: REPORT_TTL },
  )
  const report = data.reportData?.report
  if (!report) throw new WclError(`리포트 ${code} 를 찾지 못했습니다. 비공개 로그일 수 있습니다.`)
  const fight = report.fights?.[0]
  if (!fight) throw new WclError(`리포트 ${code} 에서 전투 ${fightId} 를 찾지 못했습니다.`)
  const actors: Json[] = report.masterData?.actors ?? []
  const me = await resolvePlayer(wcl, actors, name, server, characterId)

  const totals = report.totals ?? {}
  const entries = new Map<number, Json>(((totals.data ?? totals) || {}).entries?.map((e: Json) => [e.id, e]) ?? [])
  const durationMs = (fight.endTime || 0) - (fight.startTime || 0)

  // friendlyPlayers / friendlySpecs / friendlyItemLevels 는 같은 순서로 맞춰진 배열이다
  const ids: number[] = fight.friendlyPlayers ?? []
  const specs: (string | null)[] = fight.friendlySpecs ?? []
  const ilvls: (number | null)[] = fight.friendlyItemLevels ?? []
  const roster = new Map<number, Json>()
  ids.forEach((actorId, i) => {
    const entry = entries.get(actorId) ?? {}
    let spec = specs[i] ?? null
    if (!spec && String(entry.icon ?? '').includes('-')) spec = entry.icon.split('-').slice(1).join('-')
    roster.set(actorId, { spec, itemLevel: ilvls[i] || entry.itemLevel || null, total: entry.total ?? null })
  })

  const actorById = new Map<number, Json>(actors.map((a) => [a.id, a]))
  const mySpec = roster.get(me.id)?.spec

  const describe = (actorId: number): Json => {
    const a = actorById.get(actorId) ?? {}
    const r = roster.get(actorId) ?? {}
    const total = r.total
    return {
      actorId,
      name: a.name ?? null,
      server: a.server ?? null,
      class: a.subType ?? null,
      spec: r.spec ?? null,
      itemLevel: r.itemLevel ?? null,
      amount: total != null && durationMs > 0 ? Math.round((total / (durationMs / 1000)) * 10) / 10 : null,
      url: `https://www.warcraftlogs.com/reports/${code}#fight=${fightId}&source=${actorId}`,
    }
  }

  const mates = [...roster.keys()]
    .filter(
      (actorId) =>
        actorId !== me.id &&
        actorById.get(actorId)?.subType === me.subType &&
        mySpec &&
        normSpec(roster.get(actorId)!.spec) === normSpec(mySpec),
    )
    .map(describe)
    .sort((a, b) => (b.amount || 0) - (a.amount || 0))
  return { reportCode: code, fightId, encounterId: fight.encounterID ?? null, durationMs, me: describe(me.id), mates }
}
