"""테스트용 가짜 Warcraft Logs 서버.

응답 형태는 RPGLogs 공식 SDK 의 테스트 스냅샷(__snapshots__)을 따른다.
"""

import base64
import json
import re

import httpx

TOKEN_URL = "https://wcl.test/oauth/token"
API_URL = "https://wcl.test/api/v2/client"

REGIONS = [
    {"id": 1, "slug": "us", "compactName": "US", "name": "United States"},
    {"id": 3, "slug": "kr", "compactName": "KR", "name": "Korea"},
]
KR_SERVERS = [{"id": 100 + i, "name": f"서버{i}", "slug": f"server-{i}"} for i in range(120)]
CLASSES = [
    {
        "id": 12,
        "name": "Demon Hunter",
        "slug": "DemonHunter",
        "specs": [
            {"id": 1, "name": "Havoc", "slug": "Havoc"},
            {"id": 2, "name": "Vengeance", "slug": "Vengeance"},
        ],
    },
    {
        "id": 3,
        "name": "Hunter",
        "slug": "Hunter",
        "specs": [{"id": 1, "name": "Beast Mastery", "slug": "BeastMastery"}],
    },
]
EXPANSIONS = [{"id": 5, "name": "Old"}, {"id": 7, "name": "New"}]
ZONES = [
    {
        "id": 50,
        "name": "Test Raid",
        "frozen": False,
        "brackets": {"type": "Item Level", "min": 600, "max": 700, "bucket": 5},
        "difficulties": [{"id": 4, "name": "Heroic", "sizes": [20]}, {"id": 5, "name": "Mythic", "sizes": [20]}],
        "encounters": [{"id": 3001, "name": "Boss One"}, {"id": 3002, "name": "Boss Two"}],
        "partitions": [{"id": 1, "name": "Main", "compactName": "M", "default": True}],
    },
    {
        "id": 51,
        "name": "Mythic+ Season",
        "frozen": False,
        "brackets": {"type": "Keystone Level", "min": 2, "max": 30, "bucket": 1},
        "difficulties": [{"id": 10, "name": "Dungeon", "sizes": [5]}],
        "encounters": [{"id": 12001, "name": "Dungeon A"}],
        "partitions": [],
    },
]
# 서버 7, 55, 119 에만 "민트포도팩" 이 있다 (서로 다른 요청 묶음에 걸치도록)
CHARACTERS = {
    "server-7": {"id": 9007, "name": "민트포도팩", "level": 90, "classID": 12, "hidden": False,
                 "server": {"name": "서버7", "slug": "server-7"}},
    "server-55": {"id": 9055, "name": "민트포도팩", "level": 80, "classID": 3, "hidden": False,
                  "server": {"name": "서버55", "slug": "server-55"}},
    "server-119": {"id": 9119, "name": "민트포도팩", "level": 90, "classID": 12, "hidden": False,
                   "server": {"name": "서버119", "slug": "server-119"}},
}


def rank(code, fight, start, duration, amount, bracket, spec="Havoc"):
    return {
        "amount": amount, "bestSpec": spec, "bracketData": bracket, "class": 12,
        "duration": duration, "historicalPercent": 50, "lockedIn": True,
        "rankPercent": 77.5, "report": {"code": code, "fightID": fight, "startTime": start - 1000},
        "spec": spec, "startTime": start, "todayPercent": 60,
    }


def ranking(name, server, duration, bracket, amount, code):
    return {
        "amount": amount, "bracketData": bracket, "class": "DemonHunter", "duration": duration,
        "guild": {"faction": 1, "id": 1, "name": "G"}, "hardModeLevel": 0, "name": name,
        "report": {"code": code, "fightID": 3, "startTime": 1},
        "server": {"id": 1, "name": server, "region": "KR"}, "spec": "Havoc", "startTime": 2,
    }


class FakeWcl:
    def __init__(self, now_ms: float = 2_000_000_000_000):
        self.now_ms = now_ms
        self.token_requests = []
        self.graphql_requests = []
        self.fail_next_with_401 = False
        self.errors = None

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handle)

    def handle(self, request: httpx.Request) -> httpx.Response:
        if str(request.url) == TOKEN_URL:
            self.token_requests.append(request)
            return httpx.Response(200, json={"access_token": f"tok{len(self.token_requests)}",
                                             "token_type": "Bearer", "expires_in": 3600})
        assert str(request.url) == API_URL
        body = json.loads(request.content)
        self.graphql_requests.append((request, body))
        if self.fail_next_with_401:
            self.fail_next_with_401 = False
            return httpx.Response(401, json={"error": "Unauthenticated."})
        if self.errors:
            return httpx.Response(200, json={"data": None, "errors": self.errors})
        return httpx.Response(200, json={"data": self.answer(body["query"], body["variables"])})

    def answer(self, query: str, v: dict):
        op = re.search(r"query (\w+)", query).group(1)
        if op == "Regions":
            return {"worldData": {"regions": REGIONS}}
        if op == "RegionServers":
            page = v["page"]
            servers = KR_SERVERS if v["regionId"] == 3 else []
            data = servers[(page - 1) * 100 : page * 100]
            return {"worldData": {"region": {"servers": {
                "has_more_pages": page * 100 < len(servers), "data": data}}}}
        if op == "Classes":
            return {"gameData": {"classes": CLASSES}}
        if op == "Expansions":
            return {"worldData": {"expansions": EXPANSIONS}}
        if op == "ExpansionZones":
            return {"worldData": {"zones": ZONES if v["expansionId"] == 7 else []}}
        if op == "CharacterSearch":
            out = {}
            for key, val in v.items():
                if key.startswith("s"):
                    out["c" + key[1:]] = CHARACTERS.get(val) if v["name"] == "민트포도팩" else None
            return {"characterData": out}
        if op == "CharacterKills":
            char = dict(CHARACTERS["server-7"])
            day = 86_400_000
            per_encounter = {
                3001: [rank("AAA", 1, self.now_ms - 2 * day, 300_000, 1000, 650),
                       rank("BBB", 5, self.now_ms - 20 * day, 320_000, 900, 640)],
                3002: [rank("CCC", 9, self.now_ms - 1 * day, 400_000, 1100, 655)],
                12001: [rank("DDD", 2, self.now_ms - 3 * day, 1_500_000, 500, 12)],
            }
            for key, val in v.items():
                if re.fullmatch(r"e\d+", key):
                    char[key] = {"ranks": per_encounter.get(val, []), "difficulty": v["difficulty"]}
            return {"characterData": {"character": char}}
        if op == "EncounterCharacterRankings":
            page = v["page"]
            rows = {
                1: [ranking("Top", "Azshara", 250_000, 670, 2000, "R1"),
                    ranking("Close", "Hyjal", 310_000, 651, 1500, "R2")],
                2: [ranking("Slow", "Durotan", 600_000, 640, 800, "R3")],
            }[page]
            return {"worldData": {"encounter": {"id": v["encounterId"], "name": "Boss One",
                    "characterRankings": {"page": page, "hasMorePages": page < 2, "count": len(rows),
                                          "rankings": rows}}}}
        from tests.report_fakes import answer_english, answer_rename, answer_report
        report = answer_report(op, v) or answer_rename(op, v) or answer_english(op, v)
        if report is not None:
            return report
        if op == "RateLimit":
            return {"rateLimitData": {"limitPerHour": 3600, "pointsSpentThisHour": 12.5, "pointsResetIn": 900}}
        raise AssertionError(f"unexpected op {op}")


def basic_auth(request: httpx.Request) -> tuple[str, str]:
    scheme, _, value = request.headers["authorization"].partition(" ")
    assert scheme == "Basic"
    user, _, pw = base64.b64decode(value).decode().partition(":")
    return user, pw
