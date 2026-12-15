export type Metric = 'dps' | 'hps'
export type BracketKind = 'keystone' | 'itemLevel'

export interface Region {
  id: number
  slug: string
  compactName: string
  name: string
}

export interface Encounter {
  id: number
  name: string
}

export interface Difficulty {
  id: number
  name: string
  sizes: number[]
}

export interface Zone {
  id: number
  name: string
  frozen: boolean
  bracketKind: BracketKind
  difficulties: Difficulty[] | null
  encounters: Encounter[] | null
}

export interface ZonesResponse {
  expansion: { id: number; name: string }
  expansions: { id: number; name: string }[]
  zones: Zone[]
}

export interface Character {
  id: number
  name: string
  level: number | null
  hidden: boolean
  server: { name: string; slug: string }
  region: string
  classId: number | null
  className: string | null
  classSlug: string | null
  label: string
}

export interface Kill {
  encounterId: number
  encounterName: string | null
  reportCode: string
  fightId: number
  url: string
  startTime: number | null
  durationMs: number | null
  amount: number | null
  rankPercent: number | null
  spec: string | null
  bracket: number | null
}

export interface KillsResponse {
  character: { id: number; name: string; classID: number } | null
  kills: Kill[]
  bracketKind: BracketKind
}

export interface ReferenceCandidate {
  rank: number
  name: string
  server: string
  region: string
  label: string
  spec: string | null
  amount: number | null
  durationMs: number | null
  bracket: number | null
  startTime: number | null
  reportCode: string
  fightId: number
  url: string
  guild: string | null
  similarity: { score: number; durationDiffPct: number | null; bracketDiff: number | null }
}

export interface ReferencesResponse {
  encounterId: number
  encounterName: string | null
  hasMorePages: boolean
  candidates: ReferenceCandidate[]
}

export interface StatusResponse {
  configured: boolean
  rateLimit: { limitPerHour: number; pointsSpentThisHour: number; pointsResetIn: number } | null
}

/** A·B 패널에서 최종 선택한 로그 한 건 */
export interface SelectedLog {
  characterLabel: string
  name: string
  server: string | null
  characterId: number | null
  rankPercent: number | null
  encounterId: number
  encounterName: string | null
  reportCode: string
  fightId: number
  url: string
  startTime: number | null
  durationMs: number | null
  amount: number | null
  bracket: number | null
  spec: string | null
}

export interface KillQuery {
  zoneId: number
  difficulty: number | null
  encounterId: number | null
  metric: Metric
  days: number | null
  expansionId: number | null
}

export interface ExportResponse {
  filename: string
  markdown: string
  chars: number
  /** 한눈에 보는 차이 (B 가 있을 때만) */
  highlights: { title: string; items: string[] }[]
}

/** 같은 전투(풀)에 있던 플레이어 */
export interface FightMate {
  actorId: number
  name: string
  server: string | null
  class: string | null
  spec: string | null
  itemLevel: number | null
  amount: number | null
  url: string
}

export interface FightMatesResponse {
  reportCode: string
  fightId: number
  encounterId: number | null
  durationMs: number
  me: FightMate
  mates: FightMate[]
}
