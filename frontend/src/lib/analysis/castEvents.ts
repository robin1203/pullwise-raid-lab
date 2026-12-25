/** 시전 이벤트를 정리하고, 시전 시작과 완료를 짝짓는다. 시각은 모두 전투 시작 기준 ms. */

export type CastEventType = 'begin' | 'cast' | 'empowerStart' | 'empowerEnd'

export interface CastEvent {
  t: number
  type: CastEventType
  id: number | null
}

/** 'death' 는 시전 중 사망, 'open' 은 전투가 끝날 때까지 결과가 없는 시전, 'unpaired' 는 완료 기록이 한 번도 없는 스킬 */
export type CastOutcome = 'completed' | 'cancelled' | 'death' | 'open' | 'unpaired'

export interface CastAttempt {
  start: number
  end: number | null
  id: number | null
  outcome: CastOutcome
}

// 같은 스킬의 시작이 이 시간 안에 두 번 찍히면 중복 기록으로 본다.
// 사람이 시전을 끊고 다시 누르기에는 너무 짧은 간격이다.
export const DUPLICATE_BEGIN_MS = 100
// 시작에서 완료까지 이보다 오래 걸리면 같은 시전으로 짝짓지 않는다.
// 시전 막대가 10초를 넘는 전투 스킬은 거의 없고, 끊은 뒤 나중에 즉시 시전한 것과 헷갈리지 않게 한다.
export const MAX_CAST_MS = 10_000

const TYPES: Record<string, CastEventType> = {
  begincast: 'begin',
  cast: 'cast',
  empowerstart: 'empowerStart',
  empowerend: 'empowerEnd',
}

/** Warcraft Logs Casts 이벤트 → CastEvent. WCL 이 자동으로 만든(fake) 시전은 뺀다. */
export function toCastEvents(
  raw: { timestamp: number; type: string; abilityGameID?: number | null; fake?: boolean }[],
  fightStart: number,
): CastEvent[] {
  return raw
    .filter((e) => e.type in TYPES && !e.fake)
    .map((e) => ({ t: e.timestamp - fightStart, type: TYPES[e.type], id: e.abilityGameID ?? null }))
    .sort((a, b) => a.t - b.t)
}

/**
 * 시전 시작마다 결과를 정한다.
 * 같은 스킬의 완료가 나오면 완료, 그 전에 다른 시작이 나오면 취소다.
 * 시전 중에 쓸 수 있는 즉시 시전이 있어서, 다른 스킬의 완료가 끼어든 것만으로는 취소로 보지 않는다.
 */
export function pairCasts(events: CastEvent[], deaths: number[] = []): CastAttempt[] {
  const everCompleted = new Set(events.filter((e) => e.type === 'cast').map((e) => e.id))
  const out: CastAttempt[] = []
  let pending: CastEvent | null = null

  const settle = (begin: CastEvent, until: number | null) => {
    const died = deaths.some((d) => d >= begin.t && (until == null || d <= until))
    let outcome: CastOutcome = until == null ? 'open' : 'cancelled'
    if (!everCompleted.has(begin.id)) outcome = 'unpaired'
    else if (died) outcome = 'death'
    out.push({ start: begin.t, end: null, id: begin.id, outcome })
  }

  for (const e of events) {
    if (e.type === 'begin') {
      if (pending && !(pending.id === e.id && e.t - pending.t <= DUPLICATE_BEGIN_MS)) settle(pending, e.t)
      pending = e
    } else if (e.type === 'cast' && pending && e.id === pending.id) {
      if (e.t - pending.t <= MAX_CAST_MS) out.push({ start: pending.t, end: e.t, id: e.id, outcome: 'completed' })
      else settle(pending, e.t)
      pending = null
    }
  }
  if (pending) settle(pending, null)
  return out
}
