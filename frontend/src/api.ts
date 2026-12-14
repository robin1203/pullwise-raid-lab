import type {
  Character,
  ExportResponse,
  FightMatesResponse,
  SelectedLog,
  KillQuery,
  KillsResponse,
  ReferencesResponse,
  Region,
  StatusResponse,
  ZonesResponse,
} from './types'

export class ApiError extends Error {}

async function readError(resp: Response): Promise<string> {
  try {
    const body = await resp.json()
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail)) return body.detail.map((d: { msg?: string }) => d.msg).join(', ')
  } catch {
    /* 본문이 JSON 이 아니면 상태 코드만 보여 준다 */
  }
  return `HTTP ${resp.status}`
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let resp: Response
  try {
    resp = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new ApiError('백엔드 서버에 연결할 수 없습니다. backend 서버가 켜져 있는지 확인하세요.')
  }
  if (!resp.ok) throw new ApiError(await readError(resp))
  return resp.json() as Promise<T>
}

async function get<T>(path: string, params: Record<string, string | number | null | undefined> = {}): Promise<T> {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') query.set(key, String(value))
  }
  const url = query.size ? `${path}?${query}` : path
  let resp: Response
  try {
    resp = await fetch(url)
  } catch {
    throw new ApiError('백엔드 서버에 연결할 수 없습니다. backend 서버가 켜져 있는지 확인하세요.')
  }
  if (!resp.ok) throw new ApiError(await readError(resp))
  return resp.json() as Promise<T>
}

export const api = {
  exportLogs: (logs: { role: 'A' | 'B'; log: SelectedLog }[], metric: string, sections: string[]) =>
    post<ExportResponse>('/api/export', {
      metric,
      sections,
      logs: logs.map(({ role, log }) => ({
        role,
        reportCode: log.reportCode,
        fightId: log.fightId,
        name: log.name,
        server: log.server,
        characterId: log.characterId,
        amount: log.amount,
        rankPercent: log.rankPercent,
      })),
    }),
  status: () => get<StatusResponse>('/api/status'),
  regions: () => get<Region[]>('/api/regions'),
  zones: (expansionId?: number) => get<ZonesResponse>('/api/zones', { expansion_id: expansionId }),
  searchCharacters: (region: string, name: string) =>
    get<Character[]>('/api/characters/search', { region, name }),
  kills: (characterId: number, p: KillQuery) =>
    get<KillsResponse>(`/api/characters/${characterId}/kills`, {
      zone_id: p.zoneId,
      difficulty: p.difficulty,
      encounter_id: p.encounterId,
      metric: p.metric,
      days: p.days,
      expansion_id: p.expansionId,
    }),
  fightMates: (p: {
    reportCode: string
    fightId: number
    name: string
    server: string | null
    characterId: number | null
    metric: string
  }) =>
    get<FightMatesResponse>('/api/fight-mates', {
      report_code: p.reportCode,
      fight_id: p.fightId,
      name: p.name,
      server: p.server,
      character_id: p.characterId,
      metric: p.metric,
    }),
  references: (p: {
    encounterId: number
    classId: number
    spec: string
    difficulty: number | null
    metric: string
    region: string | null
    pages: number
    refDurationMs: number | null
    refBracket: number | null
    kind: string
    sort: string
  }) =>
    get<ReferencesResponse>('/api/references', {
      encounter_id: p.encounterId,
      class_id: p.classId,
      spec: p.spec,
      difficulty: p.difficulty,
      metric: p.metric,
      region: p.region,
      pages: p.pages,
      ref_duration_ms: p.refDurationMs,
      ref_bracket: p.refBracket,
      kind: p.kind,
      sort: p.sort,
    }),
}
