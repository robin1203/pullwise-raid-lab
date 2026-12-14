import type { BracketKind } from './types'

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '-'
  const total = Math.round(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** 표에 쓰는 짧은 날짜: 올해면 '10/21 21:55', 다른 해면 '25/10/21 21:55' */
export function formatDate(ms: number | null | undefined): string {
  if (!ms) return '-'
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  const date = `${p(d.getMonth() + 1)}/${p(d.getDate())}`
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${String(d.getFullYear()).slice(2)}/`
  return `${year}${date} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function formatAmount(n: number | null | undefined): string {
  if (n === null || n === undefined) return '-'
  return Math.round(n).toLocaleString('ko-KR')
}

export function formatPercent(n: number | null | undefined): string {
  if (n === null || n === undefined) return '-'
  return `${Math.floor(n)}`
}

export function bracketLabel(kind: BracketKind): string {
  return kind === 'keystone' ? '단수' : '템렙'
}

export function formatBracket(kind: BracketKind, value: number | null | undefined): string {
  if (value === null || value === undefined) return '-'
  return kind === 'keystone' ? `+${value}` : String(value)
}

export function signed(n: number | null | undefined, suffix = ''): string {
  if (n === null || n === undefined) return '-'
  if (n === 0) return `±0${suffix}`
  return `${n > 0 ? '+' : ''}${n}${suffix}`
}

/** Warcraft Logs 의 점수 색 구간 */
export function parseClass(n: number | null | undefined): string {
  if (n === null || n === undefined) return ''
  if (n >= 100) return 'parse-gold'
  if (n >= 99) return 'parse-pink'
  if (n >= 95) return 'parse-orange'
  if (n >= 75) return 'parse-purple'
  if (n >= 50) return 'parse-blue'
  if (n >= 25) return 'parse-green'
  return 'parse-gray'
}
