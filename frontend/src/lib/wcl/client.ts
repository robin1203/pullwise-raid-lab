/**
 * Warcraft Logs API v2 GraphQL 클라이언트 (브라우저에서 직접 호출).
 *
 * 로그인한 사용자의 접근 토큰을 Authorization: Bearer 헤더에 넣어 GraphQL 엔드포인트로 POST 한다.
 */
import type { Cache } from './cache'

export class WclError extends Error {}
/** 로그인이 필요하거나 만료됨 */
export class WclAuthError extends WclError {}
export class WclRateLimited extends WclError {}

export interface QueryOptions {
  cacheTtl?: number
  /** 일부 필드에 오류가 있어도 data 가 있으면 그대로 쓴다 (없는 서버가 섞이는 캐릭터 검색 등) */
  allowPartial?: boolean
}

export type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export interface WclClientOptions {
  apiUrl: string
  getToken: () => string | null
  onUnauthorized?: () => void
  cache?: Cache
  fetch?: typeof fetch
}

function cacheKey(query: string, variables: Json): string {
  const sorted = Object.keys(variables)
    .sort()
    .map((k) => [k, variables[k]])
  return JSON.stringify({ q: query.split(/\s+/).filter(Boolean).join(' '), v: sorted })
}

export class WclClient {
  private opts: WclClientOptions

  constructor(opts: WclClientOptions) {
    this.opts = opts
  }

  async query(query: string, variables: Json = {}, options: QueryOptions = {}): Promise<Json> {
    const { cacheTtl, allowPartial } = options
    const key = this.opts.cache && cacheTtl ? cacheKey(query, variables) : null
    if (key) {
      const cached = await this.opts.cache!.get(key, cacheTtl!).catch(() => undefined)
      if (cached !== undefined) return cached as Json
    }
    const data = await this.post(query, variables, allowPartial ?? false)
    if (key) await this.opts.cache!.set(key, data).catch(() => undefined)
    return data
  }

  private async post(query: string, variables: Json, allowPartial: boolean): Promise<Json> {
    const token = this.opts.getToken()
    if (!token) throw new WclAuthError('Warcraft Logs 로그인이 필요합니다.')
    const doFetch = this.opts.fetch ?? fetch.bind(globalThis)
    let resp: Response
    try {
      resp = await doFetch(this.opts.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query, variables }),
      })
    } catch {
      throw new WclError('Warcraft Logs 에 연결할 수 없습니다. 인터넷 연결을 확인하세요.')
    }
    if (resp.status === 401) {
      this.opts.onUnauthorized?.()
      throw new WclAuthError('Warcraft Logs 로그인이 만료되었습니다. 다시 로그인하세요.')
    }
    if (resp.status === 429) {
      throw new WclRateLimited('Warcraft Logs API 사용량 한도를 넘었습니다. 잠시 후 다시 시도하세요.')
    }
    if (!resp.ok) throw new WclError(`Warcraft Logs API 오류 (HTTP ${resp.status})`)
    const body = (await resp.json()) as { data?: Json; errors?: { message?: string }[] }
    if (body.errors?.length && !(allowPartial && body.data)) {
      throw new WclError(`Warcraft Logs API 오류: ${body.errors.map((e) => e.message ?? '?').join('; ')}`)
    }
    return body.data ?? {}
  }
}
