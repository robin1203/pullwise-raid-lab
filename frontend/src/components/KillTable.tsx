import { useEffect, useState } from 'react'
import { api } from '../api'
import { bracketLabel, formatAmount, formatBracket, formatDate, formatDuration, formatPercent, parseClass } from '../format'
import type { BracketKind, Character, Kill, KillQuery } from '../types'

interface Props {
  character: Character
  query: KillQuery
  selected: Kill | null
  onSelect: (k: Kill) => void
}

/** 캐릭터의 킬 로그 목록 (Warcraft Logs 랭킹에 오른 킬). */
export function KillTable({ character, query, selected, onSelect }: Props) {
  const [kills, setKills] = useState<Kill[] | null>(null)
  const [kind, setKind] = useState<BracketKind>('itemLevel')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryKey = JSON.stringify([character.id, query])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .kills(character.id, query)
      .then((r) => {
        if (cancelled) return
        setKills(r.kills)
        setKind(r.bracketKind)
      })
      .catch((e) => !cancelled && setError((e as Error).message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])

  if (loading) return <p className="muted">킬 로그를 불러오는 중…</p>
  if (error) return <div className="error">{error}</div>
  if (!kills) return null
  if (kills.length === 0)
    return (
      <p className="muted">
        조건에 맞는 킬 로그가 없습니다. 난이도·보스·점수 기준을 바꿔 보세요. (랭킹에 오른 킬만 나옵니다)
      </p>
    )

  const metricLabel = query.metric.toUpperCase()
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th />
            <th>날짜</th>
            <th>보스/던전</th>
            <th>점수</th>
            <th>{metricLabel}</th>
            <th>전투 시간</th>
            <th>{bracketLabel(kind)}</th>
            <th>특성</th>
            <th>로그</th>
          </tr>
        </thead>
        <tbody>
          {kills.map((k) => {
            const isSel = selected?.reportCode === k.reportCode && selected?.fightId === k.fightId
            return (
              <tr key={`${k.reportCode}-${k.fightId}`} className={isSel ? 'selected' : ''} onClick={() => onSelect(k)}>
                <td>
                  <input type="radio" checked={isSel} onChange={() => onSelect(k)} />
                </td>
                <td>{formatDate(k.startTime)}</td>
                <td>{k.encounterName}</td>
                <td className={`num ${parseClass(k.rankPercent)}`}>{formatPercent(k.rankPercent)}</td>
                <td className="num">{formatAmount(k.amount)}</td>
                <td className="num">{formatDuration(k.durationMs)}</td>
                <td className="num">{formatBracket(kind, k.bracket)}</td>
                <td>{k.spec ?? '-'}</td>
                <td>
                  <a href={k.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                    WCL
                  </a>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
