import { describe, expect, it } from 'vitest'
import { DEFAULT_SECTIONS, alignPairs, exportFilename, highlights, render } from '../src/lib/export/markdown'
import { fmtTime, safeFilename } from '../src/lib/export/format'
import { findPlayer, loadLog } from '../src/lib/services/reportLog'
import { WclError } from '../src/lib/wcl/client'
import { FakeWcl, fx } from './fakeWcl'

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (fake = new FakeWcl()) => loadLog(fake.client(), 'AbCdEf123456', 6, '민트포도팩', '아즈샤라')

describe('로그 불러오기', () => {
  it('필요한 값만 정리한다', async () => {
    const b: any = await load()
    expect(b.player.spec).toBe('Havoc')
    expect(b.player.talentImportCode).toBe('CEkAAAA')
    expect(b.fight.durationMs).toBe(120_000)
    // begincast 와 fake 시전은 빼고, 두 페이지를 이어 붙인다
    expect(b.casts.map((c: any) => [c.t, c.id])).toEqual([[2000, 198013], [3000, 188499], [4000, 188499]])
    expect(b.bossCasts[0]).toEqual({ t: 10_000, id: 900001, source: '보스', sourceGameId: 3 })
    expect(b.bossCasts).toHaveLength(3)
    expect(b.deaths).toEqual([{ t: 90_000, abilities: [{ id: 900001, name: '보스 일격', total: 5000 }] }])
    const buffs = Object.fromEntries(b.buffs.map((a: any) => [a.id, a]))
    expect(buffs[162264].bands).toEqual([[5000, 20000], [60000, 75000]])
    expect(buffs[162264].origin).toBe('self')
    expect(buffs[1236994].origin).toBe('self')
    expect(buffs[2825].origin).toBe('external')
    expect(buffs[139].origin).toBe('external')
    expect(buffs[1126].origin).toBe('unknown')
    expect(b.player.gear[0].id).toBe(271537)
    expect(b.abilityNamesEn).toEqual({}) // 한국어 로그는 영어 이름을 받지 않는다
    expect(b.abilityNames[1291718]).toBe('맹독송곳니')
  })

  it('서버로 같은 이름을 구분한다', () => {
    const actors = fx.OVERVIEW.reportData.report.masterData.actors
    expect(findPlayer(actors, '민트포도팩', '하이잘')!.id).toBe(16)
    expect(findPlayer(actors, '민트포도팩', '아즈 샤라')!.id).toBe(15)
  })

  it('이름을 바꾼 캐릭터도 GUID 로 찾는다', async () => {
    const b: any = await loadLog(new FakeWcl().client(), 'AbCdEf123456', 6, '새이름', '아즈샤라', 9007)
    expect(b.player.name).toBe('새이름')
    expect(b.player.nameInReport).toBe('민트포도팩')
    const md = render([{ role: 'A', meta: {}, bundle: b }], 'dps', ['skills'])
    expect(md).toContain('새이름-아즈샤라 (로그 속 예전 이름: 민트포도팩)')
  })

  it('없는 캐릭터', async () => {
    const p = loadLog(new FakeWcl().client(), 'AbCdEf123456', 6, '없는사람', null)
    await expect(p).rejects.toBeInstanceOf(WclError)
    await expect(p).rejects.toThrow('찾지 못했습니다')
  })

  it('한국어가 아닌 로그는 영어 이름을 받는다', async () => {
    const fake = new FakeWcl()
    const ov = structuredClone(fx.OVERVIEW) as any
    ov.reportData.report.masterData.lang = 'cn'
    fake.overrides.ReportOverview = ov
    const cn: any = await load(fake)
    expect(cn.abilityNamesEn[198013]).toBe('Eye Beam')
    expect(cn.player.gear[0].nameEn).toBe('Relentless Stare')
    expect(cn.player.gear[0].enchant).toBe('Enchant Helm')
    const md = render([{ role: 'A', meta: {}, bundle: cn }], 'dps', ['casts', 'gear'])
    expect(md).toContain('0:02.0,Eye Beam,198013')
    expect(md).toContain('| 머리 | Relentless Stare | 271537 |')
  })
})

describe('Markdown', () => {
  it('섹션별 내용', async () => {
    const b = await load()
    const logs = [{ role: 'A', meta: { amount: 33.3, rankPercent: 62.2 }, bundle: b }]
    const md = render(logs, 'dps')
    expect(md).toContain('# Pullwise 분석 자료: 테스트 보스 (신화)')
    expect(md).toContain('| DPS | 33 |')
    expect(md).toContain('| 칼춤 | 188499 | 2 | 1.00 | 3,000 | 75.0% | - | - |')
    expect(md).not.toContain('전투검술')
    expect(md).toContain('- 탈태 (162264): 0:05.0~0:20.0, 1:00.0~1:15.0')
    expect(md).not.toContain('야생의 징표 (1126)')
    expect(md).toContain('- 상시 버프: 야생의 징표, 무너진 태양의 영약')
    expect(md).not.toContain('소생')
    expect(md).toContain('- 피의 욕망 (2825) [외부]: 0:07.0~0:47.0')
    expect(md).toContain('| 블러드 (공대 조건) | 0:07.0 피의 욕망 |')
    expect(md).toContain('| 물약 | 0:00.0(전투 전), 1:30.0 |')
    expect(md).toContain('| 분당 전체 시전 (APM) | 1.5 |')
    expect(md).toContain('| 칼춤 | 188499 | 2 | 0:01.0 | 0:03.0, 0:04.0 |')
    expect(md).toContain('- 1:30.0: 보스 일격 5,000')
    expect(md).toContain('0:02.0,안광,198013')
    expect(md).toContain('0:10.0,보스,보스 일격,900001,3')

    const only = render(logs, 'dps', ['skills'])
    expect(only).toContain('### 스킬별 요약')
    expect(only).not.toContain('### 전체 시전 순서')
    expect(only).not.toContain('보스 시전')
    expect(exportFilename(logs)).toBe('pullwise_boss3470_A-AbCdEf12-6.md')
  })

  it('영어 로그의 스킬도 한국어 이름으로', async () => {
    const a: any = await load()
    const b = { ...a, report: { ...a.report, lang: 'en' }, abilityNames: { 198013: 'Eye Beam', 188499: 'Blade Dance' } }
    const md = render([{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }], 'dps')
    expect(md).not.toContain('Eye Beam')
    expect(md).not.toContain('Blade Dance')
  })

  it('보스 시전의 NPC 이름도 한국어로', async () => {
    const a: any = await load()
    const b = {
      ...a,
      report: { ...a.report, lang: 'cn', code: 'OtherReport01' },
      npcNames: { 3: '首领' },
      bossCasts: [{ t: 1000, id: 900001, source: '首领', sourceGameId: 3 }],
    }
    const md = render([{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }], 'dps', ['boss'])
    expect(md).not.toContain('首领')
    expect(md).toContain('0:01.0,보스,보스 일격,900001,1')
  })

  it('같은 전투면 보스 시전은 한 번만', async () => {
    const a = await load()
    const md = render([{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: a }], 'dps', ['boss'])
    expect(md).toContain('**같은 전투(같은 풀)**')
    expect(md.split('의 보스 시전').length - 1).toBe(1)
    expect(md).toContain('A·B 공통 전투의 보스 시전')
  })

  it('A·B 나란히 비교', async () => {
    const a: any = await load()
    const b = {
      ...a,
      report: { ...a.report, code: 'OtherReport01', lang: 'en' },
      fight: { ...a.fight, durationMs: 60_000 },
      player: { ...a.player, talentImportCode: 'OTHER', stats: { Agility: 2500 } },
    }
    const md = render([{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }], 'dps')
    expect(md).toContain('## A·B 나란히 비교')
    expect(md).toContain('| 칼춤 | 188499 | 1.00 | 2.00 | 25 | 50 | +25 | 75.0% | 75.0% |')
    expect(md).toContain('| **합계** | - | 1.5 | 3.0 | 33 | 67 | +33 | 100% | 100% |')
    expect(md).toContain('| 칼춤 | 188499 | 2 | 2 | 0:01.0 | 0:01.0 | 0:03.0, 0:04.0 | 0:03.0, 0:04.0 |')
    expect(md).toContain('| 탈태 | 162264 | 25.0% | 50.0% | +25.0%p | 2 | 2 |')
    expect(md).toContain('| 머리 | 투구 (321, 투구 마부) | 투구 (321, 투구 마부) | 같음 |')
    expect(md).toContain('| Agility | 2,467 | 2,500 | +33 |')
    expect(md).toContain('| 특성 (가져오기 코드) | 기준 | A와 다름 |')
    expect(md).not.toContain('### 스킬별 요약')
    expect(md).not.toContain('| 부위 | 아이템 |')
  })

  it('증강 기여분', async () => {
    const a: any = await load()
    expect(render([{ role: 'A', meta: {}, bundle: a }], 'dps')).not.toContain('증강 기여분')
    const b = { ...a, report: { ...a.report, code: 'OtherReport01' }, player: { ...a.player, supportDamage: { taken: 6_000_000, given: 0 } } }
    const md = render([{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }], 'dps')
    expect(md).toContain('| 증강 기여분 (WCL이 이미 뺀 DPS) | 없음 | 50,000 받음 (DPS 에서 뺌) |')
    expect(md).toContain('받은 사람의 피해에서 빼고')
  })

  it('시전 공백', async () => {
    const a: any = await load()
    const one = render([{ role: 'A', meta: {}, bundle: a }], 'dps', ['activity'])
    expect(one).toContain('### 시전 공백 (추정)')
    expect(one).toContain('| 항목 | A |')
    expect(one).toContain('| 총 공백 (추정) | 86.0초 |')
    expect(one).toContain('| 전투 시간 대비 | 71.7% |')
    expect(one).toContain('| 사망으로 뺀 시간 | 30.0초 |')
    expect(one).toContain('| 긴 공백 1 | 0:05.5, 84.5초 (칼춤 → 사망) |')
    expect(one).toContain('시전 공백은 추정값입니다')
    // 같은 전투의 두 로그도 나란히
    const same = render([{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: a }], 'dps', ['activity'])
    expect(same).toContain('| 총 공백 (추정) | 86.0초 | 86.0초 |')
    expect(same.split('### 시전 공백').length - 1).toBe(1)
    const off = render([{ role: 'A', meta: {}, bundle: a }], 'dps', ['skills'])
    expect(off).not.toContain('시전 공백')
  })

  it('취소한 시전', async () => {
    const a: any = await load()
    const none = render([{ role: 'A', meta: {}, bundle: a }], 'dps', ['activity'])
    expect(none).toContain('취소한 시전 없음')
    expect(none).toContain('- 시전 시작 기록: 1회')
    const begin = (t: number, id: number) => ({ t, type: 'begin', id })
    const castEvents = [begin(500, 198013), ...a.castEvents, begin(8000, 188499), begin(9000, 188499), begin(20_000, 555)]
    const b = { ...a, report: { ...a.report, code: 'OtherReport01' }, castEvents }
    const logs = [{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }]
    const md = render(logs, 'dps', ['activity'])
    expect(md).toContain('| 스킬 | ID | 횟수 A | 횟수 B | 분당 A | 분당 B |')
    expect(md).toContain('| 칼춤 | 188499 | 0 | 2 | 0.00 | 1.00 |')
    expect(md).toContain('| **합계** | - | 0 | 3 | 0.00 | 1.50 |')
    expect(md).toContain('- 시전 시작 기록: A 1회, B 4회')
    expect(md).toContain('- B에서 완료 기록이 한 번도 없어 취소인지 알 수 없는 스킬: 555 1회')
    expect(md).toContain('- 분당 취소한 시전: 0.00 → 1.50 (+1.50)')
  })

  it('쿨기 구간 안의 시전', async () => {
    const a: any = await load()
    expect(render([{ role: 'A', meta: {}, bundle: a }], 'dps', ['windows'])).toContain('조건에 맞는 쿨기 구간 없음')
    const casts = [{ t: 5000, id: 191427 }, { t: 6000, id: 188499 }, { t: 7000, id: 188499 }, { t: 8000, id: 198013 }]
    const c = { ...a, casts, abilityNames: { ...a.abilityNames, 191427: '탈태' } }
    const one = render([{ role: 'A', meta: {}, bundle: c }], 'dps', ['windows'])
    expect(one).toContain('#### 탈태 (162264)')
    expect(one).toContain('| 1 | 0:05.0~0:20.0, 시전 4회, 겹침: 블러드 13.0초·물약 15.0초 |')
    expect(one).toContain('- 1: 탈태 > 칼춤×2 > 안광')
    expect(one).not.toContain('1:00.0~1:15.0') // 직접 켜지 않은 구간
    // 물약은 직접 마셔도 구간으로 만들지 않는다
    const drank = { ...c, casts: [...casts, { t: 90_000, id: 1236994 }] }
    expect(render([{ role: 'A', meta: {}, bundle: drank }], 'dps', ['windows'])).not.toContain('#### 무모함의 물약')
    const two = render([{ role: 'A', meta: {}, bundle: c }, { role: 'B', meta: {}, bundle: a }], 'dps', ['windows'])
    expect(two).toContain('| 스킬 | 1 A | 1 B |')
    expect(two).toContain('| 칼춤 | 2 | - |')
    expect(two).toContain('- 1 A: 탈태 > 칼춤×2 > 안광')
  })

  it('보스 페이즈', async () => {
    // 페이즈 정보가 없는 전투는 지금처럼 나온다
    const a: any = await load()
    expect(a.fight.phases).toEqual([])
    const plain = render([{ role: 'A', meta: {}, bundle: a }], 'dps')
    expect(plain).not.toContain('페이즈')
    expect(plain).toBe(render([{ role: 'A', meta: {}, bundle: a }], 'dps', DEFAULT_SECTIONS.filter((s) => s !== 'phases')))

    const fake = new FakeWcl()
    const ov = structuredClone(fx.OVERVIEW) as any
    ov.reportData.report.phases = [
      { encounterID: 1, phases: [{ id: 1, name: '다른 보스', isIntermission: false }] },
      { encounterID: 3470, phases: [{ id: 1, name: 'Stage One', isIntermission: false }, { id: 2, name: 'Ritual', isIntermission: true }] },
    ]
    ov.reportData.report.fights[0].phaseTransitions = [{ id: 1, startTime: 100_000 }, { id: 2, startTime: 103_500 }]
    fake.overrides.ReportOverview = ov
    const p: any = await load(fake)
    const one = render([{ role: 'A', meta: {}, bundle: p }], 'dps')
    expect(one).toContain('| 페이즈 P1: Stage One | 0:00.0부터 3.5초 |')
    expect(one).toContain('| 페이즈 P2: Ritual (사이 페이즈) | 0:03.5부터 116.5초 |')
    expect(one).toContain('| 칼춤 | 188499 | 2 | 0:01.0 | [P1] 0:03.0 [P2] 0:04.0 |')
    expect(one).toContain('| 긴 공백 1 | [P2] 0:05.5, 84.5초 (칼춤 → 사망) |')
    // 한쪽 로그에만 페이즈가 있어도 된다
    const two = render([{ role: 'A', meta: {}, bundle: p }, { role: 'B', meta: {}, bundle: a }], 'dps')
    expect(two).toContain('| 페이즈 P1: Stage One | 0:00.0부터 3.5초 | - |')
    expect(two).toContain('[P1] 0:03.0 [P2] 0:04.0 | 0:03.0, 0:04.0 |')
    expect(render([{ role: 'A', meta: {}, bundle: p }], 'dps', ['cooldowns'])).not.toContain('P1')
  })

  it('약화 효과', async () => {
    const fake = new FakeWcl()
    const ov = structuredClone(fx.OVERVIEW) as any
    // 70 은 보스가 아니고, 68 은 다른 전투의 보스다
    ov.reportData.report.masterData.actors.push({ id: 68, name: '다른 보스', type: 'NPC', subType: 'Boss', gameID: 9 })
    ov.reportData.report.fights[0].enemyNPCs = [{ id: 67 }, { id: 70 }]
    fake.overrides.ReportOverview = ov
    fake.overrides.ReportDebuffs = {
      reportData: { report: { t0: { data: { auras: [{ guid: 1490, name: '혼돈의 낙인', totalUptime: 90_000, totalUses: 4 }] } } } },
    }
    const get = (debuffs: boolean) => loadLog(fake.client(), 'AbCdEf123456', 6, '민트포도팩', '아즈샤라', null, { debuffs })
    const a: any = await get(true)
    const sent = fake.requests.find((r) => r.query.includes('ReportDebuffs'))!
    // 대상이 sourceID, 건 사람이 targetID 자리에 들어간다
    expect(sent.variables).toMatchObject({ b0: 67, actorId: 15 })
    expect(sent.query).toContain('sourceID: $b0, targetID: $actorId')
    expect(sent.query).not.toContain('$b1')
    const one = render([{ role: 'A', meta: {}, bundle: a }], 'dps', ['debuffs'])
    expect(one).toContain('| 보스 | 혼돈의 낙인 | 1490 | 75.0% | 4 |')

    const b = { ...a, report: { ...a.report, code: 'OtherReport01' }, debuffs: [{ ...a.debuffs[0], actorId: 1, auras: [] }] }
    const logs = [{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }]
    const two = render(logs, 'dps', ['debuffs'])
    expect(two).toContain('| 보스 | 혼돈의 낙인 | 1490 | 75.0% | - | -75.0%p | 4 | - |')
    expect(two).toContain('- 혼돈의 낙인 (보스): 75.0% → 없음 (-75.0%p)')

    // 섹션을 끄면 요청하지 않는다
    fake.requests.length = 0
    expect((await get(false)).debuffs).toBeNull()
    expect(fake.requests.some((r) => r.query.includes('ReportDebuffs'))).toBe(false)
  })

  it('약화 효과를 받지 못하면 없음과 구분한다', async () => {
    const a: any = await load()
    const none = { ...a, debuffs: [] }
    expect(render([{ role: 'A', meta: {}, bundle: none }], 'dps', ['debuffs'])).toContain('보스에게 건 약화 효과 없음')
    expect(render([{ role: 'A', meta: {}, bundle: a }], 'dps', ['debuffs'])).toContain('- A의 약화 효과 정보를 불러오지 못했습니다.')
  })

  it('한눈에 보는 차이', async () => {
    const a: any = await load()
    expect(highlights([{ role: 'A', meta: {}, bundle: a }])).toEqual([])
    const gear = a.player.gear.map((g: any, i: number) => (i === 0 ? { ...g, itemLevel: g.itemLevel + 13 } : g))
    const b = { ...a, report: { ...a.report, code: 'OtherReport01' }, fight: { ...a.fight, durationMs: 60_000 }, player: { ...a.player, gear } }
    const logs = [{ role: 'A', meta: {}, bundle: a }, { role: 'B', meta: {}, bundle: b }]
    const hs = highlights(logs, 'dps')
    const by = Object.fromEntries(hs.map((h) => [h.title, h.items]))
    expect(by['전체']).toEqual(['DPS: 33 → 67 (+33)', '전투 시간: 2:00.0 → 1:00.0 (-60초)', '분당 전체 시전 (APM): 1.5 → 3.0 (+1.5)', '시전 공백 비율 (추정): 71.7% → 93.3% (+21.7%p)'])
    // 끈 섹션의 값은 차이 요약에도 넣지 않는다
    expect(JSON.stringify(highlights(logs, 'dps', ['skills']))).not.toContain('시전 공백')
    expect(by['초당 피해 차이가 큰 스킬'][0]).toBe('칼춤: 25 → 50 (+25)')
    expect(by['템렙 차이가 큰 장비']).toEqual(['머리 투구: 321 → 334 (+13)'])
    const md = render(logs, 'dps')
    expect(md.indexOf('## 한눈에 보는 차이')).toBeLessThan(md.indexOf('## A·B 나란히 비교'))
    expect(md).toContain('- 머리 투구: 321 → 334 (+13)')
    expect(md).toContain('**공대 조건**')
  })

  it('반지·장신구는 같은 아이템끼리 맞춘다', () => {
    const m = (o: Record<number, number>) => new Map(Object.entries(o).map(([k, id]) => [Number(k), { id }]))
    const a = m({ 12: 1, 13: 2, 10: 7 })
    expect(alignPairs(a, m({ 12: 2, 13: 3, 10: 8 }))).toEqual(m({ 12: 3, 13: 2, 10: 8 }))
    expect(alignPairs(a, m({ 12: 1, 13: 9 }))).toEqual(m({ 12: 1, 13: 9 }))
  })

  it('보조 함수', () => {
    expect(fmtTime(0)).toBe('0:00.0')
    expect(fmtTime(61_234)).toBe('1:01.2')
    expect(safeFilename('a/b:c "d" e')).toBe('a_b_c_d_e')
  })
})
