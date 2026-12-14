import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTHORIZE_URL, codeChallenge, finishLogin, getToken, logout, startLogin, TOKEN_URL } from '../src/lib/wcl/auth'

class MemoryStorage {
  items = new Map<string, string>()
  getItem(k: string) {
    return this.items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.items.set(k, v)
  }
  removeItem(k: string) {
    this.items.delete(k)
  }
}

function fakeWindow(href: string) {
  const win = {
    location: { href, origin: new URL(href).origin, assign: vi.fn() },
    history: { replaceState: vi.fn() },
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('localStorage', new MemoryStorage())
  vi.stubGlobal('sessionStorage', new MemoryStorage())
  return win
}

describe('PKCE', () => {
  it('code_challenge 는 RFC 7636 부록 B 예시와 같다', async () => {
    expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})

describe('startLogin', () => {
  beforeEach(() => vi.stubEnv('BASE_URL', '/pullwise-raid-lab/'))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('PKCE 값과 캐릭터 목록 권한을 붙여 로그인 화면으로 보낸다', async () => {
    const win = fakeWindow('https://me.github.io/pullwise-raid-lab/')
    await startLogin('CID')
    const url = new URL(win.location.assign.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe(AUTHORIZE_URL)
    const pending = JSON.parse(sessionStorage.getItem('pullwise.pkce')!)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'CID',
      code_challenge: await codeChallenge(pending.verifier),
      code_challenge_method: 'S256',
      state: pending.state,
      redirect_uri: 'https://me.github.io/pullwise-raid-lab/',
      response_type: 'code',
      scope: 'view-user-profile',
    })
  })
})

describe('finishLogin', () => {
  beforeEach(() => vi.stubEnv('BASE_URL', '/pullwise-raid-lab/'))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('돌아온 code 를 토큰으로 바꾸고 주소에서 지운다', async () => {
    const win = fakeWindow('https://me.github.io/pullwise-raid-lab/?code=CODE1&state=ST')
    sessionStorage.setItem('pullwise.pkce', JSON.stringify({ verifier: 'VER', state: 'ST' }))
    const fetchImpl = vi.fn(async () => Response.json({ access_token: 'AT', expires_in: 3600 }))
    expect(await finishLogin('CID', fetchImpl as unknown as typeof fetch)).toBe(true)

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(TOKEN_URL)
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      grant_type: 'authorization_code',
      client_id: 'CID',
      code_verifier: 'VER',
      code: 'CODE1',
      redirect_uri: 'https://me.github.io/pullwise-raid-lab/',
    })
    expect(win.history.replaceState).toHaveBeenCalledWith(null, '', 'https://me.github.io/pullwise-raid-lab/')
    expect(getToken()).toBe('AT')
    logout()
    expect(getToken()).toBeNull()
  })

  it('state 가 다르면 거부한다', async () => {
    fakeWindow('https://me.github.io/pullwise-raid-lab/?code=CODE1&state=OTHER')
    sessionStorage.setItem('pullwise.pkce', JSON.stringify({ verifier: 'VER', state: 'ST' }))
    const fetchImpl = vi.fn()
    await expect(finishLogin('CID', fetchImpl as unknown as typeof fetch)).rejects.toThrow('state')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('로그인에서 돌아온 주소가 아니면 아무것도 하지 않는다', async () => {
    fakeWindow('https://me.github.io/pullwise-raid-lab/')
    expect(await finishLogin('CID', vi.fn() as unknown as typeof fetch)).toBe(false)
  })

  it('만료된 토큰은 쓰지 않는다', () => {
    fakeWindow('https://me.github.io/pullwise-raid-lab/')
    localStorage.setItem('pullwise.token', JSON.stringify({ accessToken: 'OLD', expiresAt: Date.now() - 1 }))
    expect(getToken()).toBeNull()
  })
})
