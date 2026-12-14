import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import {
  bracketLabel,
  formatAmount,
  formatBracket,
  formatDate,
  formatDuration,
  formatPercent,
  parseClass,
  signed,
} from '../format'
import type { BracketKind, Character, FightMate, Kill, KillQuery, ReferenceCandidate, SelectedLog } from '../types'
import { CharacterSearch, type NamedPlayer } from './CharacterSearch'
import { RegionPicker } from './RegionPicker'
import type { FightRankingInfo } from '../lib/services/parses'
import { saveRegions, savedRegions } from '../prefs'
import { KillTable } from './KillTable'

interface Props {
  region: string
  mine: { character: Character; kill: Kill }
  baseQuery: KillQuery
  kind: BracketKind
  selected: SelectedLog | null
  onSelect: (log: SelectedLog | null) => void
}

type Mode = 'rankings' | 'fight' | 'search'

/**
 * 참고 로그 고르기.
 * - 랭킹에서: 내 킬과 같은 보스·난이도·직업·특성의 랭킹을 전투 시간·템렙(단수)이 비슷한 순으로.
 * - 같은 전투: 내 킬과 같은 풀에 있던, 직업·특성이 같은 플레이어.
 * - 직접 검색: 공대원 등 아는 캐릭터의 같은 보스 킬.
 */
export function ReferencePicker({ region, mine, baseQuery, kind, selected, onSelect }: Props) {
  const [mode, setMode] = useState<Mode>('rankings')
  return (
    <div>
      <div className="tabs">
        <button type="button" className={mode === 'rankings' ? 'active' : ''} onClick={() => setMode('rankings')}>
          랭킹에서 고르기
        </button>
        <button type="button" className={mode === 'fight' ? 'active' : ''} onClick={() => setMode('fight')}>
          같은 전투 같은 특성
        </button>
        <button type="button" className={mode === 'search' ? 'active' : ''} onClick={() => setMode('search')}>
          캐릭터 직접 검색
        </button>
      </div>
      {mode === 'rankings' && (
        <RankingCandidates region={region} mine={mine} baseQuery={baseQuery} kind={kind} selected={selected} onSelect={onSelect} />
      )}
      {mode === 'fight' && <FightMates region={region} mine={mine} baseQuery={baseQuery} kind={kind} selected={selected} onSelect={onSelect} />}
      {mode === 'search' && (
        <DirectSearch region={region} mine={mine} baseQuery={baseQuery} selected={selected} onSelect={onSelect} />
      )}
    </div>
  )
}

function RankingCandidates({ region, mine, baseQuery, kind, selected, onSelect }: Props) {
  // 랭킹을 볼 지역: 내 캐릭터의 지역을 맨 앞에, 기본으로 고른다 (마지막에 고른 것을 기억한다)
  const home = mine.character.region || region
  const [loadedRegions, setAllRegions] = useState<string[] | null>(null)
  const allRegions = loadedRegions ?? [home]
  const [scope, setScopeState] = useState<string[]>(() => savedRegions() ?? [home])
  const setScope = (r: string[]) => {
    setScopeState(r)
    saveRegions(r)
  }
  const [sort, setSort] = useState<'similar' | 'rank'>('similar')
  const [pages, setPages] = useState(2)
  const [rows, setRows] = useState<ReferenceCandidate[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const classId = mine.character.classId
  const spec = mine.kill.spec
  // 고른 지역이 전부면 지역마다 나누지 않고 전체 랭킹 하나를 본다
  const shown = allRegions.filter((r) => scope.includes(r))
  const regionsQuery = allRegions.length > 1 && shown.length === allRegions.length ? [] : shown.length ? shown : [home]
  const key = JSON.stringify([mine.kill.reportCode, mine.kill.fightId, regionsQuery, sort, pages, baseQuery.metric, baseQuery.difficulty])

  useEffect(() => {
    api
      .regions()
      .then((list) => {
        const codes = list.map((r) => r.compactName)
        setAllRegions([home, ...codes.filter((c) => c !== home)])
      })
      .catch(() => setAllRegions([home]))
  }, [home])

  useEffect(() => {
    if (!classId || !spec || !loadedRegions) return
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .references({
        encounterId: mine.kill.encounterId,
        classId,
        spec,
        difficulty: baseQuery.difficulty,
        metric: baseQuery.metric,
        regions: regionsQuery,
        pages,
        refDurationMs: mine.kill.durationMs,
        refBracket: mine.kill.bracket,
        kind,
        sort,
      })
      .then((r) => !cancelled && setRows(r.candidates))
      .catch((e) => !cancelled && setError((e as Error).message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loadedRegions])

  const { wrap, keyOf, parses } = useVisibleParses(loading ? null : rows, baseQuery.metric)

  if (!classId || !spec) return <p className="error">내 캐릭터의 직업·특성을 알 수 없어 랭킹을 찾을 수 없습니다.</p>

  return (
    <div>
      <p className="muted">
        {mine.kill.encounterName} · {mine.character.className} {spec} 랭킹 · 기준: 내 킬 {formatDuration(mine.kill.durationMs)},{' '}
        {bracketLabel(kind)} {formatBracket(kind, mine.kill.bracket)}
      </p>
      <div className="controls">
        <div className="field">
          범위
          <RegionPicker regions={allRegions} home={home} value={shown.length ? shown : [home]} onChange={setScope} />
        </div>
        <label>
          정렬
          <select value={sort} onChange={(e) => setSort(e.target.value as 'similar' | 'rank')}>
            <option value="similar">조건이 비슷한 순</option>
            <option value="rank">랭킹 순</option>
          </select>
        </label>
        <label>
          가져올 수{regionsQuery.length > 1 ? ' (지역마다)' : ''}
          <select value={pages} onChange={(e) => setPages(Number(e.target.value))}>
            <option value={1}>상위 100명</option>
            <option value={2}>상위 200명</option>
            <option value={5}>상위 500명</option>
          </select>
        </label>
      </div>
      {loading && <p className="muted">랭킹을 불러오는 중…</p>}
      {error && <div className="error">{error}</div>}
      {!loading && rows && rows.length === 0 && <p className="muted">랭킹 기록이 없습니다.</p>}
      {!loading && rows && rows.length > 0 && (
        <div className="table-wrap tall" ref={wrap}>
          <table>
            <thead>
              <tr>
                <th />
                <th title="Warcraft Logs 로그 점수. 화면에 보이는 행만 불러온다">점수</th>
                <th>캐릭터</th>
                <th>{baseQuery.metric.toUpperCase()}</th>
                <th>전투 시간</th>
                <th>시간 차</th>
                <th>{bracketLabel(kind)}</th>
                <th>차이</th>
                <th>날짜</th>
                <th>로그</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const isSel = selected?.reportCode === c.reportCode && selected?.fightId === c.fightId && selected?.name === c.name
                const pick = () =>
                  onSelect({
                    characterLabel: `${c.label} (${c.region})`,
                    name: c.name,
                    server: c.server,
                    characterId: null,
                    rankPercent: null,
                    encounterId: mine.kill.encounterId,
                    encounterName: mine.kill.encounterName,
                    reportCode: c.reportCode,
                    fightId: c.fightId,
                    url: c.url,
                    startTime: c.startTime,
                    durationMs: c.durationMs,
                    amount: c.amount,
                    bracket: c.bracket,
                    spec: c.spec,
                  })
                return (
                  <tr
                    key={`${c.reportCode}-${c.fightId}-${c.name}`}
                    className={isSel ? 'selected' : ''}
                    onClick={pick}
                    data-parse-key={keyOf(c)}
                  >
                    <td>
                      <input type="radio" checked={isSel} onChange={pick} />
                    </td>
                    <ParseCell info={parses[keyOf(c)]} rank={c.rank} region={regionsQuery.length > 1 ? c.region : null} />
                    <td>
                      {c.label} <span className="muted">{c.region}</span>
                      {parses[keyOf(c)]?.hasAugmentation && (
                        <span className="badge-aug" title="이 전투에 증강 기원사가 있었습니다. 증강이 늘려 준 피해는 WCL 이 이미 DPS·점수에서 빼고 집계합니다">
                          증강
                        </span>
                      )}
                    </td>
                    <td className="num">{formatAmount(c.amount)}</td>
                    <td className="num">{formatDuration(c.durationMs)}</td>
                    <td className="num">{signed(c.similarity.durationDiffPct, '%')}</td>
                    <td className="num">{formatBracket(kind, c.bracket)}</td>
                    <td className="num">{signed(c.similarity.bracketDiff)}</td>
                    <td>{formatDate(c.startTime)}</td>
                    <td>
                      <a href={c.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                        WCL
                      </a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function FightMates({ region, mine, baseQuery, kind, selected, onSelect }: Props) {
  const [mates, setMates] = useState<FightMate[] | null>(null)
  const [me, setMe] = useState<FightMate | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { kill, character } = mine

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .fightMates({
        reportCode: kill.reportCode,
        fightId: kill.fightId,
        name: character.name,
        server: character.server.name,
        characterId: character.id,
        metric: baseQuery.metric,
      })
      .then((r) => {
        if (cancelled) return
        setMates(r.mates)
        setMe(r.me)
      })
      .catch((e) => !cancelled && setError((e as Error).message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [kill.reportCode, kill.fightId, character.id, character.name, character.server.name, baseQuery.metric])

  const pick = (m: FightMate) =>
    onSelect({
      characterLabel: `${m.name}-${m.server ?? '?'} (${region}, 같은 전투)`,
      name: m.name,
      server: m.server,
      characterId: null,
      rankPercent: null,
      encounterId: kill.encounterId,
      encounterName: kill.encounterName,
      reportCode: kill.reportCode,
      fightId: kill.fightId,
      url: m.url,
      startTime: kill.startTime,
      durationMs: kill.durationMs,
      amount: m.amount,
      // 쐐기는 단수가 같고, 레이드는 각자의 템렙을 쓴다
      bracket: kind === 'keystone' ? kill.bracket : m.itemLevel,
      spec: m.spec,
    })

  return (
    <div>
      <p className="muted">
        내 킬({kill.encounterName}, {formatDate(kill.startTime)})과 같은 풀에 있던 {character.className}{' '}
        {me?.spec ?? kill.spec ?? ''} 플레이어입니다. 전투 시간·보스 패턴·공대 버프가 모두 같아 조건이 가장 비슷합니다.
      </p>
      {loading && <p className="muted">전투 참가자를 불러오는 중…</p>}
      {error && <div className="error">{error}</div>}
      {!loading && mates && mates.length === 0 && (
        <p className="muted">이 전투에는 나와 직업·특성이 같은 플레이어가 없습니다.</p>
      )}
      {!loading && mates && mates.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th />
                <th>캐릭터</th>
                <th>{baseQuery.metric.toUpperCase()}</th>
                <th>템렙</th>
                <th>로그</th>
              </tr>
            </thead>
            <tbody>
              {me && (
                <tr className="muted">
                  <td />
                  <td>
                    {me.name}-{me.server} <span className="muted">(나)</span>
                  </td>
                  <td className="num">{formatAmount(me.amount)}</td>
                  <td className="num">{me.itemLevel ?? '-'}</td>
                  <td />
                </tr>
              )}
              {mates.map((m) => {
                const isSel =
                  selected?.reportCode === kill.reportCode && selected?.fightId === kill.fightId && selected?.name === m.name
                return (
                  <tr key={m.actorId} className={isSel ? 'selected' : ''} onClick={() => pick(m)}>
                    <td>
                      <input type="radio" checked={isSel} onChange={() => pick(m)} />
                    </td>
                    <td>
                      {m.name}-{m.server}
                    </td>
                    <td className="num">{formatAmount(m.amount)}</td>
                    <td className="num">{m.itemLevel ?? '-'}</td>
                    <td>
                      <a href={m.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                        WCL
                      </a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function DirectSearch({
  region,
  mine,
  baseQuery,
  selected,
  onSelect,
}: Omit<Props, 'kind'>) {
  const [character, setCharacter] = useState<Character | null>(null)
  const [roster, setRoster] = useState<NamedPlayer[]>([])
  useEffect(() => {
    let cancelled = false
    const me = mine.character.name
    api
      .fightRoster(mine.kill.reportCode, mine.kill.fightId)
      .then((list) => !cancelled && setRoster(list.filter((p) => p.name !== me)))
      .catch(() => !cancelled && setRoster([]))
    return () => {
      cancelled = true
    }
  }, [mine.kill.reportCode, mine.kill.fightId, mine.character.name])
  const extra = useMemo(() => ({ title: '내 킬과 같은 전투에 있던 공대원', players: roster }), [roster])
  const query: KillQuery = { ...baseQuery, encounterId: mine.kill.encounterId, days: null }
  const selectedKill: Kill | null =
    selected && character && selected.characterLabel === character.label
      ? ({ reportCode: selected.reportCode, fightId: selected.fightId } as Kill)
      : null

  return (
    <div>
      <p className="muted">같은 보스({mine.kill.encounterName})·난이도의 킬만 보여 줍니다.</p>
      <CharacterSearch
        region={region}
        selected={character}
        onSelect={(c) => {
          setCharacter(c)
          onSelect(null)
        }}
        placeholder="참고할 캐릭터명 (일부만 입력해도 후보가 나옵니다)"
        extra={extra}
        exclude={mine.character}
      />
      {character && (
        <KillTable
          character={character}
          query={query}
          selected={selectedKill}
          onSelect={(k) =>
            onSelect({
              characterLabel: character.label,
              name: character.name,
              server: character.server.name,
              characterId: character.id,
              rankPercent: k.rankPercent,
              encounterId: k.encounterId,
              encounterName: k.encounterName,
              reportCode: k.reportCode,
              fightId: k.fightId,
              url: k.url,
              startTime: k.startTime,
              durationMs: k.durationMs,
              amount: k.amount,
              bracket: k.bracket,
              spec: k.spec,
            })
          }
        />
      )}
    </div>
  )
}

const PARSE_CONCURRENCY = 4

/**
 * 표에서 화면에 보이는 행의 로그 점수만 받아 온다.
 * 랭킹 목록에는 점수가 없어 한 명마다 리포트 rankings 를 따로 불러야 해서(약 2포인트), 전부 받으면 사용량이 크다.
 */
function useVisibleParses(rows: ReferenceCandidate[] | null, metric: string) {
  const [parses, setParses] = useState<Record<string, FightRankingInfo | null>>({})
  const wrap = useRef<HTMLDivElement>(null)
  const requested = useRef(new Set<string>())
  const queue = useRef<ReferenceCandidate[]>([])
  const running = useRef(0)
  const keyOf = (c: ReferenceCandidate) => `${metric}|${c.reportCode}|${c.fightId}|${c.name}|${c.server}`

  useEffect(() => {
    if (!rows || !wrap.current) return
    const byKey = new Map(rows.map((c) => [keyOf(c), c]))
    let alive = true
    const pump = () => {
      while (alive && running.current < PARSE_CONCURRENCY && queue.current.length) {
        const c = queue.current.shift()!
        const k = keyOf(c)
        running.current++
        api
          .parse({ reportCode: c.reportCode, fightId: c.fightId, metric, name: c.name, server: c.server })
          .catch(() => null)
          .then((v) => setParses((p) => ({ ...p, [k]: v })))
          .finally(() => {
            running.current--
            pump()
          })
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const k = (e.target as HTMLElement).dataset.parseKey
          const c = k ? byKey.get(k) : undefined
          if (!e.isIntersecting || !c || requested.current.has(k!)) continue
          requested.current.add(k!)
          queue.current.push(c)
        }
        pump()
      },
      { root: wrap.current, rootMargin: '200px 0px' },
    )
    wrap.current.querySelectorAll('[data-parse-key]').forEach((el) => observer.observe(el))
    return () => {
      alive = false
      observer.disconnect()
      // 아직 보내지 않은 요청은 버리고, 다음에 보이면 다시 넣는다
      for (const c of queue.current) requested.current.delete(keyOf(c))
      queue.current = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, metric])

  return { wrap, keyOf, parses }
}

function ParseCell({ info, rank, region }: { info: FightRankingInfo | null | undefined; rank: number; region: string | null }) {
  const title = `랭킹 ${rank}위${region ? ` (${region} 안에서)` : ''}`
  const value = info === undefined ? undefined : (info?.rankPercent ?? null)
  if (value === undefined)
    return (
      <td className="num muted" title={title}>
        …
      </td>
    )
  return (
    <td className={`num ${parseClass(value)}`} title={title}>
      {formatPercent(value)}
    </td>
  )
}
