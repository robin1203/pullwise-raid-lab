import { describe, expect, it } from 'vitest'
import { fightPhases, phaseAt } from '../src/lib/analysis/phases'

const meta = [
  { id: 1, name: 'Stage One', isIntermission: false },
  { id: 2, name: 'Intermission', isIntermission: true },
]
const at = (id: number, startTime: number) => ({ id, startTime })

describe('보스 페이즈', () => {
  it('끝은 다음 전환이나 전투 끝', () => {
    expect(fightPhases([at(1, 1000), at(2, 61_000)], meta, 1000, 101_000)).toEqual([
      { label: 'P1', id: 1, name: 'Stage One', intermission: false, start: 0, end: 60_000 },
      { label: 'P2', id: 2, name: 'Intermission', intermission: true, start: 60_000, end: 100_000 },
    ])
  })

  it('정보가 없으면 빈 목록', () => {
    expect(fightPhases(null, meta, 0, 1000)).toEqual([])
    expect(fightPhases([], undefined, 0, 1000)).toEqual([])
    expect(phaseAt([], 10)).toBeUndefined()
  })

  it('같은 페이즈가 다시 나오면 번호를 붙이고, 이름이 없어도 동작한다', () => {
    const p = fightPhases([at(3, 40), at(1, 0), at(2, 10), at(1, 20)], meta, 0, 100)
    expect(p.map((x) => [x.label, x.name])).toEqual([['P1', 'Stage One'], ['P2', 'Intermission'], ['P1-2', 'Stage One'], ['P3', null]])
  })

  it('길이가 0이거나 전투가 끝난 뒤의 전환은 뺀다', () => {
    expect(fightPhases([at(1, 0), at(2, 0), at(3, 100)], meta, 0, 100).map((x) => x.label)).toEqual(['P2'])
  })

  it('경계의 시각은 새 페이즈, 전투 끝은 마지막 페이즈', () => {
    const p = fightPhases([at(1, 0), at(2, 50)], meta, 0, 100)
    expect([-5, 0, 49, 50, 100].map((t) => phaseAt(p, t)?.label)).toEqual([undefined, 'P1', 'P1', 'P2', 'P2'])
  })
})
