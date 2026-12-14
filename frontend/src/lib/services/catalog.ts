/** 잘 바뀌지 않는 기준 데이터: 지역, 서버, 직업·특성, 확장팩별 레이드/던전. */
import * as queries from '../wcl/queries'
import { type Json, WclClient, WclError } from '../wcl/client'

export const WEEK = 7 * 24 * 3600
export const DAY = 24 * 3600

export class Catalog {
  private wcl: WclClient

  constructor(wcl: WclClient) {
    this.wcl = wcl
  }

  async regions(): Promise<Json[]> {
    const data = await this.wcl.query(queries.REGIONS, {}, { cacheTtl: WEEK })
    return data.worldData.regions ?? []
  }

  async region(code: string): Promise<Json> {
    const c = code.trim().toLowerCase()
    for (const region of await this.regions()) {
      if (c === region.compactName.toLowerCase() || c === region.slug.toLowerCase()) return region
    }
    throw new WclError(`알 수 없는 지역입니다: ${c}`)
  }

  async servers(regionId: number): Promise<Json[]> {
    const servers: Json[] = []
    for (let page = 1; ; page++) {
      const data = await this.wcl.query(queries.REGION_SERVERS, { regionId, page }, { cacheTtl: WEEK })
      const pagination = data.worldData.region.servers
      servers.push(...(pagination.data ?? []))
      if (!pagination.has_more_pages || page >= 50) return servers
    }
  }

  async classes(): Promise<Json[]> {
    const data = await this.wcl.query(queries.CLASSES, {}, { cacheTtl: WEEK })
    return data.gameData.classes ?? []
  }

  async classById(classId: number): Promise<Json | null> {
    return (await this.classes()).find((c) => c.id === classId) ?? null
  }

  async zones(expansionId?: number | null): Promise<Json> {
    const expansions: Json[] = (await this.wcl.query(queries.EXPANSIONS, {}, { cacheTtl: WEEK })).worldData.expansions ?? []
    if (!expansions.length) throw new WclError('확장팩 목록을 받지 못했습니다.')
    let expansion: Json | undefined
    if (expansionId == null) {
      expansion = expansions.reduce((a, b) => (b.id > a.id ? b : a))
    } else {
      expansion = expansions.find((e) => e.id === expansionId)
      if (!expansion) throw new WclError(`알 수 없는 확장팩입니다: ${expansionId}`)
    }
    const data = await this.wcl.query(queries.EXPANSION_ZONES, { expansionId: expansion.id }, { cacheTtl: DAY })
    return {
      expansion,
      expansions: [...expansions].sort((a, b) => b.id - a.id),
      zones: (data.worldData.zones ?? []).map(annotateZone),
    }
  }
}

/**
 * 쐐기 던전 zone 이면 'keystone', 아니면 'itemLevel'.
 * WCL 의 Zone.brackets.type 은 쐐기 시즌에서 "Keystone Level" 이다 (공식 SDK 스냅샷 기준).
 */
export function bracketKind(zone: Json): 'keystone' | 'itemLevel' {
  const type = String(zone.brackets?.type ?? '').toLowerCase()
  return type.includes('keystone') ? 'keystone' : 'itemLevel'
}

export function annotateZone(zone: Json): Json {
  return { ...zone, bracketKind: bracketKind(zone) }
}

/** 랭킹 기록의 spec 문자열(예: "Beast Mastery" 또는 "BeastMastery")을 API 인자용 slug 로 */
export function specSlug(cls: Json | null, spec: string | null): string | null {
  if (!spec) return null
  for (const s of cls?.specs ?? []) {
    if (spec === s.name || spec === s.slug) return s.slug
  }
  return spec.replace(/ /g, '')
}
