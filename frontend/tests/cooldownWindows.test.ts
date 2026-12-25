import { describe, expect, it } from 'vitest'
import { type WindowLog, collapseRepeats, cooldownWindows, overlapMs } from '../src/lib/analysis/cooldownWindows'

const log = (o: Partial<WindowLog>): WindowLog => ({
  durationMs: 300_000,
  casts: [],
  buffs: [],
  abilityNames: { 1: '탈태', 2: '안광', 3: '파멸' },
  lust: [],
  potion: [],
  ...o,
})
const meta = { id: 100, name: '탈태' }

describe('쿨기 구간', () => {
  it('직접 켠 구간만 넣고, 안에서 쓴 시전과 겹친 시간을 적는다', () => {
    const [g] = cooldownWindows([
      log({
        casts: [{ t: 9990, id: 1 }, { t: 12_000, id: 3 }, { t: 30_000, id: 3 }, { t: 30_001, id: 3 }, { t: 60_000, id: 2 }],
        buffs: [{ ...meta, bands: [[10_000, 30_000], [60_000, 68_000]] }],
        lust: [[5000, 20_000]],
        potion: [[25_000, 55_000]],
      }),
    ])
    expect(g.buffId).toBe(100)
    // 안광이 자동으로 켠 두 번째 구간은 빠진다
    expect(g.windows).toEqual([
      [
        {
          start: 10_000,
          end: 30_000,
          prepull: false,
          casts: [{ t: 9990, id: 1 }, { t: 12_000, id: 3 }, { t: 30_000, id: 3 }],
          lustMs: 10_000,
          potionMs: 5000,
        },
      ],
    ])
  })

  it('짧은 버프와 자주 쓰는 스킬은 뺀다', () => {
    const casts = [{ t: 0, id: 1 }]
    expect(cooldownWindows([log({ casts, buffs: [{ ...meta, bands: [[0, 4999]] }] })])).toEqual([])
    const often = Array.from({ length: 6 }, (_, i) => ({ t: i * 40_000, id: 1 }))
    expect(cooldownWindows([log({ casts: often, buffs: [{ ...meta, bands: [[0, 20_000]] }] })])).toEqual([])
  })

  it('스킬과 이어지지 않는 자동 발동 버프는 뺀다', () => {
    expect(cooldownWindows([log({ casts: [{ t: 0, id: 3 }], buffs: [{ id: 200, name: '장신구', bands: [[0, 20_000]] }] })])).toEqual([])
    expect(cooldownWindows([log({})])).toEqual([])
  })

  it('전투 전에 켠 구간은 시전 기록이 없어도 넣고, 전투 끝을 넘는 구간은 자른다', () => {
    const [g] = cooldownWindows([
      log({ casts: [{ t: 290_000, id: 1 }], buffs: [{ ...meta, bands: [[-500, 10_000], [290_000, 310_000]] }] }),
    ])
    expect(g.windows[0].map((w) => [w.start, w.end, w.prepull])).toEqual([[0, 10_000, true], [290_000, 300_000, false]])
  })

  it('언어가 다른 로그도 버프 ID 로 짝지고, 한쪽에만 있으면 다른 쪽은 비운다', () => {
    const a = log({ casts: [{ t: 1000, id: 1 }], buffs: [{ ...meta, bands: [[1000, 20_000]] }] })
    const b = log({
      casts: [{ t: 2000, id: 1 }],
      abilityNames: { 1: 'Metamorphosis' },
      buffs: [{ id: 100, name: 'Metamorphosis', bands: [[2000, 20_000]] }],
    })
    expect(cooldownWindows([a, b])[0].windows.map((w) => w.length)).toEqual([1, 1])
    expect(cooldownWindows([a, log({})])[0].windows.map((w) => w.length)).toEqual([1, 0])
  })

  it('한쪽만 횟수 기준을 넘어도 양쪽 다 보여 준다', () => {
    const uses = (n: number) => Array.from({ length: n }, (_, i) => i * 40_000)
    const make = (n: number) =>
      log({ casts: uses(n).map((t) => ({ t, id: 1 })), buffs: [{ ...meta, bands: uses(n).map((t) => [t + 1, t + 20_000]) }] })
    expect(cooldownWindows([make(5), make(6)])[0].windows.map((w) => w.length)).toEqual([5, 6])
  })

  it('같은 스킬이 켠 이름이 같은 버프는 하나만', () => {
    const casts = [{ t: 0, id: 1 }]
    const buffs = [{ ...meta, bands: [[0, 8000]] }, { id: 101, name: '탈태', bands: [[0, 20_000]] }]
    expect(cooldownWindows([log({ casts, buffs })]).map((g) => g.buffId)).toEqual([101])
    expect(cooldownWindows([log({ casts, buffs: [...buffs, { id: 1, name: '탈태', bands: [[0, 6000]] }] })]).map((g) => g.buffId)).toEqual([1])
  })

  it('보조 함수', () => {
    expect(overlapMs(0, 100, [[50, 80], [10, 60], [90, 200]])).toBe(80)
    expect(overlapMs(0, 100, [])).toBe(0)
    expect(collapseRepeats([1, 2, 2, 1])).toEqual([{ id: 1, n: 1 }, { id: 2, n: 2 }, { id: 1, n: 1 }])
  })
})
