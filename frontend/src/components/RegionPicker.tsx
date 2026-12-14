import { useEffect, useRef, useState } from 'react'

interface Props {
  /** 고를 수 있는 지역. 맨 앞이 기준 캐릭터의 지역 */
  regions: string[]
  home: string
  value: string[]
  onChange: (regions: string[]) => void
}

/** 드롭다운 + 체크박스로 여러 지역을 고른다. 아무것도 안 고를 수는 없다. */
export function RegionPicker({ regions, home, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const all = regions.every((r) => value.includes(r))
  const summary = all ? '전체 지역' : regions.filter((r) => value.includes(r)).join(', ')

  function toggle(r: string) {
    const next = value.includes(r) ? value.filter((v) => v !== r) : [...value, r]
    if (next.length) onChange(regions.filter((x) => next.includes(x)))
  }

  return (
    <div className="multi" ref={box}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        {summary} ▾
      </button>
      {open && (
        <div className="panel">
          <label>
            <input type="checkbox" checked={all} onChange={() => onChange(all ? [home] : regions)} />
            전체 지역
          </label>
          <hr />
          {regions.map((r) => (
            <label key={r}>
              <input type="checkbox" checked={value.includes(r)} onChange={() => toggle(r)} />
              {r}
              {r === home && <span className="muted small">내 캐릭터 지역</span>}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
