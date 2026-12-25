/** 보스 페이즈: Warcraft Logs 의 페이즈 전환 목록을 구간으로 바꾼다. 시각은 전투 시작 기준 ms. */

export interface FightPhase {
  /** 'P1'. 같은 페이즈가 다시 나오면 'P1-2' */
  label: string
  id: number
  name: string | null
  intermission: boolean
  start: number
  end: number
}

interface PhaseMeta {
  id: number
  name?: string | null
  isIntermission?: boolean | null
}

/**
 * 전환 목록에는 시작 시각만 있어서, 끝은 다음 전환이나 전투 끝으로 본다.
 * 같은 id 는 같은 페이즈이므로 이름표도 순서가 아니라 id 로 붙인다 (A·B 가 서로 다른 순서로 겪어도 짝이 맞는다).
 */
export function fightPhases(
  transitions: { id: number; startTime: number }[] | null | undefined,
  meta: PhaseMeta[] | null | undefined,
  fightStart: number,
  fightEnd: number,
): FightPhase[] {
  const byId = new Map((meta ?? []).map((m) => [m.id, m]))
  const starts = (transitions ?? [])
    .map((t) => ({ id: t.id, start: Math.max(0, t.startTime - fightStart) }))
    .filter((t) => t.start < fightEnd - fightStart)
    .sort((a, b) => a.start - b.start)
  const seen = new Map<number, number>()
  const out: FightPhase[] = []
  starts.forEach((t, i) => {
    const end = starts[i + 1]?.start ?? fightEnd - fightStart
    if (end <= t.start) return // 같은 순간에 이어진 전환은 마지막 것만 남긴다
    const nth = (seen.get(t.id) ?? 0) + 1
    seen.set(t.id, nth)
    const m = byId.get(t.id)
    out.push({
      label: `P${t.id}` + (nth > 1 ? `-${nth}` : ''),
      id: t.id,
      name: m?.name || null,
      intermission: Boolean(m?.isIntermission),
      start: t.start,
      end,
    })
  })
  return out
}

/** 그 시각의 페이즈. 경계의 시각은 새 페이즈로 보고, 전투 전이거나 정보가 없으면 undefined */
export function phaseAt(phases: FightPhase[], t: number): FightPhase | undefined {
  return phases.find((p) => t >= p.start && t < p.end) ?? (phases.length && t >= phases[phases.length - 1].end ? phases[phases.length - 1] : undefined)
}
