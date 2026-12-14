import pytest

from app.services.fight_mates import fight_mates
from app.wcl.client import WclError

pytestmark = pytest.mark.anyio


async def test_same_class_and_spec_only(make_client):
    r = await fight_mates(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라")
    assert r["me"]["spec"] == "Havoc"
    # 사냥꾼(다른 직업), 탱커악사(다른 특성), 나 자신은 빠진다. 22번은 아이콘에서 특성을 읽는다
    assert [m["name"] for m in r["mates"]] == ["같은특성", "명단에만"]
    top = r["mates"][0]
    assert top["amount"] == 20_000.0  # 2,400,000 / 120초
    assert top["itemLevel"] == 330
    assert top["url"].endswith("#fight=6&source=20")
    assert r["mates"][1]["itemLevel"] == 322  # friendlyItemLevels 가 0이면 표의 템렙


async def test_hps_uses_healing_table(make_client):
    r = await fight_mates(make_client(), "AbCdEf123456", 6, "민트포도팩", "아즈샤라", metric="hps")
    assert r["mates"][0]["amount"] == 100.0  # 12,000 / 120초


async def test_renamed_me_found_by_game_id(make_client):
    r = await fight_mates(make_client(), "AbCdEf123456", 6, "새이름", "아즈샤라", character_id=9007)
    assert r["me"]["actorId"] == 15
    assert len(r["mates"]) == 2


async def test_unknown_character(make_client):
    with pytest.raises(WclError):
        await fight_mates(make_client(), "AbCdEf123456", 6, "없는사람", "아즈샤라")
