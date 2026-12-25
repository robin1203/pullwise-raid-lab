/** 시전 공백: 다음 시전을 할 수 있었는데 시작하지 않은 시간의 추정. */
import { type CastEvent, pairCasts } from './castEvents'

// 가속이 없을 때의 글로벌 쿨다운. 실제 값은 가속·직업에 따라 더 짧지만 로그에 없어서,
// 확실히 비어 있던 시간만 세도록 가장 긴 값을 쓴다 (실제 공백은 이보다 길 수 있다).
export const GCD_MS = 1500
// 시전 막대가 끝난 뒤 다음 시전이 기록되기까지 지연으로 봐 주는 시간.
// 서버 왕복 지연 정도의 길이라, 시전이 이어지는데도 공백이 매번 조금씩 쌓이는 것을 막는다.
export const CAST_LATENCY_MS = 250
// 시전 기록과 버프 적용 기록이 같은 순간인지 볼 때의 오차
const SAME_MOMENT_MS = 100
// 정신 집중으로 추정하려면 적어도 이만큼은 써야 한다. 한두 번은 우연히 다음 시전이 늦었을 수 있다.
const CHANNEL_MIN_USES = 3

export interface BuffBands {
  id: number | null
  bands: number[][]
}

export interface CastGap {
  t: number
  ms: number
  /** 직전·직후 스킬. null 은 전투 시작·끝 */
  before: number | null
  after: number | null
  /** 공백이 다음 시전이 아니라 사망으로 끝났다 */
  endedByDeath: boolean
}

export interface CastGapSummary {
  totalMs: number
  /** 전투 시간 대비 (0~1) */
  ratio: number
  /** 긴 순서 */
  gaps: CastGap[]
  /** 사망한 때부터 다음 시전까지. 공백에서 뺀 시간 */
  deadMs: number
}

/** 시전과 동시에 켜진 같은 ID 버프의 구간 */
function bandAt(bands: number[][] | undefined, t: number): number[] | undefined {
  return bands?.find((b) => Math.abs(b[0] - t) <= SAME_MOMENT_MS)
}

/**
 * 정신 집중으로 추정한 스킬: 쓸 때마다 같은 ID 버프가 켜지고, 그동안 다른 시전이 한 번도 없었다.
 * 스킬 목록을 두지 않고 로그만으로 찾으므로, 같은 ID 버프가 없는 정신 집중은 찾지 못한다.
 */
export function inferChannels(events: CastEvent[], buffs: BuffBands[]): Set<number> {
  const bandsById = new Map(buffs.map((b) => [b.id, b.bands]))
  const uses = new Map<number, { total: number; clean: number }>()
  for (const c of events) {
    if (c.type !== 'cast' || c.id == null) continue
    const band = bandAt(bandsById.get(c.id), c.t)
    if (!band) continue
    const u = uses.get(c.id) ?? { total: 0, clean: 0 }
    u.total++
    const interrupted = events.some((e) => e !== c && e.t > c.t + SAME_MOMENT_MS && e.t < band[1] - SAME_MOMENT_MS)
    if (!interrupted) u.clean++
    uses.set(c.id, u)
  }
  return new Set([...uses].filter(([, u]) => u.total >= CHANNEL_MIN_USES && u.clean === u.total).map(([id]) => id))
}

export function castGaps(events: CastEvent[], buffs: BuffBands[], deaths: number[], durationMs: number): CastGapSummary {
  const bandsById = new Map(buffs.map((b) => [b.id, b.bands]))
  const channels = inferChannels(events, buffs)
  // 시작 시각 → 완료 시각. 완료된 시전은 시작부터 완료까지 시전 중이다
  const completedAt = new Map<string, number>()
  for (const a of pairCasts(events, deaths)) if (a.end != null) completedAt.set(`${a.start}|${a.id}`, a.end)
  const completions = new Set([...completedAt].map(([k, end]) => `${end}|${k.split('|')[1]}`))
  const sortedDeaths = [...deaths].sort((a, b) => a - b)

  const gaps: CastGap[] = []
  let deadMs = 0
  let busyUntil = 0
  let prevT = 0
  let before: number | null = null

  const close = (t: number, after: number | null) => {
    const death = sortedDeaths.find((d) => d >= prevT && d < t)
    const until = death ?? t
    if (until > busyUntil) gaps.push({ t: busyUntil, ms: until - busyUntil, before, after, endedByDeath: death != null })
    if (death != null) deadMs += t - death
  }

  events.forEach((e, i) => {
    if (e.t > durationMs) return
    close(e.t, e.id)
    let until = e.t + GCD_MS
    if (e.type === 'begin') {
      const end = completedAt.get(`${e.t}|${e.id}`)
      if (end != null) until = Math.max(until, end + CAST_LATENCY_MS)
    } else if (e.type === 'cast') {
      // 글로벌 쿨다운은 시전 막대가 시작될 때 돌았으므로 완료 뒤에 다시 더하지 않는다
      if (completions.has(`${e.t}|${e.id}`)) until = e.t + CAST_LATENCY_MS
      if (e.id != null && channels.has(e.id)) until = Math.max(until, bandAt(bandsById.get(e.id), e.t)?.[1] ?? 0)
    } else if (e.type === 'empowerStart') {
      const end = events.slice(i + 1).find((x) => x.type === 'empowerEnd' && x.id === e.id)
      if (end) until = Math.max(until, end.t)
    }
    busyUntil = Math.max(busyUntil, until)
    prevT = e.t
    before = e.id
  })
  close(durationMs, null)

  const totalMs = gaps.reduce((a, g) => a + g.ms, 0)
  return {
    totalMs,
    ratio: durationMs > 0 ? totalMs / durationMs : 0,
    gaps: gaps.sort((a, b) => b.ms - a.ms || a.t - b.t),
    deadMs,
  }
}
