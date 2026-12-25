# pullwise-raid-lab

월드 오브 워크래프트 레이드·쐐기 로그(Warcraft Logs)에서 **내 로그**와 **비슷한 조건의 참고 로그**를 골라,
자신이 쓰는 AI 채팅에 넣을 분석 자료로 내려받는 도구입니다. 비교와 판단은 AI에 맡깁니다.

## 쓰는 법

1. https://robin1203.github.io/pullwise-raid-lab/ 를 연다
2. **Warcraft Logs로 로그인** → Warcraft Logs 화면에서 허용을 누르면 돌아온다
   (Warcraft Logs 계정은 warcraftlogs.com 에서 무료로 만들 수 있다. 따로 API 키를 만들 필요는 없다)
3. 캐릭터명을 넣고 내 킬 → 비교 대상 → **분석 자료 만들기** → 내려받은 `.md` 를 ChatGPT·Claude 등에 붙여 넣는다

서버는 없습니다. 브라우저가 Warcraft Logs API 를 직접 부르고, 로그인 토큰과 받은 로그는 그 브라우저에만 저장됩니다
(토큰·즐겨찾기는 localStorage, 로그 캐시는 IndexedDB). 오른쪽 위 **로그아웃**을 누르면 토큰을 지웁니다.

## 흐름

1. 지역·점수 기준(DPS/HPS)·콘텐츠(레이드 또는 쐐기)·난이도·보스를 고른다
2. **A 내 캐릭터**: 입력칸을 누르면 즐겨찾기(☆), Warcraft Logs 에 '내 캐릭터'로 등록(claim)한 캐릭터, 최근 고른 캐릭터가 먼저 뜨고,
   이름 일부만 쳐도 그중에서 바로 걸러 준다. 입력을 멈추면 지역의 모든 서버에서 이름이 정확히 같은 캐릭터도 찾는다 → 킬 로그 하나를 고른다
3. **B 참고 캐릭터**
   - 랭킹에서 고르기: 같은 보스·난이도·직업·특성 랭킹을 *전투 시간·템렙(쐐기 단수)이 내 킬과 비슷한 순*으로 보여 준다.
     첫 열은 로그 점수(색은 WCL 과 같은 구간)이고, 랭킹 순위는 점수에 마우스를 올리면 보인다.
     랭킹 목록에는 점수가 없어 한 명마다 리포트 rankings 를 따로 부르므로(약 2포인트), 표에서 화면에 보이는 행만 불러오고 하루 캐시한다.
     같은 응답으로 그 전투에 증강 기원사가 있었는지도 알 수 있어 '증강' 표시를 붙인다 (추가 요청 없음). 증강이 늘려 준 피해는 WCL 이 받은 사람의 DPS·점수에서 이미 빼므로 참고용이다
     범위는 내 캐릭터의 지역이 기본이고, 체크박스로 여러 지역을 고를 수 있다 (지역마다 랭킹을 받아 합친다)
   - 같은 전투 같은 특성: 내 킬과 같은 풀에 있던, 직업·특성이 같은 플레이어 (조건이 완전히 같음)
   - 캐릭터 직접 검색: 공대원 등 아는 캐릭터의 같은 보스 킬. 내 킬과 같은 전투에 있던 공대원이 후보로 뜬다
4. **분석 자료 만들기**: 넣을 섹션을 고르고 만들면 `.md` 로 내려받거나 전체 복사해서 AI 채팅에 붙여 넣는다

## 단계

| 단계 | 내용 | 상태 |
| --- | --- | --- |
| 1 | Warcraft Logs API 연결, 캐릭터 검색, 킬 로그 목록, 참고 로그 고르기 | 완료 |
| 2 | 선택한 두 로그를 AI용 마크다운으로 내려받기 (스킬별 요약, 버프 가동·쿨기 구간, 사망, 장비·특성, 시전 순서, 보스 시전) | 완료 |
| 3 | AI가 읽기 좋게 A·B를 나란히 정렬한 표 (스킬별 초당 피해, 쿨기 사용 시점, 버프 가동률, 장비·스탯) | 완료 |
| 4 | 운영을 보여 주는 숫자 추가 (시전 공백, 취소한 시전, 쿨기 구간 안의 시전, 보스 페이즈, 약화 효과 가동률) | 완료 |

## 배포 (저장소 관리자용)

GitHub Pages 에 올린다. `main` 에 push 하면 `.github/workflows/pages.yml` 이 테스트 → 빌드 → 배포한다.

처음 한 번:

1. https://www.warcraftlogs.com/api/clients/ → **Create Client**
   - **Public Client 에 체크한다** (브라우저에서 PKCE 로 로그인하는 방식이라 Client Secret 을 쓰지 않는다)
   - Redirect URL: `https://robin1203.github.io/pullwise-raid-lab/` (로컬 개발도 할 거면 `http://localhost:5173/` 도 추가)
2. 저장소 **Settings → Secrets and variables → Actions → Variables** 에 `WCL_CLIENT_ID` = 위 클라이언트의 Client ID
   (Public Client 의 ID 는 비밀값이 아니다. 사이트 코드에 그대로 들어가 브라우저에 보인다)
3. 저장소 **Settings → Pages → Source** 를 **GitHub Actions** 로
4. 무료 요금제에서는 저장소가 public 이어야 Pages 를 쓸 수 있다

## 로컬 개발

필요한 것: Node.js 22 이상.

```bash
cd frontend
cp .env.example .env.local   # VITE_WCL_CLIENT_ID 를 채운다 (.env.local 은 커밋되지 않는다)
npm install
npm run dev                  # http://localhost:5173
npm test                     # 쿼리 공식 스키마 검증 + PKCE·서비스·마크다운 테스트
npm run build                # 타입 검사 + 빌드
```

## 구조

```
frontend/src/
  App.tsx                화면 전체 상태, 로그인
  api.ts                 화면이 쓰는 데이터 함수 (아래 lib 를 묶는다)
  components/            CharacterSearch, KillTable, ReferencePicker, ExportPanel
  lib/wcl/auth.ts        PKCE 로그인, 토큰 보관
  lib/wcl/client.ts      GraphQL 호출, 오류 처리
  lib/wcl/cache.ts       IndexedDB 캐시 (API 사용량 절약)
  lib/wcl/queries.ts     GraphQL 쿼리
  lib/services/          catalog(목록), characters(검색·킬), references(참고 후보·유사도),
                         fightMates(같은 전투 같은 특성), reportLog(시전·피해·버프·사망·장비 수집)
  lib/analysis/          시전 공백·취소·쿨기 구간·페이즈·약화 효과 계산 (화면과 분리된 순수 함수)
  lib/export/            AI용 마크다운 생성
docs/references.md       참고한 자료와 얻은 개념
frontend/tests/
  wcl_schema/schema.json 공식 GraphQL 스키마 (RPGLogs 공식 SDK, MIT)
```

## 분석 자료

- 순서: 요청 → 읽는 법 → 비교 조건 → **한눈에 보는 차이** → **A·B 나란히 비교** → 플레이어별 상세 → 보스 시전 타임라인
- 한눈에 보는 차이: 나란히 비교 표에서 차이가 큰 항목만 숫자로 뽑는다 (전체 DPS·전투 시간·APM, 초당 피해·시전 빈도·내 버프 가동률·약화 효과 가동률·장비 템렙 차이 상위 3개, 시전 공백 비율 3%p 이상·취소 분당 0.5회 이상 차이). 원인 판단은 하지 않고 AI에 맡긴다. 화면에도 같은 내용이 나온다
- 요청 문장: 원인을 공대 조건·장비·운영으로 나누고 차이를 숫자로 어림하게, 패치 기준이 불확실한 효과는 추측하지 말라고, 마지막에 실천할 점 3~5개로 끝내게 했다
- 비교 조건: 전투 시간, DPS/HPS, 분당 전체 시전(APM), 템렙, **블러드 시점**, 주요 외부 버프(마력 주입 등), **물약 시점**, 특성 코드가 같은지
- A·B 나란히 비교 (두 로그일 때)
  - 스킬별: 분당 시전, 초당 피해(치유) = 피해 ÷ 전투 시간이라 전투 길이가 달라도 바로 비교, 차이(B−A), 비중
  - 쿨기 사용 시점: 분당 2회 이하로 쓴 스킬의 횟수·평균 간격·사용 시각
  - 내 버프 가동률: 내가 건 버프만 (힐러 버프 등 외부 버프 제외). 영약·음식·공대 버프는 '상시 버프'에 이름만
  - 장비: 부위별로 같은 아이템인지 (반지·장신구는 칸이 바뀌어도 맞춰 놓는다), 스탯 차이
- 선택 섹션 (모두 기본으로 켜져 있고, 로그가 하나여도 나온다)
  - 보스 페이즈: 이름·시작·길이를 비교 조건에 적고, 쿨기 사용 시각과 긴 공백에 `[P1]` 처럼 붙인다. 페이즈 정보가 없는 전투는 표시 없이 나온다. 이름은 로그 언어와 관계없이 영어로 온다
  - 시전 공백 (추정): 글로벌 쿨다운을 1.5초로 보고 그보다 늦게 시작한 시간만 센다. 같은 ID 버프가 남는 정신 집중, 강화 시전, 사망 시간은 뺀다. 그 밖의 정신 집중은 공백으로 잡힐 수 있다
  - 취소한 시전: 시작했지만 완료되지 않은 시전의 스킬별 횟수. 이동·차단·의도한 취소는 구분하지 못한다
  - 쿨기 구간 안의 시전: 직접 쓴 스킬(분당 1회 이하)과 ID나 이름이 같고 5초 이상인 내 버프마다 스킬 횟수와 순서, 블러드·물약과 겹친 시간. A·B 의 n번째 구간끼리 놓는다
  - 약화 효과: 내가 보스에게 건 것의 보스별 가동률. 소환수가 건 것은 뺀다. 요청이 로그당 하나 더 들고(보스 하나에 약 1포인트), 섹션을 끄면 요청하지 않는다
- 플레이어별 상세: 쿨기형 버프 사용 구간(내 버프 + 블러드·마력 주입 등 + 물약), 사망, 특성 코드·공대 구성, 전체 시전 순서. 로그 하나만 고르면 스킬·버프·장비 표도 여기에 넣는다
- 버프를 건 사람: Buffs 이벤트를 `sourceID`(= 버프를 받은 대상)로 받으면 각 이벤트의 sourceID 가 건 사람이다
- 약화 효과를 건 사람: 적의 Debuffs 표는 필터가 이름과 반대로 `sourceID` 가 걸린 대상, `targetID` 가 건 사람이다. 원본 이벤트로 계산한 시간과 일치함을 확인했다 (2026-12)
- 물약: 이름은 언어마다 달라 버프 아이콘(potion, 영약 flask 제외)으로 찾는다. WCL 의 potionUse 값은 전투 물약을 세지 않아 쓰지 않는다
- 이름: 한국어 로그의 이름 → 영어(중국어 등 다른 언어 로그는 `translate: true` 로 영어 이름을 받는다) → 원문 순. 장비도 같은 아이템이면 한국어 이름
- 보스 시전 타임라인: 같은 시각의 같은 기술은 한 줄로 묶고 횟수를 적는다
- 모든 시각은 전투 시작을 0:00.0 으로 맞춘다. 시전 수는 실제 시전만 센다 (시전 시작, WCL 이 자동으로 만든 시전 제외)
- 이름을 바꾼 캐릭터는 예전 로그에 옛 이름으로 남아 있다. 최근 리포트에서 게임 고유 번호(GUID)를 찾아 매칭한다
- 지난 로그는 바뀌지 않으므로 브라우저(IndexedDB)에 30일 보관한다. 같은 로그를 다시 만들면 바로 나온다
- A와 B가 같은 전투면 자료에 그 사실을 적고, 보스 시전 타임라인은 한 번만 넣는다

## Warcraft Logs API 참고

- 로그인: OAuth 2.0 Authorization Code + PKCE (S256)
  - `https://www.warcraftlogs.com/oauth/authorize` (`client_id`, `code_challenge`, `code_challenge_method=S256`, `state`, `redirect_uri`, `response_type=code`)
  - `POST https://www.warcraftlogs.com/oauth/token` (`grant_type=authorization_code`, `client_id`, `code_verifier`, `code`, `redirect_uri`)
  - GraphQL: `POST https://www.warcraftlogs.com/api/v2/user` (`Authorization: Bearer <token>`). Warcraft Logs 는 이 주소들에 CORS 를 허용한다
- 스키마는 RPGLogs 공식 SDK [`@rpglogs/api-sdk`](https://www.npmjs.com/package/@rpglogs/api-sdk) 의 것을 쓰고, `frontend/tests/queries.test.ts` 가 모든 쿼리를 검증한다
- API 에는 이름만으로 캐릭터를 찾는 기능이 없다. 그래서 지역의 모든 서버에 같은 이름을 한 번에(50개 서버씩 묶어) 조회한다. 이 검색은 이름이 끝까지 정확히 맞아야 하고, 이름 일부 검색은 즐겨찾기·내 캐릭터·최근·같은 전투 명단 안에서만 된다
- 내 캐릭터 목록: `userData.currentUser.characters` (로그인할 때 `view-user-profile` 권한을 받는다)
- 킬 로그 목록은 캐릭터의 `encounterRankings` (랭킹에 오른 킬) 기준이다
- API 사용량은 시간당 포인트로 제한된다. 화면 상단에 현재 사용량이 보인다
