import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { Character } from '../types'

interface Props {
  region: string
  selected: Character | null
  onSelect: (c: Character | null) => void
  placeholder?: string
}

/**
 * 캐릭터 이름을 입력하면 지역 안의 모든 서버에서 같은 이름을 찾아
 * '캐릭터명-서버명' 목록으로 보여 준다.
 * Warcraft Logs API 는 이름 일부로 찾는 기능이 없어서, 이름을 끝까지 입력해야 찾을 수 있다.
 */
export function CharacterSearch({ region, selected, onSelect, placeholder }: Props) {
  const [name, setName] = useState(selected?.name ?? '')
  const [results, setResults] = useState<Character[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const requestId = useRef(0)

  async function search(target: string) {
    const trimmed = target.trim()
    if (trimmed.length < 2) return
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const found = await api.searchCharacters(region, trimmed)
      if (id !== requestId.current) return
      setResults(found)
      setOpen(true)
    } catch (e) {
      if (id !== requestId.current) return
      setError((e as Error).message)
      setResults(null)
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  // 입력을 멈추고 0.8초가 지나면 검색한다 (API 사용량을 아끼기 위해 매 글자마다 찾지 않는다).
  useEffect(() => {
    if (selected && name === selected.name) return
    const trimmed = name.trim()
    if (trimmed.length < 2) {
      setResults(null)
      return
    }
    const timer = setTimeout(() => search(trimmed), 800)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, region])

  function choose(c: Character) {
    onSelect(c)
    setName(c.name)
    setOpen(false)
  }

  return (
    <div className="char-search">
      <div className="char-search-row">
        <input
          type="text"
          value={name}
          placeholder={placeholder ?? '캐릭터명을 정확히 입력'}
          onChange={(e) => {
            setName(e.target.value)
            if (selected) onSelect(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') search(name)
            if (e.key === 'Escape') setOpen(false)
          }}
          onFocus={() => results && setOpen(true)}
        />
        {loading && <span className="muted">서버 전체에서 찾는 중…</span>}
      </div>
      {selected && (
        <div className="chip">
          {selected.label}
          {selected.className && <span className="muted"> · {selected.className}</span>}
          {selected.level ? <span className="muted"> · {selected.level}레벨</span> : null}
        </div>
      )}
      {error && <div className="error">{error}</div>}
      {open && results && !selected && (
        <ul className="dropdown">
          {results.length === 0 && <li className="muted">{region} 지역에서 '{name.trim()}' 캐릭터를 찾지 못했습니다.</li>}
          {results.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => choose(c)}>
                <strong>{c.label}</strong>
                <span className="muted">
                  {c.className ?? '직업 미상'}
                  {c.level ? ` · ${c.level}레벨` : ''}
                  {c.hidden ? ' · 랭킹 숨김' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
