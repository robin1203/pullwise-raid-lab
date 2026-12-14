import { describe, expect, it, vi } from 'vitest'
import { WclAuthError, WclError, WclRateLimited } from '../src/lib/wcl/client'
import * as queries from '../src/lib/wcl/queries'
import { FakeWcl } from './fakeWcl'

describe('WclClient', () => {
  it('Bearer 토큰을 붙여 GraphQL 을 보낸다', async () => {
    const fake = new FakeWcl()
    const spy = vi.spyOn(fake, 'fetch')
    const data = await fake.client().query(queries.RATE_LIMIT)
    expect(data.rateLimitData.limitPerHour).toBe(3600)
    const init = spy.mock.calls[0][1]!
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })

  it('로그인하지 않았으면 요청하지 않고 로그인 오류', async () => {
    const fake = new FakeWcl()
    await expect(fake.client({ token: null }).query(queries.RATE_LIMIT)).rejects.toBeInstanceOf(WclAuthError)
    expect(fake.requests).toHaveLength(0)
  })

  it('401 이면 토큰을 버리고 로그인 오류', async () => {
    const fake = new FakeWcl()
    fake.status = 401
    const onUnauthorized = vi.fn()
    await expect(fake.client({ onUnauthorized }).query(queries.RATE_LIMIT)).rejects.toBeInstanceOf(WclAuthError)
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('429 는 사용량 초과', async () => {
    const fake = new FakeWcl()
    fake.status = 429
    await expect(fake.client().query(queries.RATE_LIMIT)).rejects.toBeInstanceOf(WclRateLimited)
  })

  it('GraphQL 오류는 메시지를 담아 실패', async () => {
    const fake = new FakeWcl()
    fake.errors = [{ message: 'bad field' }]
    await expect(fake.client().query(queries.RATE_LIMIT)).rejects.toThrow(new WclError('Warcraft Logs API 오류: bad field'))
  })

  it('캐시가 있으면 같은 요청을 다시 보내지 않는다', async () => {
    const fake = new FakeWcl()
    const wcl = fake.client()
    await wcl.query(queries.REGIONS, {}, { cacheTtl: 60 })
    await wcl.query(queries.REGIONS, {}, { cacheTtl: 60 })
    expect(fake.requests).toHaveLength(1)
  })
})
