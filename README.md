# pullwise-raid-lab

월드 오브 워크래프트 레이드·쐐기 로그(Warcraft Logs)에서 **내 로그**와 **비슷한 조건의 참고 로그**를 골라,
자신이 쓰는 AI 채팅에 넣을 분석 자료로 내려받는 도구입니다. 비교와 판단은 AI에 맡깁니다.

## 처음 써 보는 분 (설치 없이, 브라우저만으로)

1. **Warcraft Logs API 키 만들기** (각자 자기 키를 씁니다. 무료)
   - https://www.warcraftlogs.com/api/clients/ 에 로그인 → **Create Client**
   - 이름은 아무거나(예: `pullwise`). Redirect URL 은 이 도구에서 쓰지 않으니 필수라면 `http://localhost` 를 넣는다
   - **Public Client 는 체크하지 않는다** (체크하면 이 도구가 쓰는 방식으로 토큰을 받을 수 없다)
   - 만들고 나면 나오는 **Client ID** 와 **Client Secret** 을 복사해 둔다. Secret 은 다른 사람에게 보여 주지 않는다
2. **Codespace 만들기**: https://codespaces.new/robin1203/pullwise-raid-lab 를 열고
   `WCL_CLIENT_ID`, `WCL_CLIENT_SECRET` 칸에 위 값을 넣은 뒤 **Create codespace**
   (GitHub 계정이 필요하다. 개인 계정은 매달 무료 사용량이 있다)
3. 처음 한 번은 설치에 몇 분 걸린다. 끝나면 자동으로 서버가 뜨고, 아래 **PORTS** 탭에서 5173 의 지구본 아이콘을 누르면 화면이 열린다
4. 캐릭터명을 넣고 내 킬 → 비교 대상 → **분석 자료 만들기** → 내려받은 `.md` 를 ChatGPT·Claude 등에 붙여 넣는다

다 쓰면 https://github.com/codespaces 에서 Codespace 를 멈춘다 (켜져 있는 시간만큼 무료 사용량이 줄어든다).
키가 안 될 때는 Codespace 터미널에서 `./check-key.sh` 를 실행하면 원인을 알려 준다.
API 사용량은 키마다 따로 계산되고(시간당 3,600 포인트), 한 번 받은 로그는 캐시해서 다시 쓰지 않는다.

## 흐름

1. 지역·점수 기준(DPS/HPS)·콘텐츠(레이드 또는 쐐기)·난이도·보스를 고른다
2. **A 내 캐릭터**: 캐릭터명을 입력하면 `캐릭터명-서버` 목록이 뜬다 → 킬 로그 하나를 고른다
3. **B 참고 캐릭터**
   - 랭킹에서 고르기: 같은 보스·난이도·직업·특성 랭킹을 *전투 시간·템렙(쐐기 단수)이 내 킬과 비슷한 순*으로 보여 준다
   - 같은 전투 같은 특성: 내 킬과 같은 풀에 있던, 직업·특성이 같은 플레이어 (조건이 완전히 같음)
   - 캐릭터 직접 검색: 공대원 등 아는 캐릭터의 같은 보스 킬
4. **분석 자료 만들기**: 넣을 섹션을 고르고 만들면 `.md` 로 내려받거나 전체 복사해서 AI 채팅에 붙여 넣는다

## 단계

| 단계 | 내용 | 상태 |
| --- | --- | --- |
| 1 | Warcraft Logs API 연결, 캐릭터 검색, 킬 로그 목록, 참고 로그 고르기 | 완료 |
| 2 | 선택한 두 로그를 AI용 마크다운으로 내려받기 (스킬별 요약, 버프 가동·쿨기 구간, 사망, 장비·특성, 시전 순서, 보스 시전) | 완료 |
| 3 | AI가 읽기 좋게 A·B를 나란히 정렬한 표 (스킬별 초당 피해, 쿨기 사용 시점, 버프 가동률, 장비·스탯) | 완료 |

## 실행 방법

필요한 것: Python 3.11 이상, Node.js 20 이상.

### 1. API 키

1. https://www.warcraftlogs.com/api/clients/ 에서 로그인 후 새 클라이언트를 만든다 (Public Client 는 체크하지 않는다)
2. 저장소 루트에서 `.env.example` 을 `.env` 로 복사하고 `WCL_CLIENT_ID`, `WCL_CLIENT_SECRET` 을 채운다

`.env` 는 `.gitignore` 에 들어 있어 커밋되지 않습니다.

### 2. 백엔드 (FastAPI, 8000번 포트)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

### 3. 프론트엔드 (Vite, 5173번 포트)

다른 터미널에서:

```bash
cd frontend
npm install
npm run dev
```

브라우저에서 http://localhost:5173 을 연다. `/api` 요청은 Vite 가 백엔드로 넘긴다.

### 아이패드 등 브라우저만 있을 때: GitHub Codespaces

위 "처음 써 보는 분"과 같다. 키를 미리 저장해 두려면:

1. https://github.com/settings/codespaces → **Codespaces secrets** → **New secret** 으로
   `WCL_CLIENT_ID`, `WCL_CLIENT_SECRET` 을 만들고 Repository access 에 `pullwise-raid-lab` 을 넣는다
   (Codespace 를 만들 때 나오는 화면에서 바로 입력해도 된다)
2. 저장소 페이지 → **Code** → **Codespaces** → **Create codespace on main**
3. 처음 한 번은 설치에 몇 분 걸린다. 끝나면 `dev.sh` 가 자동으로 백엔드·프론트엔드를 띄운다
4. 아래 **PORTS** 탭에서 5173 (Pullwise 화면) 의 지구본 아이콘을 눌러 연다

쓰지 않을 때는 https://github.com/codespaces 에서 Codespace 를 멈춘다 (켜져 있는 시간만큼 무료 사용량이 줄어든다).

### 키 점검

화면에 "토큰 발급 실패"가 나오면 저장소 루트에서 `./check-key.sh` 를 실행한다.
키를 어디서 읽었는지, 길이, 공백·따옴표가 섞였는지, 토큰 발급이 되는지를 보여 준다 (시크릿 값은 출력하지 않는다).

### 한 번에 실행

의존성을 설치한 뒤에는 저장소 루트에서 `./dev.sh` 로 백엔드와 프론트엔드를 같이 띄울 수 있다.

### 테스트

```bash
cd backend && pytest          # API 클라이언트·서비스·엔드포인트 + 공식 스키마 검증
cd frontend && npm run build  # 타입 검사 + 빌드
```

## 구조

```
backend/
  app/
    main.py              FastAPI 라우트 (/api/...)
    config.py            .env 로드
    cache.py             data/cache JSON 캐시 (API 사용량 절약)
    wcl/client.py        OAuth client credentials 토큰 + GraphQL 호출
    wcl/queries.py       GraphQL 쿼리
    services/catalog.py      지역·서버·직업·레이드/던전 목록
    services/characters.py   캐릭터 검색, 킬 로그
    services/references.py   참고 후보 랭킹 + 유사도
    services/fight_mates.py  같은 전투의 같은 직업·특성 플레이어
    services/report_log.py   선택한 로그의 시전·피해·버프·사망·장비 수집
    export/markdown.py       AI용 마크다운 생성
  tests/
    wcl_schema/schema.json   공식 GraphQL 스키마 (RPGLogs 공식 SDK, MIT)
frontend/src/
  App.tsx                화면 전체 상태
  components/            CharacterSearch, KillTable, ReferencePicker, ExportPanel
```

## 분석 자료 (2·3단계)

- 순서: 요청 → 읽는 법 → 비교 조건 → **A·B 나란히 비교** → 플레이어별 상세 → 보스 시전 타임라인
- 비교 조건: 전투 시간, DPS/HPS, 분당 전체 시전(APM), 템렙, **블러드 시점**, 주요 외부 버프(마력 주입 등), **물약 시점**, 특성 코드가 같은지
- A·B 나란히 비교 (두 로그일 때)
  - 스킬별: 분당 시전, 초당 피해(치유) = 피해 ÷ 전투 시간이라 전투 길이가 달라도 바로 비교, 차이(B−A), 비중
  - 쿨기 사용 시점: 분당 2회 이하로 쓴 스킬의 횟수·평균 간격·사용 시각
  - 내 버프 가동률: 내가 건 버프만 (힐러 버프 등 외부 버프 제외). 영약·음식·공대 버프는 '상시 버프'에 이름만
  - 장비: 부위별로 같은 아이템인지 (반지·장신구는 칸이 바뀌어도 맞춰 놓는다), 스탯 차이
- 플레이어별 상세: 쿨기형 버프 사용 구간(내 버프 + 블러드·마력 주입 등 + 물약), 사망, 특성 코드·공대 구성, 전체 시전 순서. 로그 하나만 고르면 스킬·버프·장비 표도 여기에 넣는다
- 버프를 건 사람: Buffs 이벤트를 `sourceID`(= 버프를 받은 대상)로 받으면 각 이벤트의 sourceID 가 건 사람이다
- 물약: 이름은 언어마다 달라 버프 아이콘(potion, 영약 flask 제외)으로 찾는다. WCL 의 potionUse 값은 전투 물약을 세지 않아 쓰지 않는다
- 이름: 한국어 로그의 이름 → 영어(중국어 등 다른 언어 로그는 `translate: true` 로 영어 이름을 받는다) → 원문 순. 장비도 같은 아이템이면 한국어 이름
- 보스 시전 타임라인: 같은 시각의 같은 기술은 한 줄로 묶고 횟수를 적는다
- 모든 시각은 전투 시작을 0:00.0 으로 맞춘다. 시전 수는 실제 시전만 센다 (시전 시작, WCL 이 자동으로 만든 시전 제외)
- 이름을 바꾼 캐릭터는 예전 로그에 옛 이름으로 남아 있다. 최근 리포트에서 게임 고유 번호(GUID)를 찾아 매칭한다
- 지난 로그는 바뀌지 않으므로 `data/cache` 에 30일 보관한다. 같은 로그를 다시 만들면 바로 나온다
- A와 B가 같은 전투면 자료에 그 사실을 적고, 보스 시전 타임라인은 한 번만 넣는다

## Warcraft Logs API 참고

- 인증·엔드포인트·스키마는 RPGLogs 공식 SDK [`@rpglogs/api-sdk`](https://www.npmjs.com/package/@rpglogs/api-sdk) 를 기준으로 했다
  - 토큰: `POST https://www.warcraftlogs.com/oauth/token` (HTTP Basic = client_id:client_secret, `grant_type=client_credentials`)
  - GraphQL: `POST https://www.warcraftlogs.com/api/v2/client` (`Authorization: Bearer <token>`)
- `backend/tests/test_queries_schema.py` 가 모든 쿼리를 공식 스키마로 검증한다
- API 에는 이름만으로 캐릭터를 찾는 기능이 없다. 그래서 지역의 모든 서버에 같은 이름을 한 번에(50개 서버씩 묶어) 조회한다. 이름은 끝까지 정확히 입력해야 한다
- 킬 로그 목록은 캐릭터의 `encounterRankings` (랭킹에 오른 킬) 기준이다
- API 사용량은 시간당 포인트로 제한된다. 화면 상단에 현재 사용량이 보인다
