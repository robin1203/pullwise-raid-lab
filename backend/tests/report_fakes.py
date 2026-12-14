"""2단계 테스트용 리포트 응답. 형태는 실제 Warcraft Logs 응답(2026-12 확인)을 줄인 것."""

FIGHT_START = 100_000

OVERVIEW = {
    "reportData": {"report": {
        "code": "AbCdEf123456", "title": "Test Raid", "startTime": 1_790_000_000_000,
        "region": {"compactName": "KR"},
        "masterData": {
            "lang": "kr",
            "abilities": [
                {"gameID": 1, "name": "Melee", "type": "1"},
                {"gameID": 198013, "name": "안광", "type": "2"},
                {"gameID": 188499, "name": "칼춤", "type": "1"},
                {"gameID": 900001, "name": "보스 일격", "type": "1"},
            ],
            "actors": [
                {"id": 15, "name": "민트포도팩", "server": "아즈샤라", "type": "Player", "subType": "DemonHunter", "petOwner": None, "gameID": 1},
                {"id": 16, "name": "민트포도팩", "server": "하이잘", "type": "Player", "subType": "Hunter", "petOwner": None, "gameID": 2},
                {"id": 67, "name": "보스", "server": None, "type": "NPC", "subType": "Boss", "petOwner": None, "gameID": 3},
                {"id": 70, "name": "졸개", "server": None, "type": "NPC", "subType": "NPC", "petOwner": None, "gameID": 4},
            ],
        },
        "fights": [{
            "id": 6, "name": "테스트 보스", "encounterID": 3470, "difficulty": 5, "kill": True,
            "startTime": FIGHT_START, "endTime": FIGHT_START + 120_000, "averageItemLevel": 326.8,
            "size": 20, "bossPercentage": 0.02, "keystoneLevel": None, "keystoneAffixes": None,
            "keystoneTime": None, "friendlyPlayers": [15, 16], "friendlySpecs": ["Havoc", "Holy"],
        }],
    }}
}

PLAYER = {
    "reportData": {"report": {
        "fights": [{"talentImportCode": "CEkAAAA"}],
        "damage": {"data": {"entries": [
            {"name": "칼춤", "guid": 188499, "total": 3000, "hitCount": 10, "tickCount": 0},
            {"name": "맹독송곳니", "guid": 1291718, "total": 1000, "composite": True, "hitCount": 0, "tickCount": 5},
            {"name": "전투검술", "guid": 444810, "total": 0, "hitCount": 0, "tickCount": 0},
        ]}},
        "healing": {"data": {"entries": [{"name": "생명석", "guid": 6262, "total": 500, "overheal": 10}]}},
        "buffs": {"data": {"auras": [
            {"name": "탈태", "guid": 162264, "totalUptime": 30_000, "totalUses": 2,
             "bands": [{"startTime": FIGHT_START + 5_000, "endTime": FIGHT_START + 20_000},
                       {"startTime": FIGHT_START + 60_000, "endTime": FIGHT_START + 75_000}]},
            {"name": "야생의 징표", "guid": 1126, "totalUptime": 120_000, "totalUses": 1,
             "abilityIcon": "spell_nature_regeneration.jpg",
             "bands": [{"startTime": FIGHT_START, "endTime": FIGHT_START + 120_000}]},
            {"name": "무너진 태양의 영약", "guid": 1235111, "totalUptime": 120_000, "totalUses": 1,
             "abilityIcon": "inv_12_profession_alchemy_flask_sindoreipotion_red--.jpg",
             "bands": [{"startTime": FIGHT_START, "endTime": FIGHT_START + 120_000}]},
            {"name": "피의 욕망", "guid": 2825, "totalUptime": 40_000, "totalUses": 1,
             "abilityIcon": "spell_nature_bloodlust.jpg",
             "bands": [{"startTime": FIGHT_START + 7_000, "endTime": FIGHT_START + 47_000}]},
            {"name": "무모함의 물약", "guid": 1236994, "totalUptime": 50_000, "totalUses": 2,
             "abilityIcon": "inv_12_profession_alchemy_voidpotion_red.jpg",
             "bands": [{"startTime": FIGHT_START, "endTime": FIGHT_START + 20_000},
                       {"startTime": FIGHT_START + 90_000, "endTime": FIGHT_START + 120_000}]},
            {"name": "소생", "guid": 139, "totalUptime": 30_000, "totalUses": 3,
             "abilityIcon": "spell_holy_renew.jpg",
             "bands": [{"startTime": FIGHT_START + 30_000, "endTime": FIGHT_START + 60_000}]},
        ]}},
        "deaths": {"data": {"entries": [
            {"name": "민트포도팩", "id": 15, "timestamp": FIGHT_START + 90_000,
             "damage": {"abilities": [{"guid": 900001, "name": "보스 일격", "total": 5000}]}},
            {"name": "다른사람", "id": 28, "timestamp": FIGHT_START + 50_000, "damage": {"abilities": []}},
        ]}},
        "players": {"data": {"playerDetails": {
            "dps": [{"name": "민트포도팩", "id": 15, "specs": [{"spec": "Havoc"}], "minItemLevel": 327,
                     "maxItemLevel": 327, "potionUse": 2, "healthstoneUse": 1,
                     "combatantInfo": {"stats": {"Agility": {"min": 2467, "max": 2467}},
                                       "gear": [{"id": 271537, "slot": 0, "name": "투구", "itemLevel": 321,
                                                 "permanentEnchantName": "투구 마부"}]}}],
            "healers": [],
        }}},
    }}
}

CASTS = [
    {"timestamp": FIGHT_START + 1_000, "type": "begincast", "sourceID": 15, "abilityGameID": 198013},
    {"timestamp": FIGHT_START + 2_000, "type": "cast", "sourceID": 15, "abilityGameID": 198013},
    {"timestamp": FIGHT_START + 2_100, "type": "cast", "sourceID": 15, "abilityGameID": 393035, "fake": True},
    {"timestamp": FIGHT_START + 3_000, "type": "cast", "sourceID": 15, "abilityGameID": 188499},
    {"timestamp": FIGHT_START + 4_000, "type": "cast", "sourceID": 15, "abilityGameID": 188499},
]
# Buffs 이벤트: sourceID 는 버프를 건 쪽 (15 = 나, 28·30 = 다른 플레이어)
BUFF_EVENTS = [
    {"timestamp": FIGHT_START + 5_000, "type": "applybuff", "sourceID": 15, "targetID": 15, "abilityGameID": 162264},
    {"timestamp": FIGHT_START + 7_000, "type": "applybuff", "sourceID": 30, "targetID": 15, "abilityGameID": 2825},
    {"timestamp": FIGHT_START + 20_000, "type": "removebuff", "sourceID": 15, "targetID": 15, "abilityGameID": 1236994},
    {"timestamp": FIGHT_START + 30_000, "type": "applybuff", "sourceID": 28, "targetID": 15, "abilityGameID": 139},
]
ENEMY_CASTS = [
    {"timestamp": FIGHT_START + 10_000, "type": "cast", "sourceID": 67, "abilityGameID": 900001},
    {"timestamp": FIGHT_START + 10_020, "type": "cast", "sourceID": 67, "abilityGameID": 900001},
    {"timestamp": FIGHT_START + 10_040, "type": "cast", "sourceID": 67, "abilityGameID": 900001},
    {"timestamp": FIGHT_START + 11_000, "type": "cast", "sourceID": 70, "abilityGameID": 900002},
]


ROSTER_ACTORS = [
    {"id": 15, "name": "민트포도팩", "server": "아즈샤라", "subType": "DemonHunter", "gameID": 1},
    {"id": 16, "name": "사냥꾼", "server": "하이잘", "subType": "Hunter", "gameID": 2},
    {"id": 20, "name": "같은특성", "server": "듀로탄", "subType": "DemonHunter", "gameID": 5},
    {"id": 21, "name": "탱커악사", "server": "아즈샤라", "subType": "DemonHunter", "gameID": 6},
    {"id": 22, "name": "명단에만", "server": "아즈샤라", "subType": "DemonHunter", "gameID": 7},
]


def roster(data_type: str):
    totals = {15: 1_200_000, 16: 900_000, 20: 2_400_000, 21: 600_000} if data_type == "DamageDone" else {20: 12_000}
    icons = {15: "DemonHunter-Havoc", 16: "Hunter-BeastMastery", 20: "DemonHunter-Havoc",
             21: "DemonHunter-Vengeance", 22: "DemonHunter-Havoc"}
    return {"reportData": {"report": {
        "masterData": {"actors": ROSTER_ACTORS},
        "fights": [{"id": 6, "encounterID": 3470, "startTime": FIGHT_START, "endTime": FIGHT_START + 120_000,
                    # 22번은 friendlySpecs 가 비어 있어 표의 아이콘에서 특성을 읽어야 한다
                    "friendlyPlayers": [15, 16, 20, 21, 22],
                    "friendlySpecs": ["Havoc", "BeastMastery", "Havoc", "Vengeance", None],
                    "friendlyItemLevels": [327, 325, 330, 320, 0]}],
        "totals": {"data": {"entries": [
            {"id": k, "name": "", "icon": icons[k], "total": t, "itemLevel": 321} for k, t in totals.items()
        ] + ([{"id": 22, "icon": icons[22], "total": 0, "itemLevel": 322}] if data_type == "DamageDone" else [])}},
    }}}


def answer_report(op: str, v: dict):
    if op == "ReportOverview":
        return OVERVIEW
    if op == "ReportFightRoster":
        return roster(v["dataType"])
    if op == "ReportPlayer":
        assert v["actorId"] == 15
        return PLAYER
    if op == "ReportEvents":
        if v.get("dataType") == "Buffs":
            assert v.get("sourceId") == 15
            return {"reportData": {"report": {"events": {"data": BUFF_EVENTS, "nextPageTimestamp": None}}}}
        events = CASTS if v.get("sourceId") == 15 else ENEMY_CASTS
        # 두 페이지로 나눠 페이지 넘김을 시험한다
        half = len(events) // 2
        if v["start"] == FIGHT_START:
            page, nxt = events[:half], events[half]["timestamp"]
        else:
            page, nxt = [e for e in events if e["timestamp"] >= v["start"]], None
        return {"reportData": {"report": {"events": {"data": page, "nextPageTimestamp": nxt}}}}
    return None


RECENT = {"characterData": {"character": {"recentReports": {"data": [{"code": "NewReport0001"}]}}}}
NEW_REPORT_PLAYERS = {"reportData": {"report": {"masterData": {"actors": [
    {"id": 3, "name": "새이름", "server": "아즈샤라", "gameID": 1},
]}}}}


def answer_rename(op: str, v: dict):
    if op == "CharacterRecentReports":
        return RECENT
    if op == "ReportPlayers":
        return NEW_REPORT_PLAYERS
    return None


ENGLISH = {"reportData": {"report": {
    "masterData": {"abilities": [{"gameID": 198013, "name": "Eye Beam"}, {"gameID": 32182, "name": "Heroism"}]},
    "players": {"data": {"playerDetails": {"dps": [{"id": 15, "combatantInfo": {"gear": [
        {"id": 271537, "slot": 0, "name": "Relentless Stare", "permanentEnchantName": "Enchant Helm"}]}}]}}},
}}}


def answer_english(op: str, v: dict):
    if op == "ReportEnglishNames":
        return ENGLISH
    return None
