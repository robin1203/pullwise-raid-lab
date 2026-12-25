import { readFileSync } from 'node:fs'
import { buildClientSchema, parse, validate } from 'graphql'
import { describe, expect, it } from 'vitest'
import * as queries from '../src/lib/wcl/queries'

// RPGLogs 공식 SDK(@rpglogs/api-sdk 2.0.1, MIT)의 Warcraft Logs API v2 스키마
const raw = JSON.parse(readFileSync(new URL('./wcl_schema/schema.json', import.meta.url), 'utf8'))
const schema = buildClientSchema(raw.data ?? raw)

const all: Record<string, string> = {
  ...Object.fromEntries(Object.entries(queries).filter(([, v]) => typeof v === 'string') as [string, string][]),
  'characterSearch(3)': queries.characterSearch(3),
  'reportDebuffs(3)': queries.reportDebuffs(3),
  'characterEncounterRankings(4)': queries.characterEncounterRankings(4),
}

describe('모든 쿼리가 공식 스키마에 맞는다', () => {
  it.each(Object.entries(all))('%s', (_, query) => {
    expect(validate(schema, parse(query)).map((e) => e.message)).toEqual([])
  })
  it('쿼리를 빠짐없이 검사한다', () => {
    expect(Object.keys(all).length).toBe(19)
  })
})
