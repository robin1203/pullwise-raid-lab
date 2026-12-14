# pullwise-raid-lab

월드 오브 워크래프트 레이드·쐐기 로그(Warcraft Logs)를 AI 채팅에 붙여 넣을 분석 자료로 바꿔주는 개인용 도구.

- 패널 A **내 캐릭터** / 패널 B **참고 캐릭터**에서 로그를 고르고
- **분석 자료 만들기** → 시전 타임라인, 스킬별 비교, AI용 분석 자료(마크다운)

## 기술 스택

- 백엔드: Python FastAPI (Warcraft Logs API v2 GraphQL, client credentials 인증)
- 프론트엔드: React + Vite (한국어 UI)

## 단계

1. CSV 가져오기로 기존 기능 재현
2. Warcraft Logs API 연결: 캐릭터 검색 → 보스별 킬 로그 → 로그 선택
3. 비교 분석 고도화: 쿨기 타이밍, 스킬 비중 차이 자동 지적

## 비밀값

API 키는 `.env`에만 둡니다(`.env.example` 참고). `.env`는 `.gitignore`에 포함되어 커밋되지 않습니다.
