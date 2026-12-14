/** 로그인한 사람의 캐릭터, 그리고 한 전투에 있던 플레이어 명단 (캐릭터 입력칸의 후보로 쓴다). */
import * as queries from '../wcl/queries'
import { type Json, WclAuthError, WclClient, WclError, WclRateLimited } from '../wcl/client'
import type { Catalog } from './catalog'
import { REPORT_TTL } from './reportLog'

const ME_TTL = 60 * 60

export interface MyCharacters {
  characters: Json[]
  /** 예전에 로그인해서 캐릭터 목록을 읽을 권한(view-user-profile)이 없는 토큰 */
  needsRelogin: boolean
}

export async function myCharacters(wcl: WclClient, catalog: Catalog): Promise<MyCharacters> {
  let data: Json
  try {
    data = await wcl.query(queries.CURRENT_USER_CHARACTERS, {}, { cacheTtl: ME_TTL, allowPartial: true })
  } catch (e) {
    if (e instanceof WclError && !(e instanceof WclAuthError) && !(e instanceof WclRateLimited)) return { characters: [], needsRelogin: true }
    throw e
  }
  const list: Json[] | null | undefined = data.userData?.currentUser?.characters
  if (!Array.isArray(list)) return { characters: [], needsRelogin: true }
  const classes = new Map((await catalog.classes()).map((c) => [c.id, c]))
  const characters = list
    .filter((c) => c?.server)
    .map((c) => {
      const cls = classes.get(c.classID)
      return {
        id: c.id,
        name: c.name,
        level: c.level ?? null,
        hidden: c.hidden ?? false,
        server: { name: c.server.name, slug: c.server.slug },
        region: c.server.region?.compactName ?? c.server.region?.slug?.toUpperCase() ?? '',
        classId: c.classID ?? null,
        className: cls?.name ?? null,
        classSlug: cls?.slug ?? null,
        label: `${c.name}-${c.server.name}`,
      }
    })
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.label.localeCompare(b.label))
  return { characters, needsRelogin: false }
}

/** 한 전투에 있던 플레이어 전원 (같은 전투 같은 특성 탭과 같은 요청이라 캐시를 같이 쓴다). */
export async function fightRoster(wcl: WclClient, code: string, fightId: number): Promise<Json[]> {
  const data = await wcl.query(
    queries.REPORT_FIGHT_ROSTER,
    { code, fightId, dataType: 'DamageDone' },
    { cacheTtl: REPORT_TTL },
  )
  const report = data.reportData?.report
  const fight = report?.fights?.[0]
  if (!fight) return []
  const inFight = new Set<number>(fight.friendlyPlayers ?? [])
  return (report.masterData?.actors ?? [])
    .filter((a: Json) => inFight.has(a.id) && a.name)
    .map((a: Json) => ({ name: a.name, server: a.server ?? null, className: a.subType ?? null }))
    .sort((a: Json, b: Json) => a.name.localeCompare(b.name))
}
