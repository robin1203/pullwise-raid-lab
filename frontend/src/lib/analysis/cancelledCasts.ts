/** 취소한 시전: 시작했지만 완료되지 않은 시전의 스킬별 횟수. */
import { type CastEvent, pairCasts } from './castEvents'

export interface CancelledCastSummary {
  /** 취소 횟수가 많은 순서 */
  rows: { id: number | null; count: number }[]
  total: number
  /** 시전 시작 기록 수 (완료 기록이 한 번도 없는 스킬은 뺀다) */
  started: number
  /** 시전 중 사망하거나 전투가 끝나 결과를 모르는 횟수. 취소에 넣지 않는다 */
  unfinished: number
  /** 완료 기록이 한 번도 없어 취소인지 알 수 없는 스킬 */
  unknown: { id: number | null; count: number }[]
}

function countById(ids: (number | null)[]): { id: number | null; count: number }[] {
  const counts = new Map<number | null, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count)
}

export function cancelledCasts(events: CastEvent[], deaths: number[]): CancelledCastSummary {
  const attempts = pairCasts(events, deaths)
  const idsOf = (...outcomes: string[]) => attempts.filter((a) => outcomes.includes(a.outcome)).map((a) => a.id)
  const cancelled = idsOf('cancelled')
  const unknown = idsOf('unpaired')
  return {
    rows: countById(cancelled),
    total: cancelled.length,
    started: attempts.length - unknown.length,
    unfinished: idsOf('death', 'open').length,
    unknown: countById(unknown),
  }
}
