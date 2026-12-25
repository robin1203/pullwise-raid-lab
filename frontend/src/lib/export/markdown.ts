/** 선택한 로그들을 AI 채팅에 붙여 넣을 마크다운 분석 자료로 만든다. */
import type { Json } from '../wcl/client'
import { KOREAN_LANGS } from '../services/reportLog'
import { type CancelledCastSummary, cancelledCasts } from '../analysis/cancelledCasts'
import { type CastGap, type CastGapSummary, castGaps } from '../analysis/castGaps'
import { type CooldownWindow, collapseRepeats, cooldownWindows } from '../analysis/cooldownWindows'
import { type DebuffRow, debuffRows } from '../analysis/debuffs'
import { type FightPhase, phaseAt } from '../analysis/phases'
import { csvBlock, fmtDate, fmtNum, fmtPct, fmtTime, signed, table } from './format'

export const SECTIONS: Record<string, string> = {
  phases: '보스 페이즈',
  skills: '스킬별 요약',
  cooldowns: '쿨기 사용 시점',
  activity: '시전 공백·취소',
  buffs: '버프 가동',
  debuffs: '약화 효과',
  windows: '쿨기 구간 안의 시전',
  deaths: '사망',
  gear: '장비·특성·스탯',
  casts: '전체 시전 순서',
  boss: '보스 시전 타임라인',
}
export const DEFAULT_SECTIONS = Object.keys(SECTIONS)

const DIFFICULTY: Record<number, string> = { 3: '일반', 4: '영웅', 5: '신화', 10: '쐐기' }
const SLOT: Record<number, string> = {
  0: '머리', 1: '목', 2: '어깨', 3: '속옷', 4: '가슴', 5: '허리', 6: '다리', 7: '발',
  8: '손목', 9: '손', 10: '반지1', 11: '반지2', 12: '장신구1', 13: '장신구2',
  14: '등', 15: '주무기', 16: '보조무기', 17: '원거리', 18: '휘장',
}

// 쿨기형 버프로 보고 사용 구간을 적는 기준: 사용 횟수 이하, 가동률 이하
const COOLDOWN_MAX_USES = 20
const COOLDOWN_MAX_UPTIME = 0.8
const BUFF_ROWS = 40
// 쿨기로 보고 사용 시점 표에 넣는 스킬: 분당 이 횟수 이하로 시전한 스킬
const COOLDOWN_MAX_PER_MIN = 2.0
// 전투 내내 유지된 버프(영약·음식·공대 버프)로 보는 가동률
const ALWAYS_ON = 0.9

// 블러드 계열과 주요 외부 버프. 이름은 Warcraft Logs gameData.ability 로 확인했다 (2026-12)
export const LUST_IDS: Record<number, string> = {
  2825: 'Bloodlust', 32182: 'Heroism', 80353: 'Time Warp', 264667: 'Primal Rage',
  390386: 'Fury of the Aspects', 466904: "Harrier's Cry", 386540: 'Temporal Warp',
  444257: 'Thunderous Drums', 381301: 'Feral Hide Drums', 230935: 'Drums of the Mountain',
  256740: 'Drums of the Maelstrom', 309658: 'Drums of Deathly Ferocity',
}
export const MAJOR_EXTERNAL_IDS: Record<number, string> = { 10060: 'Power Infusion', 395152: 'Ebon Might', 410089: 'Prescience' }
// 가장 긴 공백을 몇 개까지 적을지
const GAP_ROWS = 5
// '한눈에 보는 차이'에 넣는 공백 비율 차이(%p). 6분 전투에서 약 11초로, 추정 오차보다 충분히 크다
const GAP_HIGHLIGHT_PCT = 3
// 취소 횟수 차이(분당). 2분에 1번꼴로, 이보다 작으면 6분 전투에서 몇 번 차이라 우연과 구분하기 어렵다
const CANCEL_HIGHLIGHT_PER_MIN = 0.5
// 반지·장신구는 두 칸 중 어디에 꼈는지가 중요하지 않다
const PAIRED_SLOTS: [number, number][] = [
  [10, 11],
  [12, 13],
]

export interface ExportLog {
  role: string
  meta: Json
  bundle: Json
}

/** 스킬·NPC·아이템 ID → 이름. 한국어 클라이언트 로그의 이름, 영어 이름, 로그 원문 순으로 쓴다. */
export class Names {
  ko: Record<string, string> = {}
  koNpc: Record<string, string> = {}
  koItem: Record<string, string> = {}
  koEncounter: Record<string, string> = {}

  constructor(bundles: Json[]) {
    for (const b of bundles) {
      if (!KOREAN_LANGS.includes(String(b.report.lang ?? '').toLowerCase())) continue
      if (b.fight.encounterId && b.fight.name) this.koEncounter[b.fight.encounterId] ??= b.fight.name
      for (const [k, v] of Object.entries<string>(b.abilityNames ?? {})) this.ko[k] ??= v
      for (const [k, v] of Object.entries<string>(b.npcNames ?? {})) this.koNpc[k] ??= v
      for (const g of b.player.gear ?? []) if (g.id && g.name) this.koItem[g.id] ??= g.name
    }
  }

  npc(cast: Json): string {
    const gid = cast.sourceGameId
    return (gid != null && this.koNpc[gid]) || cast.source || '?'
  }

  get(bundle: Json, abilityId: number | null | undefined, fallback?: string | null): string {
    if (abilityId == null) return '?'
    const en = bundle.abilityNamesEn ?? {}
    return this.ko[abilityId] || en[abilityId] || bundle.abilityNames?.[abilityId] || fallback || String(abilityId)
  }

  encounter(fight: Json): string {
    return this.koEncounter[fight.encounterId] || fight.name || '?'
  }

  item(g: Json): string {
    return (g.id && this.koItem[g.id]) || g.nameEn || g.name || '?'
  }
}

const seconds = (b: Json) => (b.fight.durationMs || 0) / 1000
const minutes = (b: Json) => seconds(b) / 60 || 1
const amountRows = (b: Json, metric: string): Json[] => (metric === 'hps' ? b.healing : b.damage)
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0)

function dps(b: Json, metric: string): number | null {
  const secs = seconds(b)
  if (!secs) return null
  return sum(amountRows(b, metric).map((r) => r.total)) / secs
}

function castTimes(b: Json): Map<number, number[]> {
  const out = new Map<number, number[]>()
  for (const c of b.casts) {
    if (!out.has(c.id)) out.set(c.id, [])
    out.get(c.id)!.push(c.t)
  }
  return out
}

/** 전투 물약 버프인지. 스킬 이름은 언어마다 달라 아이콘 파일 이름으로 본다 (영약 'flask' 는 뺀다). */
const GAP_GUIDE =
  '\n- 시전 공백은 추정값입니다. 글로벌 쿨다운을 1.5초로 보고, 그보다 늦게 시작한 만큼만 셉니다. 가속으로 글로벌 쿨다운이 짧아지면 실제 공백은 더 깁니다. ' +
  '정신 집중은 같은 ID의 버프가 남는 스킬만 구분하므로 나머지는 공백으로 잡힐 수 있고, 취소한 시전은 끊은 시각을 몰라 1.5초까지만 시전 중으로 봅니다. ' +
  '사망한 때부터 다음 시전까지는 공백에서 뺐습니다. 이동·기믹·대상 없음 같은 이유는 구분하지 못합니다.' +
  '\n- 취소한 시전은 시작했지만 완료 기록이 없는 시전입니다. 이동·차단·의도한 취소를 구분하지 못하고, 정신 집중을 일찍 끊은 것은 들어가지 않습니다. ' +
  '취소 직후 같은 스킬이 즉시 시전되면 완료로 잡힐 수 있습니다.'

const WINDOW_GUIDE =
  '\n- 쿨기 구간은 직접 쓴 스킬과 ID나 이름이 같은 내 버프 중, 그 스킬을 분당 1회 이하로 쓰고 5초 이상 이어진 것입니다. ' +
  '다른 스킬이 자동으로 켠 구간과 물약은 뺐습니다. 버프가 남지 않는 쿨기와 소환수의 시전은 나오지 않고, 여러 쿨기가 겹치면 같은 시전이 양쪽에 들어갑니다.'

/** 드물게 켜는 내 버프 (쿨기로 보는 기준) */
function isCooldownBuff(b: Json, a: Json): boolean {
  return a.origin === 'self' && a.uses > 0 && a.uses <= COOLDOWN_MAX_USES && uptime(b, a) <= COOLDOWN_MAX_UPTIME
}

function windowLog(b: Json) {
  const bandsOf = (match: (a: Json) => boolean) => b.buffs.filter(match).flatMap((a: Json) => a.bands)
  return {
    durationMs: b.fight.durationMs || 0,
    casts: b.casts,
    // 물약은 쿨기가 아니라서 구간으로 만들지 않고, 겹친 시간으로만 적는다
    buffs: b.buffs.filter((a: Json) => isCooldownBuff(b, a) && !isPotion(a)),
    abilityNames: b.abilityNames ?? {},
    lust: bandsOf((a) => a.id in LUST_IDS),
    potion: bandsOf(isPotion),
  }
}

function windowText(w: CooldownWindow | undefined): string {
  if (!w) return '-'
  const overlap = []
  if (w.lustMs) overlap.push(`블러드 ${secText(w.lustMs)}`)
  if (w.potionMs) overlap.push(`물약 ${secText(w.potionMs)}`)
  const span = `${fmtTime(w.start)}${w.prepull ? '(전투 전)' : ''}~${fmtTime(w.end)}`
  return `${span}, 시전 ${w.casts.length}회` + (overlap.length ? `, 겹침: ${overlap.join('·')}` : '')
}

/** 쿨기 구간마다 안에서 쓴 스킬의 횟수와 순서. n번째 구간끼리 나란히 놓는다 */
function windowSection(logs: ExportLog[], names: Names): string {
  const roles = logs.map((l) => l.role)
  const out = ['\n### 쿨기 구간 안의 시전']
  const groups = cooldownWindows(logs.map((l) => windowLog(l.bundle)))
  if (!groups.length) out.push('\n조건에 맞는 쿨기 구간 없음')
  for (const g of groups) {
    const owner = logs.find((_, i) => g.windows[i].length)!.bundle
    const buff = owner.buffs.find((a: Json) => a.id === g.buffId)
    out.push(`\n#### ${names.get(owner, g.buffId, buff?.name)} (${g.buffId})\n`)
    const nth = Array.from({ length: Math.max(...g.windows.map((w) => w.length)) }, (_, i) => i)
    out.push(table(['구간', ...roles], nth.map((n) => [n + 1, ...g.windows.map((w) => windowText(w[n]))])))

    // 구간별 횟수: 로그가 달라도 스킬 ID 로 맞춘다
    const ids = new Map<number | null, Json>()
    g.windows.forEach((ws, i) => ws.forEach((w) => w.casts.forEach((c) => ids.has(c.id) || ids.set(c.id, logs[i].bundle))))
    const count = (w: CooldownWindow | undefined, id: number | null) => (w ? w.casts.filter((c) => c.id === id).length : '-')
    const total = (id: number | null) => sum(g.windows.flat().map((w) => Number(count(w, id))))
    if (ids.size) {
      out.push('\n구간별 횟수\n')
      out.push(
        table(
          ['스킬', ...nth.flatMap((n) => roles.map((r) => (logs.length > 1 ? `${n + 1} ${r}` : `${n + 1}`)))],
          [...ids]
            .sort(([x], [y]) => total(y) - total(x))
            .map(([id, b]) => [names.get(b, id), ...nth.flatMap((n) => g.windows.map((ws) => count(ws[n], id)))]),
        ),
      )
      out.push('\n시전 순서 (×n 은 연속 사용)\n')
      for (const n of nth) {
        g.windows.forEach((ws, i) => {
          if (!ws[n]) return
          const order = collapseRepeats(ws[n].casts.map((c) => c.id))
            .map((c) => names.get(logs[i].bundle, c.id) + (c.n > 1 ? `×${c.n}` : ''))
            .join(' > ')
          out.push(`- ${n + 1}${logs.length > 1 ? ` ${roles[i]}` : ''}: ${order || '시전 없음'}`)
        })
      }
    }
  }
  return out.join('\n')
}

const gapsOf = (b: Json): CastGapSummary =>
  castGaps(b.castEvents ?? [], b.buffs, b.deaths.map((d: Json) => d.t), b.fight.durationMs || 0)

const cancelsOf = (b: Json): CancelledCastSummary => cancelledCasts(b.castEvents ?? [], b.deaths.map((d: Json) => d.t))

const secText = (ms: number) => `${(ms / 1000).toFixed(1)}초`

const DEBUFF_GUIDE =
  '\n- 약화 효과는 내가 직접 보스에게 건 것만 적었습니다. 소환수가 건 것과 보스가 아닌 적은 뺐습니다. ' +
  '가동률은 전투 전체 시간 대비라서, 잠깐만 나오는 보스는 낮게 나옵니다. 횟수에는 갱신도 들어갑니다.'

const debuffRowsOf = (logs: ExportLog[]): DebuffRow[] =>
  debuffRows(logs.map((l) => ({ durationMs: l.bundle.fight.durationMs || 0, targets: l.bundle.debuffs ?? [] })))

/** 약화 효과 행의 대상·효과 이름 */
function debuffNames(logs: ExportLog[], r: DebuffRow, names: Names): { target: string; aura: string } {
  const owner = logs[r.uptime.findIndex((u) => u != null)].bundle
  const target = owner.debuffs.find((t: Json) => t.gameId === r.gameId && t.auras.some((a: Json) => a.id === r.id))
  return { target: names.npc({ sourceGameId: r.gameId, source: target?.name }), aura: names.get(owner, r.id) }
}

function debuffSection(logs: ExportLog[], names: Names): string {
  const roles = logs.map((l) => l.role)
  const compare = logs.length > 1
  const last = logs.length - 1
  const out = ['\n### 내가 보스에게 건 약화 효과\n']
  const missing = logs.filter((l) => !l.bundle.debuffs).map((l) => l.role)
  const pct = (u: number | null) => (u == null ? '-' : fmtPct(u * 100))
  const rows = debuffRowsOf(logs)
  if (rows.length) {
    out.push(
      table(
        [
          '대상',
          '약화 효과',
          'ID',
          ...roles.map((r) => (compare ? `가동률 ${r}` : '가동률')),
          ...(compare ? ['차이'] : []),
          ...roles.map((r) => (compare ? `횟수 ${r}` : '횟수')),
        ],
        rows.map((r) => {
          const n = debuffNames(logs, r, names)
          const diff = missing.length ? '-' : signed(((r.uptime[last] ?? 0) - (r.uptime[0] ?? 0)) * 100, 1, '%p')
          return [n.target, n.aura, r.id, ...r.uptime.map(pct), ...(compare ? [diff] : []), ...r.uses.map((u) => u ?? '-')]
        }),
      ),
    )
  } else if (!missing.length) out.push('보스에게 건 약화 효과 없음')
  if (missing.length) out.push(`${rows.length ? '\n' : ''}- ${missing.join('·')}의 약화 효과 정보를 불러오지 못했습니다.`)
  return out.join('\n')
}

const phasesOf = (b: Json, secs: string[]): FightPhase[] => (secs.includes('phases') ? (b.fight.phases ?? []) : [])

/** 시각 목록. 페이즈를 알면 페이즈마다 묶는다: [P1] 0:10.0, 0:50.0 [P2] 2:30.0 */
function timesByPhase(times: number[], phases: FightPhase[]): string {
  let current: string | undefined
  return times
    .map((t, i) => {
      const label = phaseAt(phases, t)?.label
      const sep = i ? (label !== current ? ' ' : ', ') : ''
      const tag = label && label !== current ? `[${label}] ` : ''
      current = label
      return sep + tag + fmtTime(t)
    })
    .join('')
}

/** 비교 조건에 넣는 페이즈 행. 같은 페이즈끼리 나란히 놓는다 */
function phaseRows(logs: ExportLog[]): unknown[][] {
  const all: FightPhase[][] = logs.map((l) => l.bundle.fight.phases ?? [])
  const labels = [...new Set(all.flatMap((ps) => ps.map((p) => p.label)))]
  const find = (ps: FightPhase[], label: string) => ps.find((p) => p.label === label)
  // 한쪽만 겪은 페이즈도 시간 순서에 맞게 놓는다
  const first = (label: string) => Math.min(...all.map((ps) => find(ps, label)?.start ?? Infinity))
  return labels
    .sort((x, y) => {
      const both = all.find((ps) => find(ps, x) && find(ps, y))
      return both ? find(both, x)!.start - find(both, y)!.start : first(x) - first(y)
    })
    .map((label) => {
      const p = all.map((ps) => find(ps, label)).find(Boolean)!
      const title = `페이즈 ${label}: ${p.name ?? '이름 없음'}${p.intermission ? ' (사이 페이즈)' : ''}`
      const cell = (x: FightPhase | undefined) => (x ? `${fmtTime(x.start)}부터 ${secText(x.end - x.start)}` : '-')
      return [title, ...all.map((ps) => cell(find(ps, label)))]
    })
}

function gapText(b: Json, g: CastGap | undefined, names: Names, phases: FightPhase[]): string {
  if (!g) return '-'
  const from = g.before == null ? '전투 시작' : names.get(b, g.before)
  const to = g.endedByDeath ? '사망' : g.after == null ? '전투 끝' : names.get(b, g.after)
  return `${timesByPhase([g.t], phases)}, ${secText(g.ms)} (${from} → ${to})`
}

/** 시전 공백 (추정). 로그가 하나면 한 열만 나온다 */
function activitySection(logs: ExportLog[], names: Names, secs: string[]): string {
  const roles = logs.map((l) => l.role)
  const bundles = logs.map((l) => l.bundle)
  const gaps = bundles.map(gapsOf)
  const rows: unknown[][] = [
    ['총 공백 (추정)', ...gaps.map((g) => secText(g.totalMs))],
    ['전투 시간 대비', ...gaps.map((g) => fmtPct(g.ratio * 100))],
  ]
  if (gaps.some((g) => g.deadMs)) rows.push(['사망으로 뺀 시간', ...gaps.map((g) => (g.deadMs ? secText(g.deadMs) : '-'))])
  const longest = Math.min(GAP_ROWS, Math.max(...gaps.map((g) => g.gaps.length)))
  for (let i = 0; i < longest; i++) rows.push([`긴 공백 ${i + 1}`, ...gaps.map((g, k) => gapText(bundles[k], g.gaps[i], names, phasesOf(bundles[k], secs)))])
  return '\n### 시전 공백 (추정)\n\n' + table(['항목', ...roles], rows) + '\n' + cancelledTable(logs, names)
}

function cancelledTable(logs: ExportLog[], names: Names): string {
  const cancels = logs.map((l) => cancelsOf(l.bundle))
  const mins = logs.map((l) => minutes(l.bundle))
  const perLog = (xs: string[]) => (logs.length > 1 ? xs.map((x, i) => `${logs[i].role} ${x}`).join(', ') : xs[0])
  const out = ['\n### 취소한 시전\n']
  if (cancels.some((c) => c.total)) {
    // 스킬 이름은 처음 나온 로그의 것을 쓴다
    const ids = new Map<number | null, Json>()
    cancels.forEach((c, i) => c.rows.forEach((r) => ids.has(r.id) || ids.set(r.id, logs[i].bundle)))
    const count = (c: CancelledCastSummary, id: number | null) => c.rows.find((r) => r.id === id)?.count ?? 0
    const total = (id: number | null) => sum(cancels.map((c) => count(c, id)))
    const cells = (counts: number[]) => [...counts, ...counts.map((n, i) => (n / mins[i]).toFixed(2))]
    out.push(
      table(
        ['스킬', 'ID', ...logs.map((l) => `횟수 ${l.role}`), ...logs.map((l) => `분당 ${l.role}`)],
        [
          ...[...ids]
            .sort(([x], [y]) => total(y) - total(x))
            .map(([id, b]) => [names.get(b, id), id ?? '-', ...cells(cancels.map((c) => count(c, id)))]),
          ['**합계**', '-', ...cells(cancels.map((c) => c.total))],
        ],
      ),
    )
  } else out.push('취소한 시전 없음')
  out.push('\n- 시전 시작 기록: ' + perLog(cancels.map((c) => `${c.started}회`)))
  if (cancels.some((c) => c.unfinished)) {
    out.push('- 시전 중 사망하거나 전투가 끝난 횟수 (취소에 넣지 않음): ' + perLog(cancels.map((c) => `${c.unfinished}회`)))
  }
  cancels.forEach((c, i) => {
    if (!c.unknown.length) return
    const list = c.unknown.map((u) => `${names.get(logs[i].bundle, u.id)} ${u.count}회`).join(', ')
    out.push(`- ${logs[i].role}에서 완료 기록이 한 번도 없어 취소인지 알 수 없는 스킬: ${list}`)
  })
  return out.join('\n')
}

function hasSupport(b: Json): boolean {
  const s = b.player?.supportDamage
  return Boolean(s && (s.taken > 0 || s.given > 0))
}

function supportText(b: Json): string {
  const s = b.player?.supportDamage
  const sec = b.fight.durationMs / 1000
  if (!s || !sec || (!s.taken && !s.given)) return '없음'
  const parts = []
  if (s.taken) parts.push(`${fmtNum(s.taken / sec)} 받음 (DPS 에서 뺌)`)
  if (s.given) parts.push(`${fmtNum(s.given / sec)} 줌 (내 DPS 에 포함)`)
  return parts.join(', ')
}

export function isPotion(buff: Json): boolean {
  const icon = String(buff.icon ?? '').toLowerCase()
  return icon.includes('potion') && !icon.includes('flask')
}

export function potionTimes(b: Json): number[] {
  return b.buffs
    .filter(isPotion)
    .flatMap((a: Json) => a.bands.map((band: number[]) => band[0]))
    .sort((x: number, y: number) => x - y)
}

const timeWithPrepull = (t: number) => (t <= 0 ? `${fmtTime(t)}(전투 전)` : fmtTime(t))

function buffTimes(b: Json, ids: Record<number, string>, names: Names): string[] {
  const out: [number, string][] = []
  for (const a of b.buffs) {
    if (!(a.id in ids)) continue
    const label = names.get(b, a.id, ids[a.id])
    for (const [s] of a.bands) out.push([s, `${timeWithPrepull(s)} ${label}`])
  }
  return out.sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)).map((x) => x[1])
}

const uptime = (b: Json, buff: Json) => buff.uptimeMs / (b.fight.durationMs || 1)

/** 전투 내내 유지된, 내가 건 것이 아닌 버프 (영약·음식·공대 버프 등) */
function alwaysOn(b: Json, names: Names): string[] {
  return b.buffs.filter((a: Json) => a.origin !== 'self' && uptime(b, a) >= ALWAYS_ON).map((a: Json) => names.get(b, a.id))
}

export function render(logs: ExportLog[], metric = 'dps', sections?: string[] | null): string {
  const secs = (sections ?? DEFAULT_SECTIONS).filter((s) => s in SECTIONS)
  const names = new Names(logs.map((l) => l.bundle))
  const metricLabel = metric.toUpperCase()
  const amountLabel = metric === 'hps' ? '치유' : '피해'
  const first = logs[0].bundle.fight
  const compare = logs.length > 1
  const sameFight = compare && new Set(logs.map((l) => `${l.bundle.report.code}#${l.bundle.fight.id}`)).size === 1

  const out: string[] = []
  out.push(`# Pullwise 분석 자료: ${names.encounter(first)} (${DIFFICULTY[first.difficulty] ?? first.difficulty})`)
  const roles = logs.map((l) => `**${l.role}** = ${l.role === 'A' ? '내 캐릭터' : '비교 대상'}`).join(' · ')
  out.push(`${roles}. 모든 시각은 각 전투 시작을 0:00.0 으로 맞춘 값입니다.`)

  out.push('\n## 요청\n')
  out.push('(예시 문장입니다. 원하는 질문으로 고쳐 쓰세요.)\n')
  if (compare) {
    out.push(
      `A와 B의 로그를 비교해서 A의 ${metricLabel}가 B보다 낮은 원인을 찾아 주세요.\n\n` +
        "1. '한눈에 보는 차이'에서 시작하되, 결론마다 'A·B 나란히 비교'나 플레이어별 상세의 숫자를 근거로 붙여 주세요.\n" +
        '2. 원인을 **공대 조건**(전투 시간, 블러드, 외부 버프, 공대 구성처럼 A가 바꿀 수 없는 것), ' +
        '**장비**(템렙, 장신구, 스탯), **운영**(시전 빈도, 쿨기 시점, 버프 가동률)으로 나누고, ' +
        `각 원인이 ${metricLabel} 차이에서 대략 얼마를 차지하는지 숫자로 어림해 주세요.\n` +
        '3. 스킬·특성의 효과는 이 로그의 패치 기준으로 판단해야 합니다. 효과를 확실히 모르는 스킬은 스킬 ID로 확인이 필요하다고 적고, ' +
        '자료로 알 수 없는 것은 추측하지 말고 알 수 없다고 말해 주세요.\n' +
        '4. 마지막에 A가 다음 전투에서 바꿀 점을 효과가 큰 순서로 3~5개, 바로 실천할 수 있는 문장으로 정리해 주세요.',
    )
  } else {
    out.push(
      `이 로그를 보고 ${metricLabel}를 올리려면 무엇을 바꿔야 하는지 알려 주세요.\n\n` +
        '1. 시전 빈도, 쿨기 사용 시점, 버프 가동률, 장비를 근거로 들고, 근거가 된 숫자를 함께 적어 주세요.\n' +
        '2. 스킬·특성의 효과는 이 로그의 패치 기준으로 판단해야 합니다. 효과를 확실히 모르는 스킬은 스킬 ID로 확인이 필요하다고 적고, ' +
        '자료로 알 수 없는 것은 추측하지 말고 알 수 없다고 말해 주세요.\n' +
        '3. 마지막에 다음 전투에서 바꿀 점을 효과가 큰 순서로 3~5개 정리해 주세요.',
    )
  }

  out.push('\n## 읽는 법\n')
  out.push(
    '- 스킬명은 한국어 클라이언트 로그에 나온 이름을 우선 쓰고, 없으면 영어 이름(중국어 등 다른 언어 로그), 그다음 로그 원문 이름입니다. ' +
      'ID는 스킬 ID입니다 (https://www.wowhead.com/ko/spell=ID).\n' +
      '- 시전 수는 실제 시전(cast)만 셉니다. 시전 시작(begincast)과 Warcraft Logs가 자동으로 만든 시전은 뺐습니다.\n' +
      `- ${amountLabel}는 소환수를 포함한 합계입니다. 초당 ${amountLabel}는 그 스킬의 ${amountLabel} ÷ 전투 시간(초)이라 전투 길이가 달라도 바로 비교할 수 있습니다. ` +
      `비중은 그 캐릭터 전체 ${amountLabel} 대비입니다.\n` +
      "- 버프는 건 사람으로 나눴습니다. '내 버프'는 내가(소환수 포함) 건 버프입니다. 다른 플레이어가 건 버프는 " +
      '블러드 계열·마력 주입 같은 주요 외부 버프만 적고, 힐러의 지속 치유 같은 나머지는 뺐습니다. ' +
      "전투 내내 유지된 영약·음식·공대 버프는 '상시 버프'에 이름만 적었습니다.\n" +
      '- 물약은 버프 기록으로 셉니다. 0:00.0(전투 전)은 전투 시작 전에 먹은 물약입니다.' +
      (metric === 'dps' && logs.some((l) => hasSupport(l.bundle))
        ? "\n- 증강 기원사가 칠흑의 힘·예지 등으로 늘려 준 피해는 Warcraft Logs가 받은 사람의 피해에서 빼고 기원사의 피해에 넣습니다. " +
          "이 자료의 피해·DPS(스킬별 표 포함)도 이미 뺀 값이고, 뺀 양은 비교 조건의 '증강 기여분'에 적었습니다. " +
          '마력 주입 같은 다른 외부 버프는 빼지 않습니다.'
        : '') +
      (logs.some((l) => phasesOf(l.bundle, secs).length)
        ? '\n- [P1] 같은 표시는 그 시각의 보스 페이즈입니다. 이름과 시작 시각은 비교 조건에 있고, P1-2 는 같은 페이즈가 두 번째로 나온 것입니다.'
        : '') +
      (secs.includes('activity') ? GAP_GUIDE : '') +
      (secs.includes('debuffs') ? DEBUFF_GUIDE : '') +
      (secs.includes('windows') ? WINDOW_GUIDE : ''),
  )

  out.push('\n## 비교 조건\n')
  out.push(conditions(logs, metric, names, secs))
  if (sameFight) {
    out.push(
      '\nA와 B는 **같은 전투(같은 풀)**에 함께 있었습니다. 전투 시간, 보스 패턴, 공대 버프·구성이 같으므로 ' +
        '차이는 대부분 개인의 운영(시전 순서, 쿨기 시점, 장비·특성)에서 나옵니다.',
    )
  }

  if (compare) out.push(highlightSection(logs, metric, secs))
  if (compare) out.push(comparison(logs, names, metric, secs))
  for (const log of logs) out.push(playerSection(log, names, metric, secs, compare))

  if (secs.includes('boss')) {
    out.push('\n## 전투 맥락: 보스 시전 타임라인\n')
    out.push(
      '보스로 분류된 적의 시전(cast)만 적었습니다. 같은 시각(0.1초)에 같은 기술을 여러 번 시전하면 한 줄로 묶고 횟수를 적었습니다.\n',
    )
    for (const log of sameFight ? logs.slice(0, 1) : logs) {
      const title = sameFight ? 'A·B 공통 전투' : `${log.role} 전투`
      out.push(`\n### ${title}의 보스 시전\n`)
      const rows = collapseBossCasts(log.bundle, names)
      out.push(rows.length ? csvBlock(['시간', '시전자', '스킬', 'ID', '횟수'], rows) : '보스 시전 기록이 없습니다.')
    }
  }
  return out.join('\n').trim() + '\n'
}

function collapseBossCasts(b: Json, names: Names): unknown[][] {
  const grouped = new Map<string, unknown[]>()
  for (const c of b.bossCasts) {
    const t = fmtTime(c.t)
    const key = JSON.stringify([t, c.sourceGameId || c.source, c.id])
    const row = grouped.get(key)
    if (row) (row[4] as number)++
    else grouped.set(key, [t, names.npc(c), names.get(b, c.id), c.id, 1])
  }
  return [...grouped.values()]
}

function conditions(logs: ExportLog[], metric: string, names: Names, secs: string[]): string {
  const headers = ['항목', ...logs.map((l) => l.role)]
  const row = (label: string, fn: (m: Json, b: Json) => unknown) => [label, ...logs.map((l) => fn(l.meta, l.bundle))]
  const first = logs[0].bundle
  const rows = [
    row(
      '캐릭터',
      (_, b) =>
        `${b.player.name}-${b.player.server || '?'}` +
        (b.player.nameInReport ? ` (로그 속 예전 이름: ${b.player.nameInReport})` : ''),
    ),
    row('지역', (_, b) => b.report.region || '-'),
    row('직업 · 특성', (_, b) => `${b.player.class || '-'} · ${b.player.spec || '-'}`),
    row('보스/던전', (_, b) => names.encounter(b.fight)),
    row('난이도', (_, b) => DIFFICULTY[b.fight.difficulty] ?? b.fight.difficulty),
  ]
  if (logs.some((l) => l.bundle.fight.keystoneLevel)) rows.push(row('쐐기 단수', (_, b) => b.fight.keystoneLevel || '-'))
  rows.push(
    row('결과', (_, b) => (b.fight.kill ? '킬' : '실패')),
    row('전투 시간', (_, b) => fmtTime(b.fight.durationMs)),
    ...(secs.includes('phases') ? phaseRows(logs) : []),
    row(metric.toUpperCase(), (m, b) => fmtNum(m.amount ? m.amount : dps(b, metric))),
    row('점수 (WCL 백분위)', (m) => (m.rankPercent == null ? '-' : m.rankPercent.toFixed(0))),
    row('분당 전체 시전 (APM)', (_, b) => (b.casts.length / minutes(b)).toFixed(1)),
    row('캐릭터 템렙', (_, b) => b.player.itemLevel || '-'),
    row('공대 평균 템렙', (_, b) => (b.fight.averageItemLevel == null ? '-' : b.fight.averageItemLevel.toFixed(1))),
    row('인원', (_, b) => b.fight.size || '-'),
    row('블러드 (공대 조건)', (_, b) => buffTimes(b, LUST_IDS, names).join(', ') || '없음'),
    row('주요 외부 버프', (_, b) => buffTimes(b, MAJOR_EXTERNAL_IDS, names).join(', ') || '없음'),
  )
  if (metric === 'dps' && logs.some((l) => hasSupport(l.bundle))) {
    rows.push(row('증강 기여분 (WCL이 이미 뺀 DPS)', (_, b) => supportText(b)))
  }
  rows.push(
    row('물약', (_, b) => potionTimes(b).map(timeWithPrepull).join(', ') || '없음'),
    row('사망 횟수', (_, b) => b.deaths.length),
  )
  if (logs.length > 1) {
    const base = first.player.talentImportCode
    rows.push(
      row('특성 (가져오기 코드)', (_, b) =>
        b === first
          ? '기준'
          : !base || !b.player.talentImportCode
            ? '-'
            : b.player.talentImportCode === base
              ? 'A와 같음'
              : 'A와 다름',
      ),
    )
  }
  rows.push(
    row('전투 날짜', (_, b) => fmtDate(b.fight.absoluteStart)),
    row('로그 언어', (_, b) => b.report.lang || '-'),
    row('원본', (_, b) => b.report.url),
  )
  return table(headers, rows)
}

function comparison(logs: ExportLog[], names: Names, metric: string, secs: string[]): string {
  const roles = logs.map((l) => l.role)
  const bundles = logs.map((l) => l.bundle)
  const last = bundles.length - 1
  const amountLabel = metric === 'hps' ? '치유' : '피해'
  const out = ['\n## A·B 나란히 비교\n']
  out.push(`차이는 모두 ${roles[last]}−${roles[0]} 입니다. 양수면 ${roles[last]}가 더 높습니다.`)

  if (secs.includes('skills')) {
    out.push(`\n### 스킬별 비교 (초당 ${amountLabel} 순)\n`)
    const casts = bundles.map(castTimes)
    const amounts = bundles.map((b) => new Map<number, number>(amountRows(b, metric).map((r) => [r.id, r.total])))
    const totals = amounts.map((a) => sum([...a.values()]))
    const ids = new Set<number>([...amounts.flatMap((a) => [...a.keys()]), ...casts.flatMap((c) => [...c.keys()])])
    const rows: { maxPs: number; maxN: number; id: number; perSec: number[]; counts: number[] }[] = []
    for (const id of ids) {
      const perSec = amounts.map((a, k) => (a.get(id) ?? 0) / (seconds(bundles[k]) || 1))
      const counts = casts.map((c) => c.get(id)?.length ?? 0)
      if (!perSec.some(Boolean) && !counts.some(Boolean)) continue
      rows.push({ maxPs: Math.max(...perSec), maxN: Math.max(...counts), id, perSec, counts })
    }
    rows.sort((a, b) => b.maxPs - a.maxPs || b.maxN - a.maxN || a.id - b.id)
    const headers = [
      '스킬',
      'ID',
      ...roles.map((r) => `분당 시전 ${r}`),
      ...roles.map((r) => `초당 ${amountLabel} ${r}`),
      '차이',
      ...roles.map((r) => `비중 ${r}`),
    ]
    const totalPs = totals.map((t, k) => t / (seconds(bundles[k]) || 1))
    const body: unknown[][] = [
      [
        '**합계**',
        '-',
        ...bundles.map((b) => (b.casts.length / minutes(b)).toFixed(1)),
        ...totalPs.map(fmtNum),
        signed(totalPs[last] - totalPs[0]),
        ...bundles.map(() => '100%'),
      ],
    ]
    for (const r of rows) {
      const b0 = amounts[0].has(r.id) || casts[0].has(r.id) ? bundles[0] : bundles[last]
      body.push([
        names.get(b0, r.id),
        r.id,
        ...r.counts.map((n, k) => (n ? (n / minutes(bundles[k])).toFixed(2) : '-')),
        ...r.perSec.map((v) => (v ? fmtNum(v) : '-')),
        r.perSec.some(Boolean) ? signed(r.perSec[last] - r.perSec[0]) : '-',
        ...amounts.map((a, k) => (a.get(r.id) && totals[k] ? fmtPct(((a.get(r.id) as number) / totals[k]) * 100) : '-')),
      ])
    }
    out.push(table(headers, body))
  }

  if (secs.includes('cooldowns')) out.push(cooldownTable(logs, names, secs))
  if (secs.includes('activity')) out.push(activitySection(logs, names, secs))
  if (secs.includes('debuffs')) out.push(debuffSection(logs, names))
  if (secs.includes('windows')) out.push(windowSection(logs, names))

  if (secs.includes('buffs')) {
    out.push('\n### 내 버프 가동률 비교 (내가 건 버프)\n')
    const own = bundles.map((b) => new Map<number, Json>(b.buffs.filter((a: Json) => a.origin === 'self').map((a: Json) => [a.id, a])))
    const ids = [...new Set<number>(own.flatMap((o) => [...o.keys()]))]
    const best = (id: number) => Math.max(...own.map((o, k) => (o.has(id) ? uptime(bundles[k], o.get(id)!) : 0)))
    const ranked = ids.sort((a, b) => best(b) - best(a) || a - b).slice(0, BUFF_ROWS)
    const body = ranked.map((id) => {
      const ups = own.map((o, k) => (o.has(id) ? uptime(bundles[k], o.get(id)!) * 100 : null))
      const b0 = bundles[own.findIndex((o) => o.has(id))]
      return [
        names.get(b0, id),
        id,
        ...ups.map((u) => (u != null ? fmtPct(u) : '-')),
        signed((ups[last] ?? 0) - (ups[0] ?? 0), 1, '%p'),
        ...own.map((o) => (o.has(id) ? o.get(id)!.uses : '-')),
      ]
    })
    out.push(table(['버프', 'ID', ...roles.map((r) => `가동률 ${r}`), '차이', ...roles.map((r) => `횟수 ${r}`)], body))
    for (const log of logs) {
      const always = alwaysOn(log.bundle, names)
      if (always.length) out.push(`\n- 상시 버프 ${log.role}: ` + always.join(', '))
    }
  }

  if (secs.includes('gear')) {
    out.push('\n### 장비 비교\n')
    const raw = bundles.map((b) => new Map<number, Json>((b.player.gear ?? []).map((g: Json) => [g.slot, g])))
    const gear = [raw[0], ...raw.slice(1).map((gs) => alignPairs(raw[0], gs))]
    const slots = [...new Set<number>(gear.flatMap((gs) => [...gs.keys()]))].sort((a, b) => a - b)
    const cellOf = (g: Json | undefined) => {
      if (!g) return '-'
      const extra = [String(g.itemLevel || '?')]
      if (g.enchant) extra.push(g.enchant)
      if (g.gems) extra.push(`보석 ${g.gems}`)
      return `${names.item(g)} (${extra.join(', ')})`
    }
    const body = slots.map((slot) => {
      const items = gear.map((gs) => gs.get(slot))
      const ids = new Set(items.filter(Boolean).map((g) => g!.id))
      const same = ids.size === 1 && items.every(Boolean) ? '같음' : '다름'
      return [SLOT[slot] ?? slot, ...items.map(cellOf), same]
    })
    out.push(table(['부위', ...roles, '같은 아이템'], body))

    out.push('\n### 스탯 비교\n')
    const stats: Json[] = bundles.map((b) => b.player.stats ?? {})
    const keys = [...new Set(stats.flatMap((st) => Object.keys(st)))].filter(
      (k) => k !== 'Item Level' && stats.some((st) => st[k]),
    )
    const rows = keys.map((k) => [
      k,
      ...stats.map((st) => fmtNum(st[k])),
      signed((stats[last][k] || 0) - (stats[0][k] || 0)),
    ])
    out.push(table(['스탯', ...roles, '차이'], rows))
  }
  return out.join('\n')
}

export interface Highlight {
  title: string
  items: string[]
}

const HIGHLIGHT_ROWS = 3

/**
 * 한눈에 보는 차이: 나란히 비교 표에서 차이가 큰 항목만 숫자로 뽑는다 (해석은 하지 않는다).
 * 로그가 하나면 빈 목록.
 */
export function highlights(logs: ExportLog[], metric = 'dps', sections: string[] = DEFAULT_SECTIONS): Highlight[] {
  if (logs.length < 2) return []
  const names = new Names(logs.map((l) => l.bundle))
  const a = logs[0].bundle
  const b = logs[logs.length - 1].bundle
  const metricLabel = metric.toUpperCase()
  const arrow = (x: string, y: string, d: string) => `${x} → ${y} (${d})`
  const out: Highlight[] = []

  // 전체
  const overall: string[] = []
  const amount = (l: ExportLog) => (l.meta.amount ? l.meta.amount : dps(l.bundle, metric))
  const [ma, mb] = [amount(logs[0]), amount(logs[logs.length - 1])]
  if (ma && mb) overall.push(`${metricLabel}: ` + arrow(fmtNum(ma), fmtNum(mb), signed(mb - ma)))
  const [ta, tb] = [a.fight.durationMs, b.fight.durationMs]
  if (ta && tb && Math.abs(tb - ta) / ta >= 0.05) overall.push('전투 시간: ' + arrow(fmtTime(ta), fmtTime(tb), signed((tb - ta) / 1000, 0, '초')))
  const [pa, pb] = [a.casts.length / minutes(a), b.casts.length / minutes(b)]
  if (pa && Math.abs(pb - pa) / pa >= 0.05) overall.push('분당 전체 시전 (APM): ' + arrow(pa.toFixed(1), pb.toFixed(1), signed(pb - pa, 1)))
  if (sections.includes('activity')) {
    const [ra, rb] = [gapsOf(a).ratio * 100, gapsOf(b).ratio * 100]
    if (Math.abs(rb - ra) >= GAP_HIGHLIGHT_PCT) overall.push('시전 공백 비율 (추정): ' + arrow(fmtPct(ra), fmtPct(rb), signed(rb - ra, 1, '%p')))
    const [ca, cb] = [cancelsOf(a).total / minutes(a), cancelsOf(b).total / minutes(b)]
    if (Math.abs(cb - ca) >= CANCEL_HIGHLIGHT_PER_MIN) overall.push('분당 취소한 시전: ' + arrow(ca.toFixed(2), cb.toFixed(2), signed(cb - ca, 2)))
  }
  if (overall.length) out.push({ title: '전체', items: overall })

  // 초당 피해(치유) 차이가 큰 스킬
  const ps = (x: Json) => new Map<number, number>(amountRows(x, metric).map((r: Json) => [r.id, r.total / (seconds(x) || 1)]))
  const [psa, psb] = [ps(a), ps(b)]
  const totalA = sum([...psa.values()])
  const skillRows = [...new Set([...psa.keys(), ...psb.keys()])]
    .map((id) => ({ id, x: psa.get(id) ?? 0, y: psb.get(id) ?? 0 }))
    .filter((r) => Math.abs(r.y - r.x) >= totalA * 0.03)
    .sort((p, q) => Math.abs(q.y - q.x) - Math.abs(p.y - p.x) || p.id - q.id)
    .slice(0, HIGHLIGHT_ROWS)
    .map((r) => `${names.get(psa.has(r.id) ? a : b, r.id)}: ` + arrow(r.x ? fmtNum(r.x) : '-', r.y ? fmtNum(r.y) : '-', signed(r.y - r.x)))
  if (skillRows.length) out.push({ title: `초당 ${metric === 'hps' ? '치유' : '피해'} 차이가 큰 스킬`, items: skillRows })

  // 시전 빈도 차이가 큰 스킬 (분당)
  const [ca, cb] = [castTimes(a), castTimes(b)]
  const castRows = [...new Set([...ca.keys(), ...cb.keys()])]
    .map((id) => ({ id, x: (ca.get(id)?.length ?? 0) / minutes(a), y: (cb.get(id)?.length ?? 0) / minutes(b) }))
    .filter((r) => Math.abs(r.y - r.x) >= 0.3 && Math.abs(r.y - r.x) / Math.max(r.x, r.y) >= 0.15)
    .sort((p, q) => Math.abs(q.y - q.x) - Math.abs(p.y - p.x) || p.id - q.id)
    .slice(0, HIGHLIGHT_ROWS)
    .map((r) => `${names.get(ca.has(r.id) ? a : b, r.id)}: ` + arrow(r.x ? r.x.toFixed(2) : '-', r.y ? r.y.toFixed(2) : '-', signed(r.y - r.x, 2)) + ' 회/분')
  if (castRows.length) out.push({ title: '시전 빈도 차이가 큰 스킬', items: castRows })

  // 가동률 차이가 큰 내 버프
  const own = (x: Json) => new Map<number, number>(x.buffs.filter((f: Json) => f.origin === 'self').map((f: Json) => [f.id, uptime(x, f) * 100]))
  const [ua, ub] = [own(a), own(b)]
  const buffRows = [...new Set([...ua.keys(), ...ub.keys()])]
    .map((id) => ({ id, x: ua.get(id) ?? 0, y: ub.get(id) ?? 0 }))
    .filter((r) => Math.abs(r.y - r.x) >= 10)
    .sort((p, q) => Math.abs(q.y - q.x) - Math.abs(p.y - p.x) || p.id - q.id)
    .slice(0, HIGHLIGHT_ROWS)
    .map((r) => `${names.get(ua.has(r.id) ? a : b, r.id)}: ` + arrow(ua.has(r.id) ? fmtPct(r.x) : '없음', ub.has(r.id) ? fmtPct(r.y) : '없음', signed(r.y - r.x, 1, '%p')))
  if (buffRows.length) out.push({ title: '가동률 차이가 큰 내 버프', items: buffRows })

  // 가동률 차이가 큰 약화 효과 (버프와 같은 기준)
  if (sections.includes('debuffs') && a.debuffs && b.debuffs) {
    const pair = [logs[0], logs[logs.length - 1]]
    const debuffItems = debuffRowsOf(pair)
      .map((r) => ({ r, x: (r.uptime[0] ?? 0) * 100, y: (r.uptime[1] ?? 0) * 100 }))
      .filter((d) => Math.abs(d.y - d.x) >= 10)
      .sort((p, q) => Math.abs(q.y - q.x) - Math.abs(p.y - p.x) || p.r.id - q.r.id)
      .slice(0, HIGHLIGHT_ROWS)
      .map(({ r, x, y }) => {
        const n = debuffNames(pair, r, names)
        const text = (u: number | null, v: number) => (u == null ? '없음' : fmtPct(v))
        return `${n.aura} (${n.target}): ` + arrow(text(r.uptime[0], x), text(r.uptime[1], y), signed(y - x, 1, '%p'))
      })
    if (debuffItems.length) out.push({ title: '가동률 차이가 큰 약화 효과', items: debuffItems })
  }

  // 템렙이 다른 장비
  const ga = new Map<number, Json>((a.player.gear ?? []).map((g: Json) => [g.slot, g]))
  const gb = alignPairs(ga, new Map<number, Json>((b.player.gear ?? []).map((g: Json) => [g.slot, g])))
  const gearRows = [...ga.keys()]
    .filter((slot) => gb.has(slot) && ga.get(slot)!.itemLevel > 1 && gb.get(slot)!.itemLevel > 1)
    .map((slot) => ({ slot, x: ga.get(slot)!, y: gb.get(slot)! }))
    .filter((r) => Math.abs(r.y.itemLevel - r.x.itemLevel) >= 5)
    .sort((p, q) => Math.abs(q.y.itemLevel - q.x.itemLevel) - Math.abs(p.y.itemLevel - p.x.itemLevel) || p.slot - q.slot)
    .slice(0, HIGHLIGHT_ROWS)
    .map((r) => {
      const item = r.x.id === r.y.id ? names.item(r.x) : `${names.item(r.x)} / ${names.item(r.y)}`
      return `${SLOT[r.slot] ?? r.slot} ${item}: ` + arrow(String(r.x.itemLevel), String(r.y.itemLevel), signed(r.y.itemLevel - r.x.itemLevel))
    })
  if (gearRows.length) out.push({ title: '템렙 차이가 큰 장비', items: gearRows })
  return out
}

function highlightSection(logs: ExportLog[], metric: string, secs: string[]): string {
  const hs = highlights(logs, metric, secs)
  if (!hs.length) return ''
  const roles = logs.map((l) => l.role)
  const out = [
    `\n## 한눈에 보는 차이\n`,
    `아래 표들에서 차이가 큰 항목만 숫자로 뽑았습니다 (${roles[0]} → ${roles[roles.length - 1]}, 괄호는 차이). 원인 판단은 하지 않았습니다.`,
  ]
  for (const h of hs) out.push(`\n**${h.title}**\n\n` + h.items.map((i) => `- ${i}`).join('\n'))
  return out.join('\n')
}

/** 같은 반지·장신구가 다른 칸에 있으면 기준(A)과 같은 칸으로 옮겨 나란히 놓는다. */
export function alignPairs(base: Map<number, Json>, other: Map<number, Json>): Map<number, Json> {
  const out = new Map(other)
  for (const [x, y] of PAIRED_SLOTS) {
    const bx = base.get(x)?.id
    const by = base.get(y)?.id
    const ox = other.get(x)?.id
    const oy = other.get(y)?.id
    const crossed = (ox && ox === by) || (oy && oy === bx)
    const straight = (ox && ox === bx) || (oy && oy === by)
    if (crossed && !straight) {
      out.delete(x)
      out.delete(y)
      const ox2 = other.get(x)
      const oy2 = other.get(y)
      if (oy2) out.set(x, oy2)
      if (ox2) out.set(y, ox2)
    }
  }
  return out
}

function cooldownTable(logs: ExportLog[], names: Names, secs: string[]): string {
  const roles = logs.map((l) => l.role)
  const bundles = logs.map((l) => l.bundle)
  const casts = bundles.map(castTimes)
  const all = [...new Set<number>(casts.flatMap((c) => [...c.keys()]))]
  const firstUse = (id: number) => Math.min(...casts.filter((c) => c.has(id)).map((c) => c.get(id)![0]))
  const ids = all
    .filter((id) => Math.max(...casts.map((c, k) => (c.get(id)?.length ?? 0) / minutes(bundles[k]))) <= COOLDOWN_MAX_PER_MIN)
    .sort((a, b) => firstUse(a) - firstUse(b) || a - b)
  const gap = (times: number[]) => (times.length < 2 ? '-' : fmtTime((times[times.length - 1] - times[0]) / (times.length - 1)))

  const out = [`\n### 쿨기 사용 시점 (분당 ${COOLDOWN_MAX_PER_MIN}회 이하로 쓴 스킬)\n`]
  const body = ids.map((id) => {
    const b0 = bundles[casts.findIndex((c) => c.has(id))]
    const times = casts.map((c) => c.get(id) ?? [])
    return [
      names.get(b0, id),
      id,
      ...times.map((t) => t.length || '-'),
      ...times.map(gap),
      ...times.map((t, k) => timesByPhase(t, phasesOf(bundles[k], secs)) || '-'),
    ]
  })
  const headers = [
    '스킬',
    'ID',
    ...roles.map((r) => `횟수 ${r}`),
    ...roles.map((r) => `평균 간격 ${r}`),
    ...roles.map((r) => `사용 시각 ${r}`),
  ]
  out.push(body.length ? table(headers, body) : '해당하는 스킬이 없습니다.')
  return out.join('\n')
}

function playerSection(log: ExportLog, names: Names, metric: string, secs: string[], compare: boolean): string {
  const b = log.bundle
  const p = b.player
  const mins = minutes(b)
  const out = [`\n## ${log.role} · ${p.name}-${p.server || '?'} (${p.spec || '-'})`]

  if (secs.includes('skills') && !compare) {
    out.push('\n### 스킬별 요약\n')
    const casts = new Map<number, number>()
    for (const c of b.casts) casts.set(c.id, (casts.get(c.id) ?? 0) + 1)
    const dmg = new Map<number, Json>(b.damage.map((r: Json) => [r.id, r]))
    const heal = new Map<number, Json>(b.healing.map((r: Json) => [r.id, r]))
    const dmgTotal = sum(b.damage.map((r: Json) => r.total))
    const healTotal = sum(b.healing.map((r: Json) => r.total))
    const ids = new Set<number>([...casts.keys(), ...dmg.keys(), ...heal.keys()])
    const rows: [number, number, number, number][] = []
    for (const i of ids) {
      const d = dmg.get(i)?.total ?? 0
      const h = heal.get(i)?.total ?? 0
      const n = casts.get(i) ?? 0
      if (d || h || n) rows.push([d, h, n, i])
    }
    rows.sort(
      metric === 'hps'
        ? (x, y) => y[1] - x[1] || y[0] - x[0] || y[2] - x[2] || x[3] - y[3]
        : (x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || x[3] - y[3],
    )
    out.push(
      table(
        ['스킬', 'ID', '시전', '분당', '피해', '피해 비중', '치유', '치유 비중'],
        rows.map(([d, h, n, i]) => [
          names.get(b, i),
          i,
          n || '-',
          n ? (n / mins).toFixed(2) : '-',
          d ? fmtNum(d) : '-',
          d && dmgTotal ? fmtPct((d / dmgTotal) * 100) : '-',
          h ? fmtNum(h) : '-',
          h && healTotal ? fmtPct((h / healTotal) * 100) : '-',
        ]),
      ),
    )
  }

  if (secs.includes('cooldowns') && !compare) out.push(cooldownTable([log], names, secs))
  if (secs.includes('activity') && !compare) out.push(activitySection([log], names, secs))
  if (secs.includes('debuffs') && !compare) out.push(debuffSection([log], names))
  if (secs.includes('windows') && !compare) out.push(windowSection([log], names))

  if (secs.includes('buffs')) {
    if (!compare) {
      const own = b.buffs.filter((a: Json) => a.origin === 'self')
      out.push(`\n### 내 버프 가동 (내가 건 버프, 가동률 상위 ${BUFF_ROWS}개)\n`)
      out.push(
        table(
          ['버프', 'ID', '가동률', '횟수'],
          own.slice(0, BUFF_ROWS).map((a: Json) => [names.get(b, a.id), a.id, fmtPct(uptime(b, a) * 100), a.uses]),
        ),
      )
      const always = alwaysOn(b, names)
      if (always.length) out.push('\n- 상시 버프: ' + always.join(', '))
    }
    const majors: Record<number, string> = { ...LUST_IDS, ...MAJOR_EXTERNAL_IDS }
    const cds = b.buffs.filter(
      (a: Json) =>
        isCooldownBuff(b, a) ||
        a.id in majors ||
        isPotion(a),
    )
    if (cds.length) {
      out.push(
        `\n### 쿨기형 버프 사용 구간 (내 버프 중 사용 ${COOLDOWN_MAX_USES}회 이하·가동률 ${Math.round(COOLDOWN_MAX_UPTIME * 100)}% 이하, ` +
          '주요 외부 버프, 물약)\n',
      )
      const startOf = (a: Json) => (a.bands.length ? a.bands[0][0] : 0)
      for (const a of [...cds].sort((x: Json, y: Json) => startOf(x) - startOf(y))) {
        const spans = a.bands.map(([s, e]: number[]) => `${fmtTime(s)}~${fmtTime(e)}`).join(', ')
        const tag = a.origin === 'external' ? ' [외부]' : ''
        out.push(`- ${names.get(b, a.id, majors[a.id])} (${a.id})${tag}: ${spans}`)
      }
    }
  }

  if (secs.includes('deaths')) {
    out.push('\n### 사망\n')
    if (b.deaths.length) {
      for (const d of b.deaths) {
        const cause =
          d.abilities.map((a: Json) => `${names.get(b, a.id, a.name)} ${fmtNum(a.total)}`).join(', ') || '원인 미상'
        out.push(`- ${fmtTime(d.t)}: ${cause}`)
      }
    } else {
      out.push('사망 없음')
    }
  }

  if (secs.includes('gear')) {
    out.push(compare ? '\n### 특성·공대 구성\n' : '\n### 특성·스탯·장비\n')
    if (p.talentImportCode) out.push(`- 특성 가져오기 코드: \`${p.talentImportCode}\``)
    if (!compare) {
      const stats = Object.entries<number>(p.stats ?? {}).filter(([, v]) => v)
      if (stats.length) out.push('- 스탯: ' + stats.map(([k, v]) => `${k} ${fmtNum(v)}`).join(', '))
    }
    const specs = Object.entries<number>(b.fight.raidSpecs ?? {})
    if (specs.length) {
      out.push('- 공대 특성 구성: ' + specs.sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', '))
    }
    if (p.gear?.length && !compare) {
      out.push('')
      out.push(
        table(
          ['부위', '아이템', '아이템 ID', '템렙', '마법부여', '보석'],
          p.gear.map((g: Json) => [SLOT[g.slot] ?? g.slot, names.item(g), g.id || '-', g.itemLevel, g.enchant || '-', g.gems || '-']),
        ),
      )
    }
  }

  if (secs.includes('casts')) {
    out.push(`\n### 전체 시전 순서 (${b.casts.length}회)\n`)
    out.push(csvBlock(['시간', '스킬', 'ID'], b.casts.map((c: Json) => [fmtTime(c.t), names.get(b, c.id), c.id])))
  }
  return out.join('\n')
}

/** 내려받을 파일 이름. 영문·숫자만 쓴다 (한글·한자 이름은 일부 브라우저가 'download' 로 바꿔 버린다). */
export function exportFilename(logs: ExportLog[]): string {
  const fight = logs[0].bundle.fight
  const parts = logs.map((l) => `${l.role}-${String(l.bundle.report.code).slice(0, 8)}-${l.bundle.fight.id}`)
  return `pullwise_boss${fight.encounterId}_${parts.join('_')}`.replace(/[\\/:*?"<>|\s]+/g, '_') + '.md'
}
