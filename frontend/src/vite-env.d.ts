/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Warcraft Logs 에서 'Public Client' 로 만든 클라이언트 ID (비밀값이 아니다) */
  readonly VITE_WCL_CLIENT_ID?: string
  /** 개발·점검용: 로그인 없이 쓸 토큰과 GraphQL 주소 */
  readonly VITE_WCL_TEST_TOKEN?: string
  readonly VITE_WCL_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
