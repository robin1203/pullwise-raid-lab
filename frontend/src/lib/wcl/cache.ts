/**
 * API 응답 캐시. Warcraft Logs API 는 시간당 포인트 제한이 있으므로, 잘 바뀌지 않는 데이터
 * (지역·서버·직업·던전 목록, 지난 로그)는 브라우저(IndexedDB)에 보관해 다시 받지 않는다.
 */

export interface Cache {
  get(key: string, ttlSeconds: number): Promise<unknown | undefined>
  set(key: string, value: unknown): Promise<void>
}

interface Stored {
  savedAt: number
  value: unknown
}

/** 테스트와 IndexedDB 를 못 쓰는 환경(사생활 보호 모드 등)용 */
export class MemoryCache implements Cache {
  private items = new Map<string, Stored>()

  async get(key: string, ttlSeconds: number) {
    const item = this.items.get(key)
    if (!item || Date.now() - item.savedAt > ttlSeconds * 1000) return undefined
    return item.value
  }

  async set(key: string, value: unknown) {
    this.items.set(key, { savedAt: Date.now(), value })
  }
}

const DB_NAME = 'pullwise-cache'
const STORE = 'responses'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export class IndexedDbCache implements Cache {
  private db: Promise<IDBDatabase>

  constructor() {
    const open = indexedDB.open(DB_NAME, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    this.db = request(open)
  }

  async get(key: string, ttlSeconds: number) {
    const db = await this.db
    const item = (await request(db.transaction(STORE).objectStore(STORE).get(key))) as Stored | undefined
    if (!item || Date.now() - item.savedAt > ttlSeconds * 1000) return undefined
    return item.value
  }

  async set(key: string, value: unknown) {
    const db = await this.db
    await request(db.transaction(STORE, 'readwrite').objectStore(STORE).put({ savedAt: Date.now(), value }, key))
  }
}

/** IndexedDB 를 쓸 수 있으면 쓰고, 안 되면 메모리 캐시 */
export function browserCache(): Cache {
  try {
    if (typeof indexedDB !== 'undefined') return new IndexedDbCache()
  } catch {
    /* 아래로 */
  }
  return new MemoryCache()
}
