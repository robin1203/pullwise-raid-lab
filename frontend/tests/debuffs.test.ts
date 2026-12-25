import { describe, expect, it } from 'vitest'
import { type DebuffTarget, debuffRows } from '../src/lib/analysis/debuffs'

const target = (actorId: number, gameId: number | null, auras: [number, number, number][]): DebuffTarget => ({
  actorId,
  gameId,
  name: null,
  auras: auras.map(([id, uptimeMs, uses]) => ({ id, uptimeMs, uses })),
})

describe('약화 효과 가동률', () => {
  it('대상 ID 가 달라도 같은 NPC 끼리 맞추고, 전투 시간으로 나눈다', () => {
    const a = { durationMs: 100_000, targets: [target(67, 3, [[10, 50_000, 5]])] }
    const b = { durationMs: 200_000, targets: [target(199, 3, [[10, 150_000, 8], [11, 20_000, 1]])] }
    expect(debuffRows([a, b])).toEqual([
      { gameId: 3, id: 10, uptime: [0.5, 0.75], uses: [5, 8] },
      { gameId: 3, id: 11, uptime: [null, 0.1], uses: [null, 1] },
    ])
  })

  it('보스가 여럿이면 대상별로 묶는다', () => {
    const log = { durationMs: 100, targets: [target(1, 5, [[10, 20, 1]]), target(2, 4, [[10, 90, 1], [11, 5, 1]])] }
    expect(debuffRows([log]).map((r) => [r.gameId, r.id])).toEqual([[4, 10], [4, 11], [5, 10]])
  })

  it('비어 있거나 길이가 0인 전투', () => {
    expect(debuffRows([{ durationMs: 100, targets: [] }])).toEqual([])
    expect(debuffRows([{ durationMs: 0, targets: [target(1, 5, [[10, 20, 1]])] }])[0].uptime).toEqual([0])
  })

  it('NPC ID 를 모르면 로그끼리 섞지 않고, 100%를 넘지 않는다', () => {
    const log = { durationMs: 100, targets: [target(1, null, [[10, 120, 1]])] }
    expect(debuffRows([log, log]).map((r) => r.uptime)).toEqual([[1, null], [null, 1]])
  })
})
