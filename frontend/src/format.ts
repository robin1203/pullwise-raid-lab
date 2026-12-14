import type { BracketKind } from './types'

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '-'
  const total = Math.round(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatDate(ms: number | null | undefined): string {
  if (!ms) return '-'
  return new Date(ms).toLocaleString('ko-KR', {
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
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
