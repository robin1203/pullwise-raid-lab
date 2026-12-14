/** 참고 캐릭터 후보: 같은 보스·난이도·직업·특성 랭킹에서 내 킬과 조건이 비슷한 순으로 정렬. */
import * as queries from '../wcl/queries'
import type { Json, WclClient } from '../wcl/client'
import { reportUrl } from './characters'

const RANKINGS_TTL = 30 * 60

// 유사도 가중치: 전투 시간 차이 1% = 0.01.
// 쐐기 단수 1단 차이 = 전투 시간 10% 차이, 아이템 레벨 1 차이 = 전투 시간 2% 차이로 본다.
const BRACKET_WEIGHT: Record<string, number> = { keystone: 0.1, itemLevel: 0.02 }

const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits

/** 값이 작을수록 내 킬과 비슷하다. */
export function similarity(candidate: Json, refDurationMs: number | null, refBracket: number | null, kind: string): Json {
  let score = 0
  let durationDiffPct: number | null = null
  let bracketDiff: number | null = null
  if (refDurationMs && candidate.durationMs) {
    durationDiffPct = ((candidate.durationMs - refDurationMs) / refDurationMs) * 100
    score += Math.abs(durationDiffPct) / 100
  }
  if (refBracket != null && candidate.bracket != null) {
    bracketDiff = candidate.bracket - refBracket
    score += Math.abs(bracketDiff!) * (BRACKET_WEIGHT[kind] ?? 0.02)
  }
  return {
    score: round(score, 4),
    durationDiffPct: durationDiffPct == null ? null : round(durationDiffPct, 1),
    bracketDiff,
  }
}

export function normalizeRanking(entry: Json, rankNo: number): Json {
  const report = entry.report ?? {}
  const server = entry.server ?? {}
  return {
    rank: rankNo,
    name: entry.name ?? null,
    server: server.name ?? null,
    region: server.region ?? null,
    label: `${entry.name}-${server.name}`,
    spec: entry.spec ?? null,
    amount: entry.amount ?? null,
    durationMs: entry.duration ?? null,
    bracket: entry.bracketData ?? null,
    startTime: entry.startTime ?? null,
    reportCode: report.code ?? null,
    fightId: report.fightID ?? null,
    url: reportUrl(report.code ?? '', report.fightID),
    guild: entry.guild?.name ?? null,
  }
}

export interface ReferenceQuery {
  encounterId: number
  difficulty: number | null
  metric: string
  classSlug: string | null
  specSlug: string | null
  serverRegion: string | null
  partition: number | null
  pages: number
  refDurationMs: number | null
  refBracket: number | null
  kind: string
  sort: string
}

export async function referenceCandidates(wcl: WclClient, q: ReferenceQuery): Promise<Json> {
  const candidates: Json[] = []
  let encounterName: string | null = null
  let hasMore = false
  for (let page = 1; page <= q.pages; page++) {
    const data = await wcl.query(
      queries.ENCOUNTER_CHARACTER_RANKINGS,
      {
        encounterId: q.encounterId,
        difficulty: q.difficulty,
        metric: q.metric,
        className: q.classSlug,
        specName: q.specSlug,
        serverRegion: q.serverRegion,
        partition: q.partition,
        page,
      },
      { cacheTtl: RANKINGS_TTL },
    )
    const encounter = data.worldData?.encounter ?? {}
    encounterName = encounter.name ?? null
    const result = encounter.characterRankings ?? {}
    for (const entry of result.rankings ?? []) candidates.push(normalizeRanking(entry, candidates.length + 1))
    hasMore = Boolean(result.hasMorePages)
    if (!hasMore) break
  }
  for (const c of candidates) c.similarity = similarity(c, q.refDurationMs, q.refBracket, q.kind)
  if (q.sort === 'similar' && (q.refDurationMs || q.refBracket != null)) {
    candidates.sort((a, b) => a.similarity.score - b.similarity.score || a.rank - b.rank)
  }
  return { encounterId: q.encounterId, encounterName, hasMorePages: hasMore, candidates }
}
