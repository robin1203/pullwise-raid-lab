/** 랭킹 후보의 로그 점수. 랭킹 목록(characterRankings)에는 점수가 없어 리포트의 rankings 에서 찾는다. */
import * as queries from '../wcl/queries'
import type { Json, WclClient } from '../wcl/client'

const PARSE_TTL = 24 * 3600 // 점수는 새 기록이 쌓이며 조금씩 바뀌므로 하루만 캐시한다

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s'-]/g, '').toLowerCase()

export interface FightRankingInfo {
  /** 이름·서버가 맞는 플레이어의 로그 점수 (없으면 null) */
  rankPercent: number | null
  /** 그 전투에 증강 기원사가 있었는지 (증강이 늘려 준 피해는 WCL 이 이미 빼고 집계하므로 참고용) */
  hasAugmentation: boolean
}

/** 한 전투의 rankings 에서 점수와 공대 조건을 읽는다 (한 번의 요청) */
export async function fightRankingInfo(
  wcl: WclClient,
  code: string,
  fightId: number,
  metric: string,
  name: string,
  server: string | null,
): Promise<FightRankingInfo> {
  const data = await wcl.query(queries.REPORT_FIGHT_RANKINGS, { code, fightId, metric }, { cacheTtl: PARSE_TTL })
  const fights: Json[] = data.reportData?.report?.rankings?.data ?? []
  let rankPercent: number | null = null
  let hasAugmentation = false
  for (const fight of fights) {
    if (fight.fightID !== fightId) continue
    for (const role of Object.values<Json>(fight.roles ?? {})) {
      for (const c of role?.characters ?? []) {
        if (c.spec === 'Augmentation') hasAugmentation = true
        if (rankPercent == null && norm(c.name) === norm(name) && (!server || norm(c.server?.name) === norm(server)))
          rankPercent = c.rankPercent ?? null
      }
    }
  }
  return { rankPercent, hasAugmentation }
}

/** 한 전투에서 이름·서버가 맞는 플레이어의 rankPercent (없으면 null) */
export async function fightParse(
  wcl: WclClient,
  code: string,
  fightId: number,
  metric: string,
  name: string,
  server: string | null,
): Promise<number | null> {
  return (await fightRankingInfo(wcl, code, fightId, metric, name, server)).rankPercent
}
