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
    assert b["bossCasts"] == [{"t": 10_000, "id": 900001, "source": "보스", "sourceGameId": 3}]
    assert b["deaths"] == [{"t": 90_000, "abilities": [{"id": 900001, "name": "보스 일격", "total": 5000}]}]
    assert b["buffs"][1]["bands"] == [(5000, 20000), (60000, 75000)]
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
    assert "- 1:30.0: 보스 일격 5,000" in md
    assert "0:02.0,안광,198013" in md
    assert "0:10.0,보스,보스 일격,900001" in md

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
    assert "0:01.0,보스,보스 일격,900001" in md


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
