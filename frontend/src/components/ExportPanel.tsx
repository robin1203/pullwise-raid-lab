import { useState } from 'react'
import { api } from '../api'
import type { ExportResponse, Metric, SelectedLog } from '../types'

const SECTIONS: { key: string; label: string; hint: string }[] = [
  { key: 'phases', label: '보스 페이즈', hint: '페이즈 이름·시작·길이, 쿨기 사용 시각과 공백에 페이즈 표시' },
  { key: 'skills', label: '스킬별 요약', hint: 'A·B 나란히: 분당 시전, 초당 피해(치유)와 차이, 비중' },
  { key: 'cooldowns', label: '쿨기 사용 시점', hint: '분당 2회 이하로 쓴 스킬의 횟수·평균 간격·사용 시각' },
  { key: 'activity', label: '시전 공백·취소', hint: '시전하지 않은 시간(추정)과 가장 긴 공백, 시작했지만 완료하지 않은 시전' },
  { key: 'buffs', label: '버프 가동', hint: '내가 건 버프 가동률, 블러드·물약 등 쿨기형 버프 구간' },
  { key: 'debuffs', label: '약화 효과', hint: '내가 보스에게 건 약화 효과(도트 등)의 대상별 가동률' },
  { key: 'windows', label: '쿨기 구간 안의 시전', hint: '쿨기가 켜진 동안 쓴 스킬의 횟수와 순서, 블러드·물약과 겹친 시간' },
  { key: 'deaths', label: '사망', hint: '죽은 시각과 원인' },
  { key: 'gear', label: '장비·특성·스탯', hint: '장비·스탯 비교, 특성 가져오기 코드, 공대 구성' },
  { key: 'casts', label: '전체 시전 순서', hint: '가장 길다. 사이클 분석에 필요' },
  { key: 'boss', label: '보스 시전 타임라인', hint: '보스 기술 시점 (쿨기 타이밍 맥락)' },
]

interface Props {
  mine: SelectedLog | null
  reference: SelectedLog | null
  metric: Metric
}

/** 선택한 로그를 AI용 마크다운으로 만들어 내려받거나 복사한다. */
export function ExportPanel({ mine, reference, metric }: Props) {
  const [sections, setSections] = useState<string[]>(SECTIONS.map((s) => s.key))
  const [result, setResult] = useState<ExportResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const canBuild = !!mine && sections.length > 0 && !loading

  async function build() {
    if (!mine) return
    setLoading(true)
    setError(null)
    setResult(null)
    setCopied(false)
    const logs: { role: 'A' | 'B'; log: SelectedLog }[] = [{ role: 'A', log: mine }]
    if (reference) logs.push({ role: 'B', log: reference })
    try {
      setResult(await api.exportLogs(logs, metric, sections))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  function download() {
    if (!result) return
    const blob = new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = result.filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.markdown)
      setCopied(true)
    } catch {
      setError('클립보드에 복사하지 못했습니다. 내려받기를 이용하세요.')
    }
  }

  return (
    <div className="export">
      <div className="section-picks">
        {SECTIONS.map((s) => (
          <label key={s.key} className="inline" title={s.hint}>
            <input
              type="checkbox"
              checked={sections.includes(s.key)}
              onChange={(e) => {
                setResult(null)
                setSections((cur) => (e.target.checked ? [...cur, s.key] : cur.filter((k) => k !== s.key)))
              }}
            />
            {s.label}
          </label>
        ))}
      </div>
      <div className="export-actions">
        <button type="button" className="primary" disabled={!canBuild} onClick={build}>
          {loading ? '로그를 받아 만드는 중…' : '분석 자료 만들기'}
        </button>
        {!mine && <span className="muted">A에서 내 킬 로그를 먼저 고르세요.</span>}
        {mine && !reference && <span className="muted">B 없이 만들면 내 로그만 들어갑니다.</span>}
      </div>
      {error && <div className="error">{error}</div>}
      {result && (
        <div className="export-result">
          <p>
            <strong>{result.filename}</strong>{' '}
            <span className="muted">
              · {result.chars.toLocaleString('ko-KR')}자 ({Math.ceil(new Blob([result.markdown]).size / 1024)}KB)
            </span>
          </p>
          <div className="export-actions">
            <button type="button" className="primary" onClick={download}>
              .md 내려받기
            </button>
            <button type="button" className="secondary" onClick={copy}>
              {copied ? '복사했습니다' : '전체 복사'}
            </button>
          </div>
          {result.highlights.length > 0 && (
            <div className="highlights">
              <h3>한눈에 보는 차이 (A → B)</h3>
              {result.highlights.map((h) => (
                <div key={h.title}>
                  <div className="muted small">{h.title}</div>
                  <ul>
                    {h.items.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="muted small">숫자만 뽑은 것입니다. 원인 판단은 자료를 붙여 넣은 AI에게 맡기세요.</p>
            </div>
          )}
          <details>
            <summary>미리 보기</summary>
            <pre className="preview">{result.markdown}</pre>
          </details>
        </div>
      )}
    </div>
  )
}
