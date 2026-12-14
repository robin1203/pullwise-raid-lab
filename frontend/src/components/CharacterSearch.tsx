import { useEffect, useMemo, useRef, useState } from 'react'
import { api, clientId } from '../api'
import { startLogin } from '../lib/wcl/auth'
import { addRecent, favorites as loadFavorites, recent as loadRecent, toggleFavorite } from '../prefs'
import type { Character } from '../types'

/** 이름만 아는 플레이어 (전투 명단). 고르면 모든 서버 검색으로 캐릭터를 찾는다 */
export interface NamedPlayer {
  name: string
  server: string | null
  className: string | null
}

interface Props {
  region: string
  selected: Character | null
  onSelect: (c: Character | null) => void
  placeholder?: string
  /** 입력칸 후보에 더할 플레이어 묶음 (예: 내 킬과 같은 전투에 있던 공대원) */
  extra?: { title: string; players: NamedPlayer[] }
  /** 후보에서 뺄 캐릭터 (B 를 고를 때 A 캐릭터) */
  exclude?: Character | null
}

type Option =
  | { kind: 'character'; key: string; group: string; character: Character }
  | { kind: 'player'; key: string; group: string; player: NamedPlayer }

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s'-]/g, '').toLowerCase()
const SEARCH_DELAY = 600

/**
 * 캐릭터 입력칸.
 * 입력할 때마다 즐겨찾기·내 캐릭터·최근 고른 캐릭터(와 extra)에서 이름 일부가 맞는 후보를 바로 보여 주고,
 * 입력을 멈추면 지역의 모든 서버에서 이름이 정확히 같은 캐릭터를 찾아 아래에 더한다.
 * (Warcraft Logs API 에는 이름 일부로 찾는 기능이 없어서, 모든 서버 검색은 이름 전체가 맞아야 한다.)
 */
export function CharacterSearch({ region, selected, onSelect, placeholder, extra, exclude }: Props) {
  const [name, setName] = useState(selected?.name ?? '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [found, setFound] = useState<{ name: string; region: string; list: Character[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mine, setMine] = useState<{ characters: Character[]; needsRelogin: boolean } | null>(null)
  const [favs, setFavs] = useState<Character[]>(loadFavorites)
  const [recents, setRecents] = useState<Character[]>(loadRecent)
  const requestId = useRef(0)
  const pendingPlayer = useRef<NamedPlayer | null>(null)

  useEffect(() => {
    api.myCharacters().then(setMine, () => setMine({ characters: [], needsRelogin: false }))
  }, [])

  const query = name.trim()
  const editing = !(selected && name === selected.name)

  async function search(target: string) {
    const trimmed = target.trim()
    if (trimmed.length < 2) return
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const list = await api.searchCharacters(region, trimmed)
      if (id !== requestId.current) return
      setFound({ name: trimmed, region, list })
      // 전투 명단에서 고른 플레이어면 서버가 같은 캐릭터를 바로 고른다
      const wanted = pendingPlayer.current
      pendingPlayer.current = null
      const match = wanted && list.filter((c) => norm(c.name) === norm(wanted.name) && norm(c.server.name) === norm(wanted.server))
      if (match && match.length === 1) choose(match[0])
      else setOpen(true)
    } catch (e) {
      if (id !== requestId.current) return
      setError((e as Error).message)
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  // 입력을 멈추면 모든 서버에서 같은 이름을 찾는다 (API 사용량을 아끼려고 매 글자마다 찾지는 않는다)
  useEffect(() => {
    if (!editing || query.length < 2) return
    if (found && found.name === query && found.region === region) return
    const timer = setTimeout(() => search(query), SEARCH_DELAY)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, region, editing])

  const options = useMemo<Option[]>(() => {
    const q = norm(query)
    const hit = (n: string) => !q || norm(n).includes(q)
    const seen = new Set<number>(exclude ? [exclude.id] : [])
    const seenNames = new Set<string>(exclude ? [norm(exclude.name) + '|' + norm(exclude.server.name)] : [])
    const out: Option[] = []
    const addChars = (group: string, list: Character[]) => {
      for (const c of list) {
        if (c.region !== region || seen.has(c.id) || !hit(c.name)) continue
        seen.add(c.id)
        seenNames.add(norm(c.name) + '|' + norm(c.server.name))
        out.push({ kind: 'character', key: `c${c.id}`, group, character: c })
      }
    }
    addChars('즐겨찾기', favs)
    addChars('내 캐릭터', mine?.characters ?? [])
    addChars('최근 고른 캐릭터', recents)
    if (extra) {
      for (const p of extra.players) {
        const k = norm(p.name) + '|' + norm(p.server)
        if (seenNames.has(k) || !hit(p.name)) continue
        seenNames.add(k)
        out.push({ kind: 'player', key: `p${k}`, group: extra.title, player: p })
      }
    }
    if (found && found.region === region && norm(found.name) === q) addChars('모든 서버에서 이름이 같은 캐릭터', found.list)
    return out
  }, [query, region, favs, mine, recents, extra, found, exclude])

  const otherRegionMine = (mine?.characters ?? []).filter((c) => c.region !== region).length
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0))

  function choose(c: Character) {
    onSelect(c)
    setName(c.name)
    setOpen(false)
    addRecent(c)
    setRecents(loadRecent())
  }

  function pick(o: Option) {
    if (o.kind === 'character') return choose(o.character)
    pendingPlayer.current = o.player
    setName(o.player.name)
    if (selected) onSelect(null)
    search(o.player.name)
  }

  function star(c: Character) {
    toggleFavorite(c)
    setFavs(loadFavorites())
  }

  const isFav = (c: Character) => favs.some((f) => f.id === c.id)
  const searchedThis = found && found.region === region && norm(found.name) === norm(query)

  return (
    <div className="char-search">
      <div className="char-search-row">
        <input
          type="text"
          value={name}
          placeholder={placeholder ?? '캐릭터명 (일부만 입력해도 후보가 나옵니다)'}
          onChange={(e) => {
            setName(e.target.value)
            setActive(0)
            setOpen(true)
            if (selected) onSelect(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setOpen(true)
              if (options.length) setActive((activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
            } else if (e.key === 'Enter') {
              if (open && options[activeIndex]) pick(options[activeIndex])
              else search(name)
            } else if (e.key === 'Escape') setOpen(false)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        />
        {loading && <span className="muted">모든 서버에서 찾는 중…</span>}
      </div>
      {selected && (
        <div className="chip">
          {selected.label}
          {selected.className && <span className="muted"> · {selected.className}</span>}
          {selected.level ? <span className="muted"> · {selected.level}레벨</span> : null}
          <button
            type="button"
            className={`star ${isFav(selected) ? 'on' : ''}`}
            title={isFav(selected) ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'}
            onClick={() => star(selected)}
          >
            {isFav(selected) ? '★' : '☆'}
          </button>
        </div>
      )}
      {error && <div className="error">{error}</div>}
      {open && editing && (
        // 목록을 누르는 동안 입력칸이 포커스를 잃어 목록이 닫히지 않도록 한다
        <ul className="dropdown" onMouseDown={(e) => e.preventDefault()}>
          {options.map((o, i) => (
            <li key={o.key}>
              {(i === 0 || options[i - 1].group !== o.group) && <div className="group">{o.group}</div>}
              <div className={`option ${i === activeIndex ? 'active' : ''}`} onMouseEnter={() => setActive(i)}>
                <button type="button" className="pick" onClick={() => pick(o)}>
                  {o.kind === 'character' ? (
                    <>
                      <strong>{o.character.label}</strong>
                      <span className="muted">
                        {o.character.className ?? '직업 미상'}
                        {o.character.level ? ` · ${o.character.level}레벨` : ''}
                        {o.character.hidden ? ' · 랭킹 숨김' : ''}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>
                        {o.player.name}-{o.player.server ?? '?'}
                      </strong>
                      <span className="muted">{o.player.className ?? ''}</span>
                    </>
                  )}
                </button>
                {o.kind === 'character' && (
                  <button
                    type="button"
                    className={`star ${isFav(o.character) ? 'on' : ''}`}
                    title={isFav(o.character) ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'}
                    onClick={() => star(o.character)}
                  >
                    {isFav(o.character) ? '★' : '☆'}
                  </button>
                )}
              </div>
            </li>
          ))}
          {loading && <li className="muted">'{query}' 이름을 {region} 모든 서버에서 찾는 중…</li>}
          {!loading && options.length === 0 && query.length >= 2 && searchedThis && (
            <li className="muted">
              {region} 지역에 '{query}' 캐릭터가 없습니다. 모든 서버 검색은 이름 전체가 정확히 맞아야 합니다.
            </li>
          )}
          {!loading && options.length === 0 && !query && <li className="muted">캐릭터명을 입력하세요.</li>}
          {mine && mine.characters.length === 0 && !query && (
            <li className="muted small">
              Warcraft Logs 에서 '내 캐릭터'로 등록(claim)한 캐릭터가 여기 먼저 나옵니다.{' '}
              {clientId && (
                <button type="button" className="link" onClick={() => startLogin(clientId)}>
                  다시 로그인해서 내 캐릭터 불러오기
                </button>
              )}
            </li>
          )}
          {otherRegionMine > 0 && !query && (
            <li className="muted small">다른 지역의 내 캐릭터 {otherRegionMine}개는 위에서 지역을 바꾸면 보입니다.</li>
          )}
        </ul>
      )}
    </div>
  )
}
