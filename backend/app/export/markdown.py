"""선택한 로그들을 AI 채팅에 붙여 넣을 마크다운 분석 자료로 만든다."""

import re
from datetime import datetime, timezone, timedelta
from typing import Any

SECTIONS = {
    "skills": "스킬별 요약",
    "cooldowns": "쿨기 사용 시점",
    "buffs": "버프 가동",
    "deaths": "사망",
    "gear": "장비·특성·스탯",
    "casts": "전체 시전 순서",
    "boss": "보스 시전 타임라인",
}
DEFAULT_SECTIONS = list(SECTIONS)

DIFFICULTY = {3: "일반", 4: "영웅", 5: "신화", 10: "쐐기"}
SLOT = {
    0: "머리", 1: "목", 2: "어깨", 3: "속옷", 4: "가슴", 5: "허리", 6: "다리", 7: "발",
    8: "손목", 9: "손", 10: "반지1", 11: "반지2", 12: "장신구1", 13: "장신구2",
    14: "등", 15: "주무기", 16: "보조무기", 17: "원거리", 18: "휘장",
}
KST = timezone(timedelta(hours=9))

# 쿨기형 버프로 보고 사용 구간을 적는 기준: 사용 횟수 이하, 가동률 이하
COOLDOWN_MAX_USES = 20
COOLDOWN_MAX_UPTIME = 0.8
BUFF_ROWS = 40
# 쿨기로 보고 사용 시점 표에 넣는 스킬: 분당 이 횟수 이하로 시전한 스킬
COOLDOWN_MAX_PER_MIN = 2.0
# 전투 내내 유지된 버프(영약·음식·공대 버프)로 보는 가동률
ALWAYS_ON = 0.9

# 블러드 계열과 주요 외부 버프. 이름은 Warcraft Logs gameData.ability 로 확인했다 (2026-12)
LUST_IDS = {
    2825: "Bloodlust", 32182: "Heroism", 80353: "Time Warp", 264667: "Primal Rage",
    390386: "Fury of the Aspects", 466904: "Harrier's Cry", 386540: "Temporal Warp",
    444257: "Thunderous Drums", 381301: "Feral Hide Drums", 230935: "Drums of the Mountain",
    256740: "Drums of the Maelstrom", 309658: "Drums of Deathly Ferocity",
}
MAJOR_EXTERNAL_IDS = {10060: "Power Infusion", 395152: "Ebon Might", 410089: "Prescience"}
KOREAN_LANGS = ("kr", "ko", "kokr", "ko-kr")


def fmt_time(ms: float | None) -> str:
    if ms is None:
        return "-"
    neg = ms < 0
    ms = abs(ms)
    m, s = divmod(ms / 1000, 60)
    return f"{'-' if neg else ''}{int(m)}:{s:04.1f}"


def fmt_num(n: float | None) -> str:
    return "-" if n is None else f"{round(n):,}"


def fmt_pct(x: float | None, digits: int = 1) -> str:
    return "-" if x is None else f"{x:.{digits}f}%"


def fmt_date(ms: float | None) -> str:
    if not ms:
        return "-"
    return datetime.fromtimestamp(ms / 1000, KST).strftime("%Y-%m-%d %H:%M KST")


def _cell(v: Any) -> str:
    return str(v).replace("|", "\\|").replace("\n", " ")


def table(headers: list[str], rows: list[list[Any]]) -> str:
    out = ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"]
    out += ["| " + " | ".join(_cell(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


def csv_block(headers: list[str], rows: list[list[Any]]) -> str:
    def esc(v: Any) -> str:
        s = str(v)
        return f'"{s}"' if any(c in s for c in ',"\n') else s

    lines = [",".join(headers)] + [",".join(esc(c) for c in r) for r in rows]
    return "```csv\n" + "\n".join(lines) + "\n```"


def _int_keys(d: dict[Any, str] | None) -> dict[int, str]:
    return {int(k): v for k, v in (d or {}).items()}


class Names:
    """스킬·NPC·아이템 ID → 이름. 한국어 클라이언트 로그의 이름, 영어 이름, 로그 원문 순으로 쓴다."""

    def __init__(self, bundles: list[dict[str, Any]]):
        self.ko: dict[int, str] = {}
        self.ko_npc: dict[int, str] = {}
        self.ko_item: dict[int, str] = {}
        self.ko_encounter: dict[int, str] = {}
        for b in bundles:
            if (b["report"].get("lang") or "").lower() in KOREAN_LANGS:
                if b["fight"].get("encounterId") and b["fight"].get("name"):
                    self.ko_encounter.setdefault(b["fight"]["encounterId"], b["fight"]["name"])
                for k, v in _int_keys(b["abilityNames"]).items():
                    self.ko.setdefault(k, v)
                for k, v in _int_keys(b.get("npcNames")).items():
                    self.ko_npc.setdefault(k, v)
                for g in b["player"].get("gear") or []:
                    if g.get("id") and g.get("name"):
                        self.ko_item.setdefault(int(g["id"]), g["name"])

    def npc(self, cast: dict[str, Any]) -> str:
        gid = cast.get("sourceGameId")
        return (gid is not None and self.ko_npc.get(int(gid))) or cast.get("source") or "?"

    def get(self, bundle: dict[str, Any], ability_id: int | None, default: str | None = None) -> str:
        if ability_id is None:
            return "?"
        i = int(ability_id)
        en = bundle.get("abilityNamesEn") or {}
        own = bundle["abilityNames"]
        return (
            self.ko.get(i) or en.get(i) or en.get(str(i)) or own.get(i) or own.get(str(i)) or default or str(i)
        )

    def encounter(self, fight: dict[str, Any]) -> str:
        return self.ko_encounter.get(fight.get("encounterId")) or fight.get("name") or "?"

    def item(self, g: dict[str, Any]) -> str:
        return (g.get("id") and self.ko_item.get(int(g["id"]))) or g.get("nameEn") or g.get("name") or "?"


def safe_filename(text: str) -> str:
    return re.sub(r'[\\/:*?"<>|\s]+', "_", text).strip("_")[:120] or "pullwise"


def _seconds(bundle: dict[str, Any]) -> float:
    return (bundle["fight"]["durationMs"] or 0) / 1000


def _minutes(bundle: dict[str, Any]) -> float:
    return _seconds(bundle) / 60 or 1


def _amount_rows(bundle: dict[str, Any], metric: str) -> list[dict[str, Any]]:
    return bundle["healing"] if metric == "hps" else bundle["damage"]


def _dps(bundle: dict[str, Any], metric: str) -> float | None:
    secs = _seconds(bundle)
    if not secs:
        return None
    return sum(r["total"] for r in _amount_rows(bundle, metric)) / secs


def _signed(n: float | None, digits: int = 0, suffix: str = "") -> str:
    if n is None:
        return "-"
    return f"{n:+,.{digits}f}{suffix}"


def _cast_times(bundle: dict[str, Any]) -> dict[int, list[float]]:
    out: dict[int, list[float]] = {}
    for c in bundle["casts"]:
        out.setdefault(c["id"], []).append(c["t"])
    return out


def is_potion(buff: dict[str, Any]) -> bool:
    """전투 물약 버프인지. 스킬 이름은 언어마다 달라 아이콘 파일 이름으로 본다 (영약 'flask' 는 뺀다)."""
    icon = (buff.get("icon") or "").lower()
    return "potion" in icon and "flask" not in icon


def potion_times(bundle: dict[str, Any]) -> list[float]:
    return sorted(s for a in bundle["buffs"] if is_potion(a) for s, _ in a["bands"])


def _time_with_prepull(t: float) -> str:
    return f"{fmt_time(t)}(전투 전)" if t <= 0 else fmt_time(t)


def _buff_times(bundle: dict[str, Any], ids: dict[int, str], names: "Names") -> list[str]:
    out = []
    for a in bundle["buffs"]:
        if a["id"] in ids:
            label = names.get(bundle, a["id"], ids[a["id"]])
            out += [(s, f"{_time_with_prepull(s)} {label}") for s, _ in a["bands"]]
    return [text for _, text in sorted(out)]


def _uptime(bundle: dict[str, Any], buff: dict[str, Any]) -> float:
    return buff["uptimeMs"] / (bundle["fight"]["durationMs"] or 1)


def _always_on(bundle: dict[str, Any], names: "Names") -> list[str]:
    """전투 내내 유지된, 내가 건 것이 아닌 버프 (영약·음식·공대 버프 등)."""
    return [
        names.get(bundle, a["id"])
        for a in bundle["buffs"]
        if a.get("origin") != "self" and _uptime(bundle, a) >= ALWAYS_ON
    ]


def render(
    logs: list[dict[str, Any]],
    metric: str = "dps",
    sections: list[str] | None = None,
) -> str:
    """logs: [{"role": "A", "meta": {...선택 정보}, "bundle": load_log() 결과}, ...]"""
    sections = [s for s in (sections or DEFAULT_SECTIONS) if s in SECTIONS]
    names = Names([l["bundle"] for l in logs])
    metric_label = metric.upper()
    amount_label = "치유" if metric == "hps" else "피해"
    first = logs[0]["bundle"]["fight"]
    compare = len(logs) > 1
    same_fight = compare and len({(l["bundle"]["report"]["code"], l["bundle"]["fight"]["id"]) for l in logs}) == 1

    out: list[str] = []
    out.append(f"# Pullwise 분석 자료: {names.encounter(first)} ({DIFFICULTY.get(first.get('difficulty'), first.get('difficulty'))})")
    roles = " · ".join(
        f"**{l['role']}** = {'내 캐릭터' if l['role'] == 'A' else '비교 대상'}" for l in logs
    )
    out.append(f"{roles}. 모든 시각은 각 전투 시작을 0:00.0 으로 맞춘 값입니다.")

    out.append("\n## 요청\n")
    out.append("(예시 문장입니다. 원하는 질문으로 고쳐 쓰세요.)\n")
    if compare:
        out.append(
            f"A와 B의 로그를 비교해서 A의 {metric_label}가 B보다 낮은 원인을 찾아 주세요. "
            f"'A·B 나란히 비교'의 스킬별 초당 {amount_label} 차이, 쿨기 사용 시점, 버프 가동률, 장비·스탯 차이를 근거로 들어 주세요. "
            "블러드 시점이나 공대 구성처럼 A가 바꿀 수 없는 공대 조건 차이는 따로 구분하고, "
            "A가 다음 전투에서 바꿀 점을 우선순위대로 알려 주세요."
        )
    else:
        out.append(
            f"이 로그를 보고 {metric_label}를 올리려면 무엇을 바꿔야 하는지, "
            "시전 순서와 쿨기 사용 시점, 버프 가동률을 근거로 알려 주세요."
        )

    out.append("\n## 읽는 법\n")
    out.append(
        "- 스킬명은 한국어 클라이언트 로그에 나온 이름을 우선 쓰고, 없으면 영어 이름(중국어 등 다른 언어 로그), 그다음 로그 원문 이름입니다. "
        "ID는 스킬 ID입니다 (https://www.wowhead.com/ko/spell=ID).\n"
        "- 시전 수는 실제 시전(cast)만 셉니다. 시전 시작(begincast)과 Warcraft Logs가 자동으로 만든 시전은 뺐습니다.\n"
        f"- {amount_label}는 소환수를 포함한 합계입니다. 초당 {amount_label}는 그 스킬의 {amount_label} ÷ 전투 시간(초)이라 전투 길이가 달라도 바로 비교할 수 있습니다. "
        f"비중은 그 캐릭터 전체 {amount_label} 대비입니다.\n"
        "- 버프는 건 사람으로 나눴습니다. '내 버프'는 내가(소환수 포함) 건 버프입니다. 다른 플레이어가 건 버프는 "
        "블러드 계열·마력 주입 같은 주요 외부 버프만 적고, 힐러의 지속 치유 같은 나머지는 뺐습니다. "
        "전투 내내 유지된 영약·음식·공대 버프는 '상시 버프'에 이름만 적었습니다.\n"
        "- 물약은 버프 기록으로 셉니다. 0:00.0(전투 전)은 전투 시작 전에 먹은 물약입니다."
    )

    out.append("\n## 비교 조건\n")
    out.append(_conditions(logs, metric, names))
    if same_fight:
        out.append(
            "\nA와 B는 **같은 전투(같은 풀)**에 함께 있었습니다. 전투 시간, 보스 패턴, 공대 버프·구성이 같으므로 "
            "차이는 대부분 개인의 운영(시전 순서, 쿨기 시점, 장비·특성)에서 나옵니다."
        )

    if compare:
        out.append(_comparison(logs, names, metric, sections))

    for log in logs:
        out.append(_player_section(log, names, metric, sections, compare))

    if "boss" in sections:
        out.append("\n## 전투 맥락: 보스 시전 타임라인\n")
        out.append("보스로 분류된 적의 시전(cast)만 적었습니다. 같은 시각(0.1초)에 같은 기술을 여러 번 시전하면 한 줄로 묶고 횟수를 적었습니다.\n")
        for log in logs[:1] if same_fight else logs:
            b = log["bundle"]
            title = "A·B 공통 전투" if same_fight else f"{log['role']} 전투"
            out.append(f"\n### {title}의 보스 시전\n")
            rows = _collapse_boss_casts(b, names)
            out.append(csv_block(["시간", "시전자", "스킬", "ID", "횟수"], rows) if rows else "보스 시전 기록이 없습니다.")

    return "\n".join(out).strip() + "\n"


def _collapse_boss_casts(bundle: dict[str, Any], names: Names) -> list[list[Any]]:
    grouped: dict[tuple[str, Any, Any], list[Any]] = {}
    for c in bundle["bossCasts"]:
        key = (fmt_time(c["t"]), c.get("sourceGameId") or c.get("source"), c["id"])
        if key in grouped:
            grouped[key][4] += 1
        else:
            grouped[key] = [key[0], names.npc(c), names.get(bundle, c["id"]), c["id"], 1]
    return list(grouped.values())


def _conditions(logs: list[dict[str, Any]], metric: str, names: Names) -> str:
    headers = ["항목"] + [f"{l['role']}" for l in logs]

    def row(label: str, fn) -> list[Any]:
        return [label] + [fn(l["meta"], l["bundle"]) for l in logs]

    def amount(meta, b):
        given = meta.get("amount")
        return fmt_num(given if given else _dps(b, metric))

    rows = [
        row("캐릭터", lambda m, b: f"{b['player']['name']}-{b['player'].get('server') or '?'}"
            + (f" (로그 속 예전 이름: {b['player']['nameInReport']})" if b["player"].get("nameInReport") else "")),
        row("지역", lambda m, b: b["report"].get("region") or "-"),
        row("직업 · 특성", lambda m, b: f"{b['player'].get('class') or '-'} · {b['player'].get('spec') or '-'}"),
        row("보스/던전", lambda m, b: names.encounter(b["fight"])),
        row("난이도", lambda m, b: DIFFICULTY.get(b["fight"].get("difficulty"), b["fight"].get("difficulty"))),
    ]
    if any(l["bundle"]["fight"].get("keystoneLevel") for l in logs):
        rows.append(row("쐐기 단수", lambda m, b: b["fight"].get("keystoneLevel") or "-"))
    rows += [
        row("결과", lambda m, b: "킬" if b["fight"].get("kill") else "실패"),
        row("전투 시간", lambda m, b: fmt_time(b["fight"]["durationMs"])),
        row(metric.upper(), amount),
        row("점수 (WCL 백분위)", lambda m, b: "-" if m.get("rankPercent") is None else f"{m['rankPercent']:.0f}"),
        row("분당 전체 시전 (APM)", lambda m, b: f"{len(b['casts']) / _minutes(b):.1f}"),
        row("캐릭터 템렙", lambda m, b: b["player"].get("itemLevel") or "-"),
        row("공대 평균 템렙", lambda m, b: "-" if b["fight"].get("averageItemLevel") is None else f"{b['fight']['averageItemLevel']:.1f}"),
        row("인원", lambda m, b: b["fight"].get("size") or "-"),
        row("블러드 (공대 조건)", lambda m, b: ", ".join(_buff_times(b, LUST_IDS, names)) or "없음"),
        row("주요 외부 버프", lambda m, b: ", ".join(_buff_times(b, MAJOR_EXTERNAL_IDS, names)) or "없음"),
        row("물약", lambda m, b: ", ".join(_time_with_prepull(t) for t in potion_times(b)) or "없음"),
        row("사망 횟수", lambda m, b: len(b["deaths"])),
    ]
    if len(logs) > 1:
        base = logs[0]["bundle"]["player"].get("talentImportCode")
        rows.append(
            row("특성 (가져오기 코드)", lambda m, b: "기준" if b is logs[0]["bundle"] else (
                "-" if not base or not b["player"].get("talentImportCode")
                else "A와 같음" if b["player"]["talentImportCode"] == base else "A와 다름"))
        )
    rows += [
        row("전투 날짜", lambda m, b: fmt_date(b["fight"].get("absoluteStart"))),
        row("로그 언어", lambda m, b: b["report"].get("lang") or "-"),
        row("원본", lambda m, b: b["report"]["url"]),
    ]
    return table(headers, rows)


def _comparison(logs: list[dict[str, Any]], names: Names, metric: str, sections: list[str]) -> str:
    roles = [l["role"] for l in logs]
    bundles = [l["bundle"] for l in logs]
    first_role, last_role = roles[0], roles[-1]
    amount_label = "치유" if metric == "hps" else "피해"
    out = ["\n## A·B 나란히 비교\n"]
    out.append(f"차이는 모두 {last_role}−{first_role} 입니다. 양수면 {last_role}가 더 높습니다.")

    if "skills" in sections:
        out.append(f"\n### 스킬별 비교 (초당 {amount_label} 순)\n")
        casts = [_cast_times(b) for b in bundles]
        amounts = [{r["id"]: r["total"] for r in _amount_rows(b, metric)} for b in bundles]
        totals = [sum(a.values()) or 0 for a in amounts]
        ids = set().union(*amounts, *casts)
        rows = []
        for i in ids:
            per_sec = [a.get(i, 0) / (_seconds(b) or 1) for a, b in zip(amounts, bundles)]
            counts = [len(c.get(i, [])) for c in casts]
            if not any(per_sec) and not any(counts):
                continue
            rows.append((max(per_sec), max(counts), i, per_sec, counts))
        rows.sort(key=lambda r: (-r[0], -r[1]))
        headers = (
            ["스킬", "ID"]
            + [f"분당 시전 {r}" for r in roles]
            + [f"초당 {amount_label} {r}" for r in roles]
            + ["차이"]
            + [f"비중 {r}" for r in roles]
        )
        body = [
            ["**합계**", "-"]
            + [f"{len(b['casts']) / _minutes(b):.1f}" for b in bundles]
            + [fmt_num(t / (_seconds(b) or 1)) for t, b in zip(totals, bundles)]
            + [_signed(totals[-1] / (_seconds(bundles[-1]) or 1) - totals[0] / (_seconds(bundles[0]) or 1))]
            + ["100%" for _ in bundles]
        ]
        for _, _, i, per_sec, counts in rows:
            b0 = bundles[0] if i in amounts[0] or i in casts[0] else bundles[-1]
            body.append(
                [names.get(b0, i), i]
                + [f"{n / _minutes(b):.2f}" if n else "-" for n, b in zip(counts, bundles)]
                + [fmt_num(v) if v else "-" for v in per_sec]
                + [_signed(per_sec[-1] - per_sec[0]) if any(per_sec) else "-"]
                + [fmt_pct(a.get(i, 0) / t * 100) if a.get(i) and t else "-" for a, t in zip(amounts, totals)]
            )
        out.append(table(headers, body))

    if "cooldowns" in sections:
        out.append(_cooldown_table(logs, names))

    if "buffs" in sections:
        out.append("\n### 내 버프 가동률 비교 (내가 건 버프)\n")
        own = [{a["id"]: a for a in b["buffs"] if a.get("origin") == "self"} for b in bundles]
        ids = set().union(*own)
        ranked = sorted(
            ids, key=lambda i: -max(_uptime(b, o[i]) if i in o else 0 for o, b in zip(own, bundles))
        )[:BUFF_ROWS]

        def up(o, b, i):
            return _uptime(b, o[i]) * 100 if i in o else None

        body = []
        for i in ranked:
            ups = [up(o, b, i) for o, b in zip(own, bundles)]
            b0 = next(b for o, b in zip(own, bundles) if i in o)
            body.append(
                [names.get(b0, i), i]
                + [fmt_pct(u) if u is not None else "-" for u in ups]
                + [_signed((ups[-1] or 0) - (ups[0] or 0), 1, "%p")]
                + [o[i]["uses"] if i in o else "-" for o in own]
            )
        out.append(
            table(["버프", "ID"] + [f"가동률 {r}" for r in roles] + ["차이"] + [f"횟수 {r}" for r in roles], body)
        )
        for log in logs:
            always = _always_on(log["bundle"], names)
            if always:
                out.append(f"\n- 상시 버프 {log['role']}: " + ", ".join(always))

    if "gear" in sections:
        out.append("\n### 장비 비교\n")
        gear = [{g["slot"]: g for g in b["player"].get("gear") or []} for b in bundles]
        gear = [gear[0]] + [_align_pairs(gear[0], gs) for gs in gear[1:]]
        slots = sorted(set().union(*gear))

        def cell(g: dict[str, Any] | None) -> str:
            if not g:
                return "-"
            extra = [str(g.get("itemLevel") or "?")]
            if g.get("enchant"):
                extra.append(g["enchant"])
            if g.get("gems"):
                extra.append(f"보석 {g['gems']}")
            return f"{names.item(g)} ({', '.join(extra)})"

        body = []
        for slot in slots:
            items = [gs.get(slot) for gs in gear]
            ids = {g.get("id") for g in items if g}
            same = "같음" if len(ids) == 1 and all(items) else "다름"
            body.append([SLOT.get(slot, slot)] + [cell(g) for g in items] + [same])
        out.append(table(["부위"] + roles + ["같은 아이템"], body))

        out.append("\n### 스탯 비교\n")
        stats = [b["player"].get("stats") or {} for b in bundles]
        keys = [
            k for k in dict.fromkeys(k for st in stats for k in st)
            if k != "Item Level" and any(st.get(k) for st in stats)
        ]
        body = [
            [k] + [fmt_num(st.get(k)) for st in stats] + [_signed((stats[-1].get(k) or 0) - (stats[0].get(k) or 0))]
            for k in keys
        ]
        out.append(table(["스탯"] + roles + ["차이"], body))
    return "\n".join(out)


# 반지·장신구는 두 칸 중 어디에 꼈는지가 중요하지 않다
PAIRED_SLOTS = ((10, 11), (12, 13))


def _align_pairs(base: dict[int, dict[str, Any]], other: dict[int, dict[str, Any]]) -> dict[int, dict[str, Any]]:
    """같은 반지·장신구가 다른 칸에 있으면 기준(A)과 같은 칸으로 옮겨 나란히 놓는다."""
    out = dict(other)
    for x, y in PAIRED_SLOTS:
        bid = {s: (base.get(s) or {}).get("id") for s in (x, y)}
        oid = {s: (other.get(s) or {}).get("id") for s in (x, y)}
        crossed = (oid[x] and oid[x] == bid[y]) or (oid[y] and oid[y] == bid[x])
        straight = (oid[x] and oid[x] == bid[x]) or (oid[y] and oid[y] == bid[y])
        if crossed and not straight:
            out[x], out[y] = other.get(y), other.get(x)
            out = {k: v for k, v in out.items() if v is not None}
    return out


def _cooldown_table(logs: list[dict[str, Any]], names: Names) -> str:
    roles = [l["role"] for l in logs]
    bundles = [l["bundle"] for l in logs]
    casts = [_cast_times(b) for b in bundles]
    ids = []
    for i in set().union(*casts):
        rates = [len(c.get(i, [])) / _minutes(b) for c, b in zip(casts, bundles)]
        if max(rates) <= COOLDOWN_MAX_PER_MIN:
            ids.append(i)
    ids.sort(key=lambda i: min(c[i][0] for c in casts if i in c))

    def gap(times: list[float]) -> str:
        if len(times) < 2:
            return "-"
        return fmt_time((times[-1] - times[0]) / (len(times) - 1))

    out = [f"\n### 쿨기 사용 시점 (분당 {COOLDOWN_MAX_PER_MIN:g}회 이하로 쓴 스킬)\n"]
    body = []
    for i in ids:
        b0 = next(b for c, b in zip(casts, bundles) if i in c)
        times = [c.get(i, []) for c in casts]
        body.append(
            [names.get(b0, i), i]
            + [len(t) or "-" for t in times]
            + [gap(t) for t in times]
            + [", ".join(fmt_time(x) for x in t) or "-" for t in times]
        )
    headers = (
        ["스킬", "ID"]
        + [f"횟수 {r}" for r in roles]
        + [f"평균 간격 {r}" for r in roles]
        + [f"사용 시각 {r}" for r in roles]
    )
    out.append(table(headers, body) if body else "해당하는 스킬이 없습니다.")
    return "\n".join(out)


def _player_section(
    log: dict[str, Any], names: Names, metric: str, sections: list[str], compare: bool
) -> str:
    b = log["bundle"]
    p = b["player"]
    minutes = _minutes(b)
    out = [f"\n## {log['role']} · {p['name']}-{p.get('server') or '?'} ({p.get('spec') or '-'})"]

    if "skills" in sections and not compare:
        out.append("\n### 스킬별 요약\n")
        casts: dict[int, int] = {}
        for c in b["casts"]:
            casts[c["id"]] = casts.get(c["id"], 0) + 1
        dmg = {r["id"]: r for r in b["damage"]}
        heal = {r["id"]: r for r in b["healing"]}
        dmg_total = sum(r["total"] for r in b["damage"]) or 0
        heal_total = sum(r["total"] for r in b["healing"]) or 0
        ids = set(casts) | set(dmg) | set(heal)
        rows = []
        for i in ids:
            d = dmg.get(i, {}).get("total", 0)
            h = heal.get(i, {}).get("total", 0)
            if d or h or casts.get(i):
                rows.append((d, h, casts.get(i, 0), i))
        key = (lambda r: (-r[1], -r[0], -r[2])) if metric == "hps" else (lambda r: (-r[0], -r[1], -r[2]))
        rows.sort(key=key)
        out.append(
            table(
                ["스킬", "ID", "시전", "분당", "피해", "피해 비중", "치유", "치유 비중"],
                [
                    [
                        names.get(b, i), i, n or "-", f"{n / minutes:.2f}" if n else "-",
                        fmt_num(d) if d else "-", fmt_pct(d / dmg_total * 100) if d and dmg_total else "-",
                        fmt_num(h) if h else "-", fmt_pct(h / heal_total * 100) if h and heal_total else "-",
                    ]
                    for d, h, n, i in rows
                ],
            )
        )

    if "cooldowns" in sections and not compare:
        out.append(_cooldown_table([log], names))

    if "buffs" in sections:
        own = [a for a in b["buffs"] if a.get("origin") == "self"]
        if not compare:
            out.append(f"\n### 내 버프 가동 (내가 건 버프, 가동률 상위 {BUFF_ROWS}개)\n")
            out.append(
                table(
                    ["버프", "ID", "가동률", "횟수"],
                    [[names.get(b, a["id"]), a["id"], fmt_pct(_uptime(b, a) * 100), a["uses"]] for a in own[:BUFF_ROWS]],
                )
            )
            always = _always_on(b, names)
            if always:
                out.append("\n- 상시 버프: " + ", ".join(always))
        majors = {**LUST_IDS, **MAJOR_EXTERNAL_IDS}
        cds = [
            a for a in b["buffs"]
            if (a.get("origin") == "self" and 0 < a["uses"] <= COOLDOWN_MAX_USES and _uptime(b, a) <= COOLDOWN_MAX_UPTIME)
            or a["id"] in majors
            or is_potion(a)
        ]
        if cds:
            out.append(
                f"\n### 쿨기형 버프 사용 구간 (내 버프 중 사용 {COOLDOWN_MAX_USES}회 이하·가동률 {int(COOLDOWN_MAX_UPTIME * 100)}% 이하, "
                "주요 외부 버프, 물약)\n"
            )
            for a in sorted(cds, key=lambda a: a["bands"][0][0] if a["bands"] else 0):
                spans = ", ".join(f"{fmt_time(s)}~{fmt_time(e)}" for s, e in a["bands"])
                tag = " [외부]" if a.get("origin") == "external" else ""
                out.append(f"- {names.get(b, a['id'], majors.get(a['id']))} ({a['id']}){tag}: {spans}")

    if "deaths" in sections:
        out.append("\n### 사망\n")
        if b["deaths"]:
            for d in b["deaths"]:
                cause = ", ".join(f"{names.get(b, a['id'], a.get('name'))} {fmt_num(a['total'])}" for a in d["abilities"]) or "원인 미상"
                out.append(f"- {fmt_time(d['t'])}: {cause}")
        else:
            out.append("사망 없음")

    if "gear" in sections:
        out.append("\n### 특성·스탯·장비\n" if not compare else "\n### 특성·공대 구성\n")
        if p.get("talentImportCode"):
            out.append(f"- 특성 가져오기 코드: `{p['talentImportCode']}`")
        if not compare:
            stats = {k: v for k, v in (p.get("stats") or {}).items() if v}
            if stats:
                out.append("- 스탯: " + ", ".join(f"{k} {fmt_num(v)}" for k, v in stats.items()))
        specs = b["fight"].get("raidSpecs") or {}
        if specs:
            out.append("- 공대 특성 구성: " + ", ".join(f"{k} {v}" for k, v in sorted(specs.items(), key=lambda kv: -kv[1])))
        if p.get("gear") and not compare:
            out.append("")
            out.append(
                table(
                    ["부위", "아이템", "아이템 ID", "템렙", "마법부여", "보석"],
                    [
                        [SLOT.get(g["slot"], g["slot"]), names.item(g), g.get("id") or "-", g["itemLevel"],
                         g.get("enchant") or "-", g.get("gems") or "-"]
                        for g in p["gear"]
                    ],
                )
            )

    if "casts" in sections:
        out.append(f"\n### 전체 시전 순서 ({len(b['casts'])}회)\n")
        out.append(csv_block(["시간", "스킬", "ID"], [[fmt_time(c["t"]), names.get(b, c["id"]), c["id"]] for c in b["casts"]]))

    return "\n".join(out)
