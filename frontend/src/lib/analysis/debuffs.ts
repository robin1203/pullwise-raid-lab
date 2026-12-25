/** 내가 보스에게 건 약화 효과의 가동률. */

export interface DebuffTarget {
  /** 로그 안의 대상 ID. 로그마다 다르다 */
  actorId: number
  /** 게임의 NPC ID. 로그가 달라도 같아서 A·B 를 맞추는 데 쓴다 */
  gameId: number | null
  name: string | null
  auras: { id: number; name?: string | null; uptimeMs: number; uses: number }[]
}

export interface DebuffRow {
  gameId: number | null
  id: number
  /** 전투 시간 대비 가동률(0~1). 걸지 않았으면 null */
  uptime: (number | null)[]
  uses: (number | null)[]
}

export interface DebuffLog {
  durationMs: number
  targets: DebuffTarget[]
}

/**
 * 대상과 약화 효과가 같은 것끼리 로그를 나란히 놓는다.
 * 대상은 효과가 걸려 있던 시간이 긴 순서, 효과는 가동률이 높은 순서.
 */
export function debuffRows(logs: DebuffLog[]): DebuffRow[] {
  const rows = new Map<string, DebuffRow>()
  logs.forEach((log, k) => {
    for (const target of log.targets) {
      for (const aura of target.auras) {
        const key = `${target.gameId ?? `actor${k}-${target.actorId}`}|${aura.id}`
        const row = rows.get(key) ?? { gameId: target.gameId, id: aura.id, uptime: logs.map(() => null), uses: logs.map(() => null) }
        row.uptime[k] = log.durationMs > 0 ? Math.min(1, aura.uptimeMs / log.durationMs) : 0
        row.uses[k] = aura.uses
        rows.set(key, row)
      }
    }
  })
  const best = (r: DebuffRow) => Math.max(...r.uptime.map((u) => u ?? 0))
  const all = [...rows.values()]
  const targetBest = (gameId: number | null) => Math.max(...all.filter((r) => r.gameId === gameId).map(best))
  return all.sort(
    (a, b) => targetBest(b.gameId) - targetBest(a.gameId) || (a.gameId ?? 0) - (b.gameId ?? 0) || best(b) - best(a) || a.id - b.id,
  )
}
