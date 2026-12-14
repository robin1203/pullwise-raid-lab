/** 분석 자료에 쓰는 숫자·시간 표기 */

export function fmtTime(ms: number | null | undefined): string {
  if (ms == null) return '-'
  const neg = ms < 0
  const total = Math.abs(ms) / 1000
  const m = Math.floor(total / 60)
  const s = total - m * 60
  return `${neg ? '-' : ''}${m}:${s.toFixed(1).padStart(4, '0')}`
}

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export function fmtNum(n: number | null | undefined): string {
  return n == null ? '-' : intFmt.format(Math.round(n))
}

export function fmtPct(x: number | null | undefined, digits = 1): string {
  return x == null ? '-' : `${x.toFixed(digits)}%`
}

/** 부호를 붙인 수: +1,234 / -0.5%p */
export function signed(n: number | null | undefined, digits = 0, suffix = ''): string {
  if (n == null) return '-'
  const f = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'always',
  })
  return `${f.format(n)}${suffix}`
}

const kst = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function fmtDate(ms: number | null | undefined): string {
  if (!ms) return '-'
  const p = Object.fromEntries(kst.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} KST`
}

function cell(v: unknown): string {
  return String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

export function table(headers: string[], rows: unknown[][]): string {
  const out = [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`]
  for (const r of rows) out.push(`| ${r.map(cell).join(' | ')} |`)
  return out.join('\n')
}

export function csvBlock(headers: string[], rows: unknown[][]): string {
  const esc = (v: unknown) => {
    const s = String(v)
    return /[,"\n]/.test(s) ? `"${s}"` : s
  }
  const lines = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))]
  return '```csv\n' + lines.join('\n') + '\n```'
}

export function safeFilename(text: string): string {
  return (
    text
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 120) || 'pullwise'
  )
}
