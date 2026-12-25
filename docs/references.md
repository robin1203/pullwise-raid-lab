# 참고한 자료

## WoWAnalyzer

- 저장소: https://github.com/WoWAnalyzer/WoWAnalyzer (AGPL-3.0-or-later)
- 읽은 커밋: `56bd7c0ad96429d738f879d5e408752960511438`
- **아이디어만 참고했고 코드는 가져오지 않았다.** 원본은 별도 서브에이전트만 읽고
  "무엇을 재는가, 어떤 예외가 있는가"를 말로 보고했다. 구현은 그 보고와 Warcraft Logs 데이터만 보고 따로 설계했다.
- 기준 수치는 이 저장소에서 직접 정했고, 이유는 각 파일의 주석에 있다.

| 기능 | 참고한 파일 (`src/` 아래) | 얻은 개념 | 이 저장소의 구현 |
| --- | --- | --- | --- |
| 시전 공백 | `parser/shared/modules/AlwaysBeCasting.tsx`, `parser/shared/modules/GlobalCooldown.tsx`, `parser/shared/modules/downtime/DeathDowntime.jsx`, `parser/shared/modules/downtime/TotalDowntime.jsx`, `parser/shared/normalizers/Channeling.ts`, `parser/shared/normalizers/EmpowerNormalizer.ts` | 시전·글로벌 쿨다운을 겹침 없이 활동으로 본다. 정신 집중·강화 시전·사망은 따로 다뤄야 한다 | `frontend/src/lib/analysis/castGaps.ts` |
| 취소한 시전 | `parser/shared/modules/CancelledCasts.tsx`, `parser/shared/normalizers/Channeling.ts`, `parser/shared/normalizers/EmpowerNormalizer.ts` | 시작 뒤 완료가 없으면 취소로 추론한다. 시전 중 쓸 수 있는 스킬은 예외다 | `frontend/src/lib/analysis/castEvents.ts`, `cancelledCasts.ts` |
| 쿨기 구간 안의 시전 | `parser/shared/modules/CooldownThroughputTracker.tsx`, `parser/shared/normalizers/ApplyBuff.ts`, `parser/shared/normalizers/PrePullCooldowns.jsx` | 버프가 켜진 동안의 시전을 순서대로 모은다. 전투 전에 켠 버프, 전투 끝에 걸친 구간, 겹친 구간이 예외다 | `frontend/src/lib/analysis/cooldownWindows.ts` |
| 보스 페이즈 | `interface/report/hooks/usePhases.ts`, `interface/report/hooks/useBossPhaseEvents.tsx`, `parser/core/PhaseConfig.ts`, `parser/shared/normalizers/PhaseChanges.ts` | 로그의 전환 목록을 쓰고 끝은 다음 전환으로 본다. 같은 페이즈가 반복될 수 있고, 정보가 없으면 전투 전체를 본다 | `frontend/src/lib/analysis/phases.ts` |
| 약화 효과 가동률 | `parser/shared/modules/DebuffUptime.tsx`, `parser/shared/modules/Enemies.ts`, `parser/shared/modules/Entities.ts`, `parser/core/Entity.ts`, `parser/core/Enemy.ts`, `parser/shared/normalizers/MissingDotApplyDebuffPrePull.ts` | 건 사람과 대상을 구분해야 하고, 모든 적을 합치면 보스 유지율을 과대평가할 수 있다. 그래서 보스별로 나눴다 | `frontend/src/lib/analysis/debuffs.ts` |

구현 뒤 별도 서브에이전트가 원본과 대조했고, 복사하거나 번역해 옮긴 코드는 찾지 못했다 (2026-12).
