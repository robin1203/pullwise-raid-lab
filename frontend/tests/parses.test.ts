import { describe, expect, it } from 'vitest'
import { fightParse } from '../src/lib/services/parses'
import { FakeWcl } from './fakeWcl'

const rankings = {
  reportData: {
    report: {
      rankings: {
        data: [
          {
            fightID: 13,
            roles: {
              tanks: { characters: [{ name: '탱커', server: { name: '아즈샤라' }, rankPercent: 50 }] },
              dps: {
                characters: [
                  { name: '탈퇘', server: { name: '하이잘' }, rankPercent: 12 },
                  { name: '탈퇘', server: { name: '아즈샤라' }, rankPercent: 99 },
                ],
              },
            },
          },
        ],
      },
    },
  },
}

describe('로그 점수', () => {
  it('이름과 서버가 맞는 플레이어의 rankPercent', async () => {
    const fake = new FakeWcl()
    fake.overrides.ReportFightRankings = rankings
    const wcl = fake.client()
    expect(await fightParse(wcl, 'QBb2', 13, 'dps', '탈퇘', '아즈 샤라')).toBe(99)
    expect(await fightParse(wcl, 'QBb2', 13, 'dps', '탱커', '아즈샤라')).toBe(50)
    expect(await fightParse(wcl, 'QBb2', 13, 'dps', '없음', '아즈샤라')).toBeNull()
    expect(await fightParse(wcl, 'QBb2', 14, 'dps', '탈퇘', '아즈샤라')).toBeNull()
    // 같은 전투는 캐시에서
    expect(fake.requests.filter((r) => r.variables.fightId === 13)).toHaveLength(1)
    expect(fake.requests[0].variables).toEqual({ code: 'QBb2', fightId: 13, metric: 'dps' })
  })
})
