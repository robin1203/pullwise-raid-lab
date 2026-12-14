/** 랭킹 후보의 로그 점수. 랭킹 목록(characterRankings)에는 점수가 없어 리포트의 rankings 에서 찾는다. */
import * as queries from '../wcl/queries'
import type { Json, WclClient } from '../wcl/client'

const PARSE_TTL = 24 * 3600 // 점수는 새 기록이 쌓이며 조금씩 바뀌므로 하루만 캐시한다

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s'-]/g, '').toLowerCase()

/** 한 전투에서 이름·서버가 맞는 플레이어의 rankPercent (없으면 null) */
export async function fightParse(
  wcl: WclClient,
  code: string,
  fightId: number,
  metric: string,
  name: string,
  server: string | null,
): Promise<number | null> {
  const data = await wcl.query(queries.REPORT_FIGHT_RANKINGS, { code, fightId, metric }, { cacheTtl: PARSE_TTL })
  const fights: Json[] = data.reportData?.report?.rankings?.data ?? []
  for (const fight of fights) {
    if (fight.fightID !== fightId) continue
    for (const role of Object.values<Json>(fight.roles ?? {})) {
      for (const c of role?.characters ?? []) {
        if (norm(c.name) === norm(name) && (!server || norm(c.server?.name) === norm(server))) return c.rankPercent ?? null
      }
    }
  }
  return null
}
