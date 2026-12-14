/**
 * Warcraft Logs 로그인: OAuth 2.0 Authorization Code + PKCE (RFC 7636).
 *
 * 브라우저에는 비밀값(Client Secret)을 둘 수 없으므로, Warcraft Logs 에 'Public Client' 로 만든
 * 클라이언트 ID 와 PKCE 로 사용자의 접근 토큰을 받는다. 토큰은 이 브라우저의 localStorage 에만 둔다.
 */

export const AUTHORIZE_URL = 'https://www.warcraftlogs.com/oauth/authorize'
export const TOKEN_URL = 'https://www.warcraftlogs.com/oauth/token'
/** 사용자 토큰으로 부르는 GraphQL 엔드포인트 */
export const USER_API_URL = 'https://www.warcraftlogs.com/api/v2/user'

const TOKEN_KEY = 'pullwise.token'
const PENDING_KEY = 'pullwise.pkce'

interface StoredToken {
  accessToken: string
  expiresAt: number | null
}

export function redirectUri(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}

function base64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomString(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return base64url(bytes)
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64url(new Uint8Array(digest))
}

export function getToken(): string | null {
  try {
    const stored = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as StoredToken | null
    if (!stored?.accessToken) return null
    if (stored.expiresAt && Date.now() > stored.expiresAt) {
      localStorage.removeItem(TOKEN_KEY)
      return null
    }
    return stored.accessToken
  } catch {
    return null
  }
}

export function logout(): void {
  localStorage.removeItem(TOKEN_KEY)
}

export const SCOPES = 'view-user-profile'

/** Warcraft Logs 로그인 화면으로 보낸다 */
export async function startLogin(clientId: string): Promise<void> {
  const verifier = randomString(48)
  const state = randomString(16)
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }))
  const params = new URLSearchParams({
    client_id: clientId,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
    redirect_uri: redirectUri(),
    response_type: 'code',
    // 로그인한 사람의 '내 캐릭터' 목록(userData.currentUser.characters)을 읽는 권한
    scope: SCOPES,
  })
  window.location.assign(`${AUTHORIZE_URL}?${params}`)
}

/**
 * 로그인하고 돌아온 주소(?code=...&state=...)이면 토큰으로 바꾼다.
 * 처리했으면 true. 주소창의 code 는 지운다.
 */
export async function finishLogin(clientId: string, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<boolean> {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const error = url.searchParams.get('error')
  if (!code && !error) return false
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as { verifier: string; state: string } | null
  sessionStorage.removeItem(PENDING_KEY)
  window.history.replaceState(null, '', redirectUri())
  if (error) throw new Error(`Warcraft Logs 로그인을 취소했거나 실패했습니다 (${error}).`)
  if (!pending || pending.state !== state) throw new Error('로그인 확인값(state)이 맞지 않습니다. 다시 로그인하세요.')

  const resp = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      code_verifier: pending.verifier,
      code: code!,
      redirect_uri: redirectUri(),
    }),
  })
  if (!resp.ok) {
    let detail = ''
    try {
      const body = await resp.json()
      detail = [body.error, body.error_description ?? body.message].filter(Boolean).join(': ')
    } catch {
      /* 본문 없음 */
    }
    throw new Error(`Warcraft Logs 토큰 발급 실패 (HTTP ${resp.status}${detail ? `, ${detail}` : ''}).`)
  }
  const body = (await resp.json()) as { access_token?: string; expires_in?: number }
  if (!body.access_token) throw new Error('토큰 응답에 access_token 이 없습니다.')
  const stored: StoredToken = {
    accessToken: body.access_token,
    // 만료 1분 전부터는 다시 로그인하게 한다
    expiresAt: body.expires_in ? Date.now() + (body.expires_in - 60) * 1000 : null,
  }
  localStorage.setItem(TOKEN_KEY, JSON.stringify(stored))
  return true
}
