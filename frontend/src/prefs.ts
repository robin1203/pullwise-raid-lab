/** 즐겨찾기·최근 고른 캐릭터. 이 브라우저(localStorage)에만 저장한다. */
import type { Character } from './types'

const FAVORITES = 'pullwise.favorites'
const RECENT = 'pullwise.recent'
const RECENT_MAX = 8

function read(key: string): Character[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

const write = (key: string, list: Character[]) => localStorage.setItem(key, JSON.stringify(list))

export const favorites = () => read(FAVORITES)
export const recent = () => read(RECENT)
export const isFavorite = (c: Character) => favorites().some((f) => f.id === c.id)

export function toggleFavorite(c: Character): boolean {
  const list = favorites()
  const on = !list.some((f) => f.id === c.id)
  write(FAVORITES, on ? [...list, c] : list.filter((f) => f.id !== c.id))
  return on
}

export function addRecent(c: Character): void {
  write(RECENT, [c, ...recent().filter((r) => r.id !== c.id)].slice(0, RECENT_MAX))
}

const REGION_SCOPE = 'pullwise.rankingRegions'

/** 랭킹 범위로 마지막에 고른 지역들 */
export function savedRegions(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(REGION_SCOPE) ?? 'null')
    return Array.isArray(v) && v.length ? v : null
  } catch {
    return null
  }
}

export const saveRegions = (regions: string[]) => localStorage.setItem(REGION_SCOPE, JSON.stringify(regions))
