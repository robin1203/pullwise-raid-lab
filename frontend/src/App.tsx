import { useEffect, useMemo, useState } from 'react'
import { api, clientId } from './api'
import { finishLogin, logout, startLogin } from './lib/wcl/auth'
import { CharacterSearch } from './components/CharacterSearch'
import { KillTable } from './components/KillTable'
import { ExportPanel } from './components/ExportPanel'
import { ReferencePicker } from './components/ReferencePicker'
import { bracketLabel, formatAmount, formatBracket, formatDate, formatDuration } from './format'
import type { Character, Kill, KillQuery, Metric, SelectedLog, StatusResponse, Zone, ZonesResponse } from './types'

const REGIONS = ['KR', 'US', 'EU', 'TW'] as const

export default function App() {
  const [status, setStatus] = useState<StatusResponse | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [region, setRegion] = useState<string>('KR')
  const [metric, setMetric] = useState<Metric>('dps')

  const [zonesData, setZonesData] = useState<ZonesResponse | null>(null)
  const [zonesError, setZonesError] = useState<string | null>(null)
  const [expansionId, setExpansionId] = useState<number | null>(null)
  const [zoneId, setZoneId] = useState<number | null>(null)
  const [difficulty, setDifficulty] = useState<number | null>(null)
  const [encounterId, setEncounterId] = useState<number | null>(null)
  const [recentOnly, setRecentOnly] = useState(true)

  const [myCharacter, setMyCharacter] = useState<Character | null>(null)
  const [myKill, setMyKill] = useState<Kill | null>(null)
  const [reference, setReference] = useState<SelectedLog | null>(null)

  useEffect(() => {
    // Warcraft Logs 로그인에서 돌아온 주소(?code=...)이면 먼저 토큰으로 바꾼다
    finishLogin(clientId)
      .then(() => api.status())
      .then(setStatus)
      .catch((e) => {
        setStatusError((e as Error).message)
        setStatus({ configured: false, rateLimit: null })
      })
  }, [])

  useEffect(() => {
    if (!status?.configured) return
    setZonesError(null)
    api
      .zones(expansionId ?? undefined)
      .then((data) => {
        setZonesData(data)
        const usable = data.zones.filter((z) => (z.encounters ?? []).length > 0)
        const first = usable.find((z) => z.bracketKind === 'itemLevel') ?? usable[0]
        if (first) selectZone(first)
      })
      .catch((e) => setZonesError((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.configured, expansionId])

  const zones = useMemo(() => (zonesData?.zones ?? []).filter((z) => (z.encounters ?? []).length > 0), [zonesData])
  const zone = zones.find((z) => z.id === zoneId) ?? null
  const kind = zone?.bracketKind ?? 'itemLevel'

  function selectZone(z: Zone) {
    setZoneId(z.id)
    const diffs = z.difficulties ?? []
    // 레이드는 가장 높은 난이도(신화)를 기본으로 고른다.
    setDifficulty(diffs.length ? Math.max(...diffs.map((d) => d.id)) : null)
    setEncounterId(null)
    setMyKill(null)
    setReference(null)
  }

  const killQuery: KillQuery | null = zone
    ? {
        zoneId: zone.id,
        difficulty,
        encounterId,
        metric,
        days: kind === 'keystone' && recentOnly ? 7 : null,
        expansionId,
      }
    : null

  const mineLog: SelectedLog | null =
    myCharacter && myKill
      ? {
          characterLabel: myCharacter.label,
          name: myCharacter.name,
          server: myCharacter.server.name,
          characterId: myCharacter.id,
          rankPercent: myKill.rankPercent,
          encounterId: myKill.encounterId,
          encounterName: myKill.encounterName,
          reportCode: myKill.reportCode,
          fightId: myKill.fightId,
          url: myKill.url,
          startTime: myKill.startTime,
          durationMs: myKill.durationMs,
          amount: myKill.amount,
          bracket: myKill.bracket,
          spec: myKill.spec,
        }
      : null

  function resetSelection() {
    setMyKill(null)
    setReference(null)
  }

  if (status && !status.configured) {
    return (
      <Shell>
        {statusError && <div className="error">{statusError}</div>}
        <section className="card login">
          <h2>Warcraft Logs 로그인</h2>
          <p>
            로그를 찾고 내려받으려면 Warcraft Logs 계정으로 로그인해야 합니다. 로그인하면 이 브라우저에만 접근 토큰이
            저장되고, 이 사이트는 서버 없이 브라우저에서 Warcraft Logs API 를 직접 부릅니다.
          </p>
          {clientId ? (
            <button type="button" className="primary" onClick={() => startLogin(clientId)}>
              Warcraft Logs로 로그인
            </button>
          ) : (
            <p className="error">
              이 배포에는 Warcraft Logs 클라이언트 ID(VITE_WCL_CLIENT_ID)가 설정되어 있지 않습니다.
            </p>
          )}
          <p className="muted small">
            Warcraft Logs 계정이 없으면 warcraftlogs.com 에서 무료로 만들 수 있습니다. 비공개 로그는 볼 수 없습니다.
          </p>
        </section>
      </Shell>
    )
  }
  if (statusError) {
    return (
      <Shell>
        <div className="error">{statusError}</div>
      </Shell>
    )
  }

  return (
    <Shell rateLimit={status?.rateLimit ?? null}>
      <section className="card settings">
        <label>
          지역
          <select
            value={region}
            onChange={(e) => {
              setRegion(e.target.value)
              setMyCharacter(null)
              resetSelection()
            }}
          >
            {REGIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          점수 기준
          <select
            value={metric}
            onChange={(e) => {
              setMetric(e.target.value as Metric)
              resetSelection()
            }}
          >
            <option value="dps">DPS</option>
            <option value="hps">HPS</option>
          </select>
        </label>
        {zonesData && zonesData.expansions.length > 1 && (
          <label>
            확장팩
            <select value={zonesData.expansion.id} onChange={(e) => setExpansionId(Number(e.target.value))}>
              {zonesData.expansions.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          콘텐츠
          <select
            value={zoneId ?? ''}
            onChange={(e) => {
              const z = zones.find((x) => x.id === Number(e.target.value))
              if (z) selectZone(z)
            }}
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.bracketKind === 'keystone' ? '쐐기 · ' : '레이드 · '}
                {z.name}
              </option>
            ))}
          </select>
        </label>
        {zone && (zone.difficulties ?? []).length > 1 && (
          <label>
            난이도
            <select
              value={difficulty ?? ''}
              onChange={(e) => {
                setDifficulty(Number(e.target.value))
                resetSelection()
              }}
            >
              {(zone.difficulties ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {zone && (
          <label>
            {kind === 'keystone' ? '던전' : '보스'}
            <select
              value={encounterId ?? ''}
              onChange={(e) => {
                setEncounterId(e.target.value ? Number(e.target.value) : null)
                resetSelection()
              }}
            >
              <option value="">전체</option>
              {(zone.encounters ?? []).map((enc) => (
                <option key={enc.id} value={enc.id}>
                  {enc.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === 'keystone' && (
          <label className="inline">
            <input
              type="checkbox"
              checked={recentOnly}
              onChange={(e) => {
                setRecentOnly(e.target.checked)
                resetSelection()
              }}
            />
            최근 7일만
          </label>
        )}
        {zonesError && <div className="error">{zonesError}</div>}
      </section>

      <div className="panels">
        <section className="card">
          <h2>
            <span className="badge">A</span> 내 캐릭터
          </h2>
          <CharacterSearch
            region={region}
            selected={myCharacter}
            onSelect={(c) => {
              setMyCharacter(c)
              resetSelection()
            }}
          />
          {myCharacter && killQuery && (
            <KillTable
              character={myCharacter}
              query={killQuery}
              selected={myKill}
              onSelect={(k) => {
                setMyKill(k)
                setReference(null)
              }}
            />
          )}
        </section>

        <section className="card">
          <h2>
            <span className="badge b">B</span> 참고 캐릭터
          </h2>
          {myCharacter && myKill && killQuery ? (
            <ReferencePicker
              region={region}
              mine={{ character: myCharacter, kill: myKill }}
              baseQuery={killQuery}
              kind={kind}
              selected={reference}
              onSelect={setReference}
            />
          ) : (
            <p className="muted">먼저 A에서 내 킬 로그를 고르면, 같은 보스·난이도·특성의 비교 대상을 찾을 수 있습니다.</p>
          )}
        </section>
      </div>

      <section className="card summary">
        <h2>선택한 로그</h2>
        <table>
          <thead>
            <tr>
              <th />
              <th>캐릭터</th>
              <th>보스/던전</th>
              <th>{metric.toUpperCase()}</th>
              <th>전투 시간</th>
              <th>{bracketLabel(kind)}</th>
              <th>날짜</th>
              <th>로그</th>
            </tr>
          </thead>
          <tbody>
            <SummaryRow tag="A" log={mineLog} kind={kind} />
            <SummaryRow tag="B" log={reference} kind={kind} />
          </tbody>
        </table>
        <h2>AI 분석 자료</h2>
        <ExportPanel mine={mineLog} reference={reference} metric={metric} />
      </section>
    </Shell>
  )
}

function SummaryRow({ tag, log, kind }: { tag: string; log: SelectedLog | null; kind: 'keystone' | 'itemLevel' }) {
  if (!log)
    return (
      <tr>
        <td>{tag}</td>
        <td colSpan={7} className="muted">
          아직 선택하지 않음
        </td>
      </tr>
    )
  return (
    <tr>
      <td>{tag}</td>
      <td>
        {log.characterLabel} <span className="muted">{log.spec}</span>
      </td>
      <td>{log.encounterName}</td>
      <td className="num">{formatAmount(log.amount)}</td>
      <td className="num">{formatDuration(log.durationMs)}</td>
      <td className="num">{formatBracket(kind, log.bracket)}</td>
      <td>{formatDate(log.startTime)}</td>
      <td>
        <a href={log.url} target="_blank" rel="noreferrer">
          WCL
        </a>
      </td>
    </tr>
  )
}

function Shell({
  children,
  rateLimit,
}: {
  children: React.ReactNode
  rateLimit?: StatusResponse['rateLimit']
}) {
  return (
    <div className="app">
      <header>
        <h1>Pullwise Raid Lab</h1>
        <p className="muted">내 로그와 비슷한 조건의 참고 로그를 골라, AI에게 줄 분석 자료로 내려받습니다.</p>
        {rateLimit && (
          <p className="muted small">
            API 사용량: {Math.round(rateLimit.pointsSpentThisHour)} / {rateLimit.limitPerHour} 포인트 (시간당) ·{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                logout()
                window.location.reload()
              }}
            >
              로그아웃
            </button>
          </p>
        )}
      </header>
      {children}
    </div>
  )
}
