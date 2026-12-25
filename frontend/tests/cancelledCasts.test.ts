import { describe, expect, it } from 'vitest'
import type { CastEvent } from '../src/lib/analysis/castEvents'
import { cancelledCasts } from '../src/lib/analysis/cancelledCasts'

const cast = (t: number, id: number): CastEvent => ({ t, type: 'cast', id })
const begin = (t: number, id: number): CastEvent => ({ t, type: 'begin', id })

describe('취소한 시전', () => {
  it('시작 기록이 없으면 비어 있다', () => {
    const empty = { rows: [], total: 0, started: 0, unfinished: 0, unknown: [] }
    expect(cancelledCasts([], [])).toEqual(empty)
    expect(cancelledCasts([cast(0, 1), cast(1500, 2)], [])).toEqual(empty)
  })

  it('완료 전에 다른 시작이 나오면 취소로 세고, 많은 순으로 놓는다', () => {
    const r = cancelledCasts(
      [begin(0, 1), begin(1000, 2), begin(2000, 2), begin(3000, 1), cast(5000, 1), begin(6000, 2), cast(8000, 2)],
      [],
    )
    expect(r).toMatchObject({ rows: [{ id: 2, count: 2 }, { id: 1, count: 1 }], total: 3, started: 5, unfinished: 0 })
  })

  it('시전 중 끼어든 즉시 시전은 취소가 아니다', () => {
    expect(cancelledCasts([begin(0, 1), cast(500, 9), cast(2000, 1)], []).total).toBe(0)
  })

  it('거의 동시에 찍힌 같은 스킬의 시작은 중복 기록으로 본다', () => {
    expect(cancelledCasts([begin(0, 1), begin(50, 1), cast(2000, 1)], [])).toMatchObject({ total: 0, started: 1 })
  })

  it('한참 뒤의 같은 스킬 완료는 다른 시전이다', () => {
    expect(cancelledCasts([begin(0, 1), cast(20_000, 1)], []).total).toBe(1)
  })

  it('사망과 전투 종료로 끝난 시전은 취소에 넣지 않는다', () => {
    const r = cancelledCasts([begin(0, 1), cast(2000, 1), begin(3000, 1), begin(30_000, 1)], [4000])
    expect(r).toMatchObject({ total: 0, unfinished: 2, started: 3 })
  })

  it('완료 기록이 한 번도 없는 스킬은 따로 센다', () => {
    const r = cancelledCasts([begin(0, 7), begin(5000, 7), begin(9000, 1), cast(10_000, 1)], [])
    expect(r).toMatchObject({ total: 0, started: 1, unknown: [{ id: 7, count: 2 }] })
  })
})
