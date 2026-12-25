/** 쿨기 구간 안의 시전: 직접 켠 쿨기 버프가 유지되는 동안 쓴 스킬의 순서와 횟수. 시각은 전투 시작 기준 ms. */

// 구간으로 볼 스킬의 분당 사용 상한. 1분보다 자주 쓰는 스킬은 평소 순환에 가까워 구간이 전투 대부분을 덮는다.
export const WINDOW_MAX_CASTS_PER_MIN = 1
// 이보다 짧은 버프는 시전이 두세 번밖에 들어가지 않아 순서를 비교할 내용이 없다 (이동기·순간 무적 등).
export const WINDOW_MIN_MS = 5000
// 시전과 버프 적용이 같은 순간인지 볼 때의 오차. 기록 순서가 뒤바뀌어 켠 시전이 빠지는 것을 막는다.
const SAME_MOMENT_MS = 100
// 켠 시전과 버프 적용 사이의 간격. 시전 뒤 착지·발사까지 걸리는 스킬을 위해 글로벌 쿨다운 하나만큼 둔다.
const ACTIVATE_DELAY_MS = 1500

export interface WindowLog {
  durationMs: number
  casts: { t: number; id: number | null }[]
  /** 쿨기형 버프 후보. name 은 이 로그의 언어 */
  buffs: { id: number; name?: string | null; bands: number[][] }[]
  /** 스킬 ID → 이 로그의 언어로 된 이름 */
  abilityNames: Record<string, string>
  lust: number[][]
  potion: number[][]
}

export interface CooldownWindow {
  start: number
  end: number
  /** 전투 전에 켜서 시작 시각이 전투 시작으로 기록된 구간 */
  prepull: boolean
  casts: { t: number; id: number | null }[]
  lustMs: number
  potionMs: number
}

export interface CooldownWindowGroup {
  buffId: number
  /** 로그마다의 구간 (입력 순서) */
  windows: CooldownWindow[][]
}

/** 구간이 여러 버프 구간과 겹친 시간. 버프끼리 겹친 부분은 한 번만 센다 */
export function overlapMs(start: number, end: number, bands: number[][]): number {
  let covered = start
  let total = 0
  for (const [s, e] of [...bands].sort((a, b) => a[0] - b[0])) {
    const from = Math.max(s, covered)
    const to = Math.min(e, end)
    if (to > from) {
      total += to - from
      covered = to
    }
  }
  return total
}

/** 버프를 켤 수 있는 스킬: ID 나 이름이 같고, 드물게 쓰는 것 */
function activators(log: WindowLog, buff: WindowLog['buffs'][number]): number[] {
  const minutes = log.durationMs / 60_000
  const counts = new Map<number, number>()
  for (const c of log.casts) if (c.id != null) counts.set(c.id, (counts.get(c.id) ?? 0) + 1)
  return [...counts]
    .filter(([id]) => id === buff.id || (buff.name && log.abilityNames[id] === buff.name))
    .filter(([, n]) => n <= Math.max(1, minutes * WINDOW_MAX_CASTS_PER_MIN))
    .map(([id]) => id)
}

function windowsOf(log: WindowLog, buffId: number, casters: Set<number>): CooldownWindow[] {
  const buff = log.buffs.find((b) => b.id === buffId)
  if (!buff) return []
  return buff.bands
    .map(([s, e]) => [Math.max(0, s), Math.min(e, log.durationMs), s])
    .filter(([s, e]) => e - s >= WINDOW_MIN_MS)
    .filter(
      // 다른 스킬이 자동으로 켠 구간은 뺀다. 전투 전에 켠 구간은 시전 기록이 없으므로 그대로 둔다
      ([s, e, raw]) =>
        raw <= 0 || log.casts.some((c) => c.id != null && casters.has(c.id) && c.t >= s - ACTIVATE_DELAY_MS && c.t <= e),
    )
    .sort((a, b) => a[0] - b[0])
    .map(([start, end, raw]) => ({
      start,
      end,
      prepull: raw <= 0,
      casts: log.casts.filter((c) => c.t >= start - SAME_MOMENT_MS && c.t <= end),
      lustMs: overlapMs(start, end, log.lust),
      potionMs: overlapMs(start, end, log.potion),
    }))
}

/**
 * 로그들의 쿨기 구간을 버프별로 묶는다. 같은 버프의 n번째 구간끼리 비교할 수 있다.
 * 한 로그에서라도 조건에 맞는 버프는 모든 로그에서 보여 준다 (사용 횟수가 기준을 살짝 넘어 한쪽만 빠지지 않게).
 */
export function cooldownWindows(logs: WindowLog[]): CooldownWindowGroup[] {
  const casters = new Map<number, Set<number>>()
  for (const log of logs) {
    for (const buff of log.buffs) {
      for (const id of activators(log, buff)) casters.set(buff.id, (casters.get(buff.id) ?? new Set()).add(id))
    }
  }
  const groups = [...casters]
    .map(([buffId, ids]) => ({ buffId, ids, windows: logs.map((l) => windowsOf(l, buffId, ids)) }))
    .filter((g) => g.windows.some((w) => w.length))

  // 한 스킬이 이름이 같은 버프를 여러 개 켜면 하나만 남긴다: ID 가 같은 것, 아니면 가장 오래 켜진 것
  const length = (g: (typeof groups)[number]) => g.windows.flat().reduce((a, w) => a + w.end - w.start, 0)
  const rank = (g: (typeof groups)[number]) => (g.ids.has(g.buffId) ? Infinity : length(g))
  const taken = new Set<number>()
  const kept = [...groups]
    .sort((a, b) => rank(b) - rank(a) || a.buffId - b.buffId)
    .filter((g) => {
      if ([...g.ids].some((id) => taken.has(id))) return false
      g.ids.forEach((id) => taken.add(id))
      return true
    })
  const first = (g: (typeof groups)[number]) => Math.min(...g.windows.flat().map((w) => w.start))
  return kept.sort((a, b) => first(a) - first(b)).map(({ buffId, windows }) => ({ buffId, windows }))
}

/** 이어서 쓴 같은 스킬을 묶는다: [1,2,2] → [[1,1],[2,2]] */
export function collapseRepeats(ids: (number | null)[]): { id: number | null; n: number }[] {
  const out: { id: number | null; n: number }[] = []
  for (const id of ids) {
    const last = out[out.length - 1]
    if (last && last.id === id) last.n++
    else out.push({ id, n: 1 })
  }
  return out
}
