import pytest
from fastapi.testclient import TestClient

from app import main
from app.export.markdown import fmt_time, render, safe_filename
from app.services.report_log import find_player, load_log
from tests.report_fakes import OVERVIEW

pytestmark = pytest.mark.anyio


async def test_load_log_normalizes(make_client):
    b = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    assert b["player"]["spec"] == "Havoc"
    assert b["player"]["talentImportCode"] == "CEkAAAA"
    assert b["fight"]["durationMs"] == 120_000
    # begincast 와 fake 시전은 빼고, 두 페이지를 이어 붙인다
    assert [(c["t"], c["id"]) for c in b["casts"]] == [(2000, 198013), (3000, 188499), (4000, 188499)]
    # 보스로 분류된 적의 시전만
    assert b["bossCasts"][0] == {"t": 10_000, "id": 900001, "source": "보스", "sourceGameId": 3}
    assert len(b["bossCasts"]) == 3
    assert b["deaths"] == [{"t": 90_000, "abilities": [{"id": 900001, "name": "보스 일격", "total": 5000}]}]
    buffs = {a["id"]: a for a in b["buffs"]}
    assert buffs[162264]["bands"] == [(5000, 20000), (60000, 75000)]
    # 건 사람: 나(15) → self, 다른 플레이어 → external, 이벤트 없음(전투 전부터 유지) → unknown
    assert buffs[162264]["origin"] == "self" and buffs[1236994]["origin"] == "self"
    assert buffs[2825]["origin"] == "external" and buffs[139]["origin"] == "external"
    assert buffs[1126]["origin"] == "unknown"
    assert "potionUse" not in b["player"]
    assert b["player"]["gear"][0]["id"] == 271537
    assert b["abilityNamesEn"] == {}  # 한국어 로그는 영어 이름을 받지 않는다
    # 마스터 데이터에 없는 스킬 이름은 표에서 채운다
    assert b["abilityNames"][1291718] == "맹독송곳니"


def test_find_player_by_server():
    actors = OVERVIEW["reportData"]["report"]["masterData"]["actors"]
    assert find_player(actors, "민트포도팩", "하이잘")["id"] == 16
    assert find_player(actors, "민트포도팩", "아즈 샤라")["id"] == 15


async def test_render_sections(make_client):
    b = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    logs = [{"role": "A", "meta": {"amount": 33.3, "rankPercent": 62.2}, "bundle": b}]
    md = render(logs, "dps")
    assert "# Pullwise 분석 자료: 테스트 보스 (신화)" in md
    assert "| DPS | 33 |" in md
    assert "| 칼춤 | 188499 | 2 | 1.00 | 3,000 | 75.0% | - | - |" in md
    assert "전투검술" not in md  # 값이 없는 행은 뺀다
    assert "- 탈태 (162264): 0:05.0~0:20.0, 1:00.0~1:15.0" in md
    assert "야생의 징표 (1126)" not in md  # 상시 버프는 쿨기 구간에서 뺀다
    assert "- 상시 버프: 야생의 징표, 무너진 태양의 영약" in md
    assert "소생" not in md  # 주요하지 않은 외부 버프는 뺀다
    assert "- 피의 욕망 (2825) [외부]: 0:07.0~0:47.0" in md
    assert "| 블러드 (공대 조건) | 0:07.0 피의 욕망 |" in md
    assert "| 물약 | 0:00.0(전투 전), 1:30.0 |" in md  # 영약(flask)은 물약이 아니다
    assert "| 분당 전체 시전 (APM) | 1.5 |" in md
    assert "| 칼춤 | 188499 | 2 | 0:01.0 | 0:03.0, 0:04.0 |" in md  # 쿨기 사용 시점 (분당 2회 이하)
    assert "- 1:30.0: 보스 일격 5,000" in md
    assert "0:02.0,안광,198013" in md
    # 같은 시각의 같은 보스 시전은 한 줄로 묶는다
    assert "0:10.0,보스,보스 일격,900001,3" in md

    only = render(logs, "dps", ["skills"])
    assert "### 스킬별 요약" in only and "### 전체 시전 순서" not in only and "보스 시전" not in only


async def test_korean_names_used_for_english_log(make_client):
    a = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    b = {**a, "report": {**a["report"], "lang": "en"}, "abilityNames": {198013: "Eye Beam", 188499: "Blade Dance"}}
    md = render([{"role": "A", "meta": {}, "bundle": a}, {"role": "B", "meta": {}, "bundle": b}], "dps")
    assert "Eye Beam" not in md and "Blade Dance" not in md


async def test_korean_npc_names_for_boss_casts(make_client):
    a = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    b = {**a, "report": {**a["report"], "lang": "cn", "code": "OtherReport01"}, "npcNames": {3: "首领"},
         "bossCasts": [{"t": 1000, "id": 900001, "source": "首领", "sourceGameId": 3}]}
    md = render([{"role": "A", "meta": {}, "bundle": a}, {"role": "B", "meta": {}, "bundle": b}], "dps", ["boss"])
    assert "首领" not in md
    assert "0:01.0,보스,보스 일격,900001,1" in md


def test_helpers():
    assert fmt_time(0) == "0:00.0"
    assert fmt_time(61_234) == "1:01.2"
    assert safe_filename('a/b:c "d" e') == "a_b_c_d_e"


def test_export_endpoint(make_client):
    with TestClient(main.app) as client:
        main.app.dependency_overrides[main.get_wcl] = lambda: make_client()
        resp = client.post("/api/export", json={
            "logs": [{"role": "A", "reportCode": "AbCdEf123456", "fightId": 6, "name": "민트포도팩", "server": "아즈샤라"}],
            "metric": "dps", "sections": ["skills"],
        })
        bad = client.post("/api/export", json={"logs": [{"role": "A", "reportCode": "../x", "fightId": 6, "name": "a"}]})
        main.app.dependency_overrides.clear()
    body = resp.json()
    assert resp.status_code == 200, body
    assert body["filename"] == "pullwise_boss3470_A-AbCdEf12-6.md"
    assert body["chars"] == len(body["markdown"])
    assert bad.status_code == 422


async def test_renamed_character_found_by_game_id(make_client):
    # 리포트에는 예전 이름 '민트포도팩'(gameID 1)으로, 최근 리포트에는 '새이름'(gameID 1)으로 있다
    b = await load_log(make_client(), "AbCdEf123456", 6, "새이름", "아즈샤라", character_id=9007)
    assert b["player"]["name"] == "새이름"
    assert b["player"]["nameInReport"] == "민트포도팩"
    md = render([{"role": "A", "meta": {}, "bundle": b}], "dps", ["skills"])
    assert "새이름-아즈샤라 (로그 속 예전 이름: 민트포도팩)" in md


async def test_missing_character_error(make_client):
    from app.wcl.client import WclError

    with pytest.raises(WclError, match="찾지 못했습니다"):
        await load_log(make_client(), "AbCdEf123456", 6, "없는사람", None)


async def test_same_fight_note_and_single_boss_timeline(make_client):
    a = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    md = render([{"role": "A", "meta": {}, "bundle": a}, {"role": "B", "meta": {}, "bundle": a}], "dps", ["boss"])
    assert "**같은 전투(같은 풀)**" in md
    assert md.count("의 보스 시전") == 1 and "A·B 공통 전투의 보스 시전" in md



async def test_comparison_tables(make_client):
    a = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    b = {
        **a,
        "report": {**a["report"], "code": "OtherReport01", "lang": "en"},
        "fight": {**a["fight"], "durationMs": 60_000},
        "player": {**a["player"], "talentImportCode": "OTHER", "stats": {"Agility": 2500}},
    }
    md = render([{"role": "A", "meta": {}, "bundle": a}, {"role": "B", "meta": {}, "bundle": b}], "dps")
    assert "## A·B 나란히 비교" in md
    # 초당 피해: A 3,000/120초 = 25, B 3,000/60초 = 50
    assert "| 칼춤 | 188499 | 1.00 | 2.00 | 25 | 50 | +25 | 75.0% | 75.0% |" in md
    assert "| **합계** | - | 1.5 | 3.0 | 33 | 67 | +33 | 100% | 100% |" in md
    assert "| 칼춤 | 188499 | 2 | 2 | 0:01.0 | 0:01.0 | 0:03.0, 0:04.0 | 0:03.0, 0:04.0 |" in md
    assert "| 탈태 | 162264 | 25.0% | 50.0% | +25.0%p | 2 | 2 |" in md
    assert "| 머리 | 투구 (321, 투구 마부) | 투구 (321, 투구 마부) | 같음 |" in md
    assert "| Agility | 2,467 | 2,500 | +33 |" in md
    assert "| 특성 (가져오기 코드) | 기준 | A와 다름 |" in md
    # 나란히 비교가 있으면 플레이어별 스킬·장비 표는 다시 넣지 않는다
    assert "### 스킬별 요약" not in md and "| 부위 | 아이템 |" not in md


async def test_english_names_for_other_language_log(make_client, monkeypatch):
    from tests.report_fakes import OVERVIEW as ov

    monkeypatch.setitem(ov["reportData"]["report"]["masterData"], "lang", "cn")
    cn = await load_log(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    assert cn["abilityNamesEn"][198013] == "Eye Beam"
    assert cn["player"]["gear"][0]["nameEn"] == "Relentless Stare"
    assert cn["player"]["gear"][0]["enchant"] == "Enchant Helm"
    md = render([{"role": "A", "meta": {}, "bundle": cn}], "dps", ["casts", "gear"])
    assert "0:02.0,Eye Beam,198013" in md
    assert "| 머리 | Relentless Stare | 271537 |" in md



def test_align_ring_and_trinket_slots():
    from app.export.markdown import _align_pairs

    a = {12: {"id": 1}, 13: {"id": 2}, 10: {"id": 7}}
    b = {12: {"id": 2}, 13: {"id": 3}, 10: {"id": 8}}
    assert _align_pairs(a, b) == {12: {"id": 3}, 13: {"id": 2}, 10: {"id": 8}}
    # 이미 같은 칸에 같은 아이템이 있으면 그대로 둔다
    assert _align_pairs(a, {12: {"id": 1}, 13: {"id": 9}}) == {12: {"id": 1}, 13: {"id": 9}}
