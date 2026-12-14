import { describe, expect, it } from 'vitest'
import { Catalog } from '../src/lib/services/catalog'
import { fightRoster, myCharacters } from '../src/lib/services/me'
import { referenceCandidatesByRegion, type ReferenceQuery } from '../src/lib/services/references'
import { FakeWcl } from './fakeWcl'

const userChars = (characters: unknown) => ({ userData: { currentUser: { id: 1, name: 'me', characters } } })

describe('내 캐릭터', () => {
  it('등록한 캐릭터를 레벨 높은 순으로', async () => {
    const fake = new FakeWcl()
    fake.overrides.CurrentUserCharacters = userChars([
      { id: 2, name: '부캐', level: 70, classID: 3, hidden: false, server: { name: '하이잘', slug: 'hyjal', region: { slug: 'kr', compactName: 'KR' } } },
      { id: 1, name: '민트포도팩', level: 80, classID: 12, hidden: false, server: { name: '아즈샤라', slug: 'azshara', region: { slug: 'kr', compactName: 'KR' } } },
    ])
    const wcl = fake.client()
    const r = await myCharacters(wcl, new Catalog(wcl))
    expect(r.needsRelogin).toBe(false)
    expect(r.characters.map((c) => c.label)).toEqual(['민트포도팩-아즈샤라', '부캐-하이잘'])
    expect(r.characters[0]).toMatchObject({ id: 1, region: 'KR', className: 'Demon Hunter', classSlug: 'DemonHunter' })
  })

  it('권한 없이 로그인한 토큰이면 다시 로그인하라고 알린다', async () => {
    const fake = new FakeWcl()
    fake.errors = [{ message: 'You do not have permission to view this.' }]
    fake.overrides.CurrentUserCharacters = userChars(null)
    const wcl = fake.client()
    expect(await myCharacters(wcl, new Catalog(wcl))).toEqual({ characters: [], needsRelogin: true })
  })
})

describe('같은 전투 명단', () => {
  it('전투에 있던 플레이어 전원', async () => {
    const roster = await fightRoster(new FakeWcl().client(), 'AbCdEf123456', 6)
    expect(roster.map((p) => p.name)).toEqual(['같은특성', '명단에만', '민트포도팩', '사냥꾼', '탱커악사'])
    expect(roster.find((p) => p.name === '사냥꾼')).toEqual({ name: '사냥꾼', server: '하이잘', className: 'Hunter' })
  })
})

describe('여러 지역 랭킹', () => {
  const q: ReferenceQuery = {
    encounterId: 3001, difficulty: 5, metric: 'dps', classSlug: 'DemonHunter', specSlug: 'Havoc',
    serverRegion: null, partition: null, pages: 1, refDurationMs: 300_000, refBracket: 650, kind: 'itemLevel', sort: 'rank',
  }

  it('지역 하나면 그 지역만, 없으면 전체 랭킹 하나', async () => {
    const fake = new FakeWcl()
    await referenceCandidatesByRegion(fake.client(), q, ['kr'])
    await referenceCandidatesByRegion(fake.client(), q, [])
    expect(fake.requests.map((r) => r.variables.serverRegion)).toEqual(['kr', null])
  })

  it('여러 지역은 지역마다 받아 합친다', async () => {
    const fake = new FakeWcl()
    const r = await referenceCandidatesByRegion(fake.client(), q, ['kr', 'cn'])
    expect(fake.requests.map((x) => x.variables.serverRegion)).toEqual(['kr', 'cn'])
    // 같은 응답을 두 번 받았으므로 후보가 두 배, 점수 순
    const amounts = r.candidates.map((c: { amount: number }) => c.amount)
    expect(amounts.length).toBe(4)
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a))
  })
})
