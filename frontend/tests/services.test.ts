import { describe, expect, it } from 'vitest'
import { Catalog, specSlug } from '../src/lib/services/catalog'
import { characterKills, searchCharacters } from '../src/lib/services/characters'
import { referenceCandidates, similarity } from '../src/lib/services/references'
import { fightMates } from '../src/lib/services/fightMates'
import { WclError } from '../src/lib/wcl/client'
import { FakeWcl, fx } from './fakeWcl'

describe('캐릭터 검색', () => {
  it('지역의 모든 서버에서 같은 이름을 찾는다', async () => {
    const fake = new FakeWcl()
    const wcl = fake.client()
    const results = await searchCharacters(wcl, new Catalog(wcl), 'KR', ' 민트포도팩 ')
    expect(results.map((r) => r.label)).toEqual(['민트포도팩-서버119', '민트포도팩-서버7', '민트포도팩-서버55'])
    expect(results[0].className).toBe('Demon Hunter')
    expect(results[0].region).toBe('KR')
    const searches = fake.requests.filter((r) => r.query.includes('CharacterSearch'))
    // 120개 서버를 50개씩 3번에 나눠 조회한다
    expect(searches).toHaveLength(3)
    expect(searches.every((r) => r.variables.region === 'kr')).toBe(true)
  })

  it('없는 이름은 빈 목록', async () => {
    const wcl = new FakeWcl().client()
    expect(await searchCharacters(wcl, new Catalog(wcl), 'kr', '없는캐릭')).toEqual([])
  })
})

describe('목록과 킬 기록', () => {
  it('확장팩을 고르지 않으면 최신 확장팩', async () => {
    const data = await new Catalog(new FakeWcl().client()).zones()
    expect(data.expansion.id).toBe(7)
    expect(data.zones.map((z: { bracketKind: string }) => z.bracketKind)).toEqual(['itemLevel', 'keystone'])
  })

  it('보스별 킬을 모아 최신순', async () => {
    const result = await characterKills(new FakeWcl().client(), 9007, fx.ZONES[0].encounters, 5, 'dps')
    expect(result.kills.map((k: { reportCode: string }) => k.reportCode)).toEqual(['CCC', 'AAA', 'BBB'])
    expect(result.kills[0]).toMatchObject({
      encounterName: 'Boss Two',
      url: 'https://www.warcraftlogs.com/reports/CCC#fight=9',
      bracket: 655,
    })
  })

  it('최근 N일만', async () => {
    const result = await characterKills(new FakeWcl().client(), 9007, fx.ZONES[0].encounters, 5, 'dps', null, 7, fx.NOW_MS)
    expect(result.kills.map((k: { reportCode: string }) => k.reportCode)).toEqual(['CCC', 'AAA'])
  })

  it('특성 이름을 API 인자로', () => {
    const hunter = fx.CLASSES[1]
    expect(specSlug(hunter, 'Beast Mastery')).toBe('BeastMastery')
    expect(specSlug(hunter, 'BeastMastery')).toBe('BeastMastery')
    expect(specSlug(null, 'Beast Mastery')).toBe('BeastMastery')
  })
})

describe('참고 후보', () => {
  it('유사도 가중치', () => {
    expect(similarity({ durationMs: 330_000, bracket: 13 }, 300_000, 12, 'keystone')).toEqual({
      score: 0.2,
      durationDiffPct: 10,
      bracketDiff: 1,
    })
    expect(similarity({ durationMs: 300_000, bracket: 655 }, 300_000, 650, 'itemLevel').score).toBe(0.1)
  })

  it('조건이 비슷한 순으로 정렬하고 마지막 페이지에서 멈춘다', async () => {
    const fake = new FakeWcl()
    const result = await referenceCandidates(fake.client(), {
      encounterId: 3001, difficulty: 5, metric: 'dps', classSlug: 'DemonHunter', specSlug: 'Havoc',
      serverRegion: null, partition: null, pages: 3, refDurationMs: 300_000, refBracket: 650, kind: 'itemLevel', sort: 'similar',
    })
    expect(result.candidates.map((c: { name: string }) => c.name)).toEqual(['Close', 'Top', 'Slow'])
    expect(result.candidates.map((c: { rank: number }) => c.rank)).toEqual([2, 1, 3])
    const calls = fake.requests.filter((r) => r.query.includes('EncounterCharacterRankings'))
    expect(calls.map((c) => c.variables.page)).toEqual([1, 2])
    expect(calls[0].variables.className).toBe('DemonHunter')
  })
})

describe('같은 전투 같은 특성', () => {
  it('직업과 특성이 같은 사람만', async () => {
    const r = await fightMates(new FakeWcl().client(), 'AbCdEf123456', 6, '민트포도팩', '아즈샤라')
    expect(r.me.spec).toBe('Havoc')
    // 사냥꾼(다른 직업), 탱커악사(다른 특성), 나 자신은 빠진다. 22번은 아이콘에서 특성을 읽는다
    expect(r.mates.map((m: { name: string }) => m.name)).toEqual(['같은특성', '명단에만'])
    expect(r.mates[0]).toMatchObject({ amount: 20_000, itemLevel: 330 })
    expect(r.mates[0].url).toMatch(/#fight=6&source=20$/)
    expect(r.mates[1].itemLevel).toBe(322) // friendlyItemLevels 가 0이면 표의 템렙
  })

  it('HPS 는 치유 표', async () => {
    const r = await fightMates(new FakeWcl().client(), 'AbCdEf123456', 6, '민트포도팩', '아즈샤라', null, 'hps')
    expect(r.mates[0].amount).toBe(100) // 12,000 / 120초
  })

  it('이름을 바꾼 나도 GUID 로 찾는다', async () => {
    const r = await fightMates(new FakeWcl().client(), 'AbCdEf123456', 6, '새이름', '아즈샤라', 9007)
    expect(r.me.actorId).toBe(15)
    expect(r.mates).toHaveLength(2)
  })

  it('없는 캐릭터', async () => {
    await expect(fightMates(new FakeWcl().client(), 'AbCdEf123456', 6, '없는사람', '아즈샤라')).rejects.toBeInstanceOf(WclError)
  })
})
