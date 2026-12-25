import { describe, expect, it } from 'vitest'
import { type CastEvent, toCastEvents } from '../src/lib/analysis/castEvents'
import { castGaps, inferChannels } from '../src/lib/analysis/castGaps'

const cast = (t: number, id: number): CastEvent => ({ t, type: 'cast', id })
const begin = (t: number, id: number): CastEvent => ({ t, type: 'begin', id })

describe('시전 이벤트 정리', () => {
  it('fake 와 모르는 종류를 빼고 전투 시작 기준으로 바꾼다', () => {
    const raw = [
      { timestamp: 1200, type: 'cast', abilityGameID: 2 },
      { timestamp: 1100, type: 'begincast', abilityGameID: 2 },
      { timestamp: 1150, type: 'cast', abilityGameID: 3, fake: true },
      { timestamp: 1160, type: 'damage', abilityGameID: 3 },
    ]
    expect(toCastEvents(raw, 1000)).toEqual([begin(100, 2), cast(200, 2)])
  })
})

describe('시전 공백', () => {
  it('즉시 시전 뒤 1.5초를 넘은 부분만 센다', () => {
    const r = castGaps([cast(0, 1), cast(1500, 2), cast(5000, 3)], [], [], 6500)
    expect(r.gaps).toEqual([{ t: 3000, ms: 2000, before: 2, after: 3, endedByDeath: false }])
    expect(r.totalMs).toBe(2000)
    expect(r.ratio).toBeCloseTo(2000 / 6500)
  })

  it('전투 시작과 끝의 공백도 센다', () => {
    const r = castGaps([cast(1000, 1)], [], [], 5000)
    expect(r.gaps).toEqual([
      { t: 2500, ms: 2500, before: 1, after: null, endedByDeath: false },
      { t: 0, ms: 1000, before: null, after: 1, endedByDeath: false },
    ])
  })

  it('시전이 없으면 전투 전체가 공백, 길이 0인 전투는 0', () => {
    expect(castGaps([], [], [], 3000).totalMs).toBe(3000)
    expect(castGaps([], [], [], 0)).toEqual({ totalMs: 0, ratio: 0, gaps: [], deadMs: 0 })
  })

  it('시전 막대는 시작부터 완료까지 시전 중이고, 완료 뒤에는 지연만 봐 준다', () => {
    const r = castGaps([begin(0, 1), cast(3000, 1), cast(4250, 2)], [], [], 4250)
    expect(r.gaps).toEqual([{ t: 3250, ms: 1000, before: 1, after: 2, endedByDeath: false }])
  })

  it('1.5초보다 짧은 시전은 글로벌 쿨다운까지 시전 중이다', () => {
    expect(castGaps([begin(0, 1), cast(1000, 1), cast(1500, 2)], [], [], 1500).totalMs).toBe(0)
  })

  it('취소한 시전은 글로벌 쿨다운만큼만 인정한다', () => {
    const r = castGaps([cast(0, 1), begin(1500, 1), begin(5000, 1), cast(6500, 1)], [], [], 6500)
    expect(r.gaps).toMatchObject([{ t: 3000, ms: 2000 }])
  })

  it('강화 시전은 누르고 있는 동안과 놓은 뒤 글로벌 쿨다운이 시전 중이다', () => {
    const ev: CastEvent[] = [{ t: 0, type: 'empowerStart', id: 9 }, { t: 2500, type: 'empowerEnd', id: 9 }, cast(5000, 1)]
    expect(castGaps(ev, [], [], 5000).gaps).toMatchObject([{ t: 4000, ms: 1000 }])
  })

  it('죽어 있던 시간은 공백에서 빼고 따로 센다', () => {
    const r = castGaps([cast(0, 1), cast(10_000, 2)], [], [4000], 11_000)
    expect(r.gaps).toEqual([{ t: 1500, ms: 2500, before: 1, after: 2, endedByDeath: true }])
    expect(r.deadMs).toBe(6000)
  })

  it('되살아나지 못하면 전투 끝까지 사망 시간, 중복 사망 기록은 한 번만', () => {
    const r = castGaps([cast(0, 1)], [], [1000, 1200], 10_000)
    expect(r.totalMs).toBe(0)
    expect(r.deadMs).toBe(9000)
  })
})

describe('정신 집중 추정', () => {
  const uses = [0, 10_000, 20_000]
  const bands = uses.map((t) => [t, t + 4000])

  it('버프가 켜진 동안 다른 시전이 없던 스킬은 버프가 끝날 때까지 시전 중', () => {
    const ev = uses.flatMap((t) => [cast(t, 7), cast(t + 4000, 1)])
    expect(inferChannels(ev, [{ id: 7, bands }])).toEqual(new Set([7]))
    expect(castGaps(ev, [{ id: 7, bands }], [], 25_500).gaps.map((g) => g.ms)).toEqual([4500, 4500])
  })

  it('한 번이라도 다른 시전이 끼거나 사용 횟수가 적으면 정신 집중이 아니다', () => {
    const ev = [...uses.map((t) => cast(t, 7)), cast(11_000, 1)].sort((a, b) => a.t - b.t)
    expect(inferChannels(ev, [{ id: 7, bands }]).size).toBe(0)
    expect(inferChannels([cast(0, 7), cast(10_000, 7)], [{ id: 7, bands }]).size).toBe(0)
  })
})
