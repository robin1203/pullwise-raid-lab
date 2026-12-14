"""선택한 로그들을 AI 채팅에 붙여 넣을 마크다운 분석 자료로 만든다."""

import re
from datetime import datetime, timezone, timedelta
from typing import Any

SECTIONS = {
    "skills": "스킬별 요약",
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


class Names:
    """스킬 ID → 이름. 한국어 클라이언트 로그의 이름을 우선 쓴다."""

    def __init__(self, bundles: list[dict[str, Any]]):
        self.ko: dict[int, str] = {}
        self.ko_npc: dict[int, str] = {}
        for b in bundles:
            if (b["report"].get("lang") or "").lower() in ("kr", "ko", "kokr", "ko-kr"):
                for k, v in b["abilityNames"].items():
                    self.ko.setdefault(int(k), v)
                for k, v in (b.get("npcNames") or {}).items():
                    self.ko_npc.setdefault(int(k), v)

    def npc(self, cast: dict[str, Any]) -> str:
        gid = cast.get("sourceGameId")
        return (gid is not None and self.ko_npc.get(int(gid))) or cast.get("source") or "?"

    def get(self, bundle: dict[str, Any], ability_id: int | None) -> str:
        if ability_id is None:
            return "?"
        own = bundle["abilityNames"]
        return self.ko.get(ability_id) or own.get(ability_id) or own.get(str(ability_id)) or str(ability_id)


def safe_filename(text: str) -> str:
    return re.sub(r'[\\/:*?"<>|\s]+', "_", text).strip("_")[:120] or "pullwise"


def _dps(bundle: dict[str, Any], metric: str) -> float | None:
    rows = bundle["healing"] if metric == "hps" else bundle["damage"]
    secs = bundle["fight"]["durationMs"] / 1000
    if not secs:
        return None
    return sum(r["total"] for r in rows) / secs


def render(
    logs: list[dict[str, Any]],
    metric: str = "dps",
    sections: list[str] | None = None,
) -> str:
    """logs: [{"role": "A", "meta": {...선택 정보}, "bundle": load_log() 결과}, ...]"""
    sections = [s for s in (sections or DEFAULT_SECTIONS) if s in SECTIONS]
    names = Names([l["bundle"] for l in logs])
    metric_label = metric.upper()
    first = logs[0]["bundle"]["fight"]
    same_fight = len(logs) > 1 and len({(l["bundle"]["report"]["code"], l["bundle"]["fight"]["id"]) for l in logs}) == 1

    out: list[str] = []
    out.append(f"# Pullwise 분석 자료: {first.get('name')} ({DIFFICULTY.get(first.get('difficulty'), first.get('difficulty'))})")
    roles = " · ".join(
        f"**{l['role']}** = {'내 캐릭터' if l['role'] == 'A' else '비교 대상'}" for l in logs
    )
    out.append(f"{roles}. 모든 시각은 각 전투 시작을 0:00.0 으로 맞춘 값입니다.")

    out.append("\n## 요청\n")
    out.append("(예시 문장입니다. 원하는 질문으로 고쳐 쓰세요.)\n")
    if len(logs) > 1:
        out.append(
            f"A와 B의 로그를 비교해서 A의 {metric_label}가 B보다 낮은 원인을 찾아 주세요. "
            "시전 순서, 주요 쿨기 사용 시점, 스킬 비중, 버프 가동률을 근거로 들고, "
            "A가 다음 전투에서 바꿀 점을 우선순위대로 알려 주세요."
        )
    else:
        out.append(
            f"이 로그를 보고 {metric_label}를 올리려면 무엇을 바꿔야 하는지, "
            "시전 순서와 쿨기 사용 시점, 버프 가동률을 근거로 알려 주세요."
        )

    out.append("\n## 읽는 법\n")
    out.append(
        "- 스킬명은 로그 원문 이름입니다. 한국어 클라이언트 로그에 나온 이름을 우선 쓰고, 없으면 그 로그의 원문(영어·중국어 등) 이름입니다. "
        "ID는 스킬 ID입니다 (https://www.wowhead.com/ko/spell=ID).\n"
        "- 시전 수는 실제 시전(cast)만 셉니다. 시전 시작(begincast)과 Warcraft Logs가 자동으로 만든 시전은 뺐습니다.\n"
        "- 피해·치유는 소환수를 포함한 합계입니다. 비중은 그 캐릭터 전체 피해(치유) 대비입니다."
    )

    out.append("\n## 비교 조건\n")
    out.append(_conditions(logs, metric))
    if same_fight:
        out.append(
            "\nA와 B는 **같은 전투(같은 풀)**에 함께 있었습니다. 전투 시간, 보스 패턴, 공대 버프·구성이 같으므로 "
            "차이는 대부분 개인의 운영(시전 순서, 쿨기 시점, 장비·특성)에서 나옵니다."
        )

    for log in logs:
        out.append(_player_section(log, names, metric, sections))

    if "boss" in sections:
        out.append("\n## 전투 맥락: 보스 시전 타임라인\n")
        out.append("보스로 분류된 적의 시전(cast)만 적었습니다.\n")
        for log in logs[:1] if same_fight else logs:
            b = log["bundle"]
            title = "A·B 공통 전투" if same_fight else f"{log['role']} 전투"
            out.append(f"\n### {title}의 보스 시전\n")
            rows = [[fmt_time(c["t"]), names.npc(c), names.get(b, c["id"]), c["id"]] for c in b["bossCasts"]]
            out.append(csv_block(["시간", "시전자", "스킬", "ID"], rows) if rows else "보스 시전 기록이 없습니다.")

    return "\n".join(out).strip() + "\n"


def _conditions(logs: list[dict[str, Any]], metric: str) -> str:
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
        row("보스/던전", lambda m, b: b["fight"].get("name")),
        row("난이도", lambda m, b: DIFFICULTY.get(b["fight"].get("difficulty"), b["fight"].get("difficulty"))),
    ]
    if any(l["bundle"]["fight"].get("keystoneLevel") for l in logs):
        rows.append(row("쐐기 단수", lambda m, b: b["fight"].get("keystoneLevel") or "-"))
    rows += [
        row("결과", lambda m, b: "킬" if b["fight"].get("kill") else "실패"),
        row("전투 시간", lambda m, b: fmt_time(b["fight"]["durationMs"])),
        row(metric.upper(), amount),
        row("점수 (WCL 백분위)", lambda m, b: "-" if m.get("rankPercent") is None else f"{m['rankPercent']:.0f}"),
        row("캐릭터 템렙", lambda m, b: b["player"].get("itemLevel") or "-"),
        row("공대 평균 템렙", lambda m, b: "-" if b["fight"].get("averageItemLevel") is None else f"{b['fight']['averageItemLevel']:.1f}"),
        row("인원", lambda m, b: b["fight"].get("size") or "-"),
        row("사망 횟수", lambda m, b: len(b["deaths"])),
        row("전투 날짜", lambda m, b: fmt_date(b["fight"].get("absoluteStart"))),
        row("로그 언어", lambda m, b: b["report"].get("lang") or "-"),
        row("원본", lambda m, b: b["report"]["url"]),
    ]
    return table(headers, rows)


def _player_section(log: dict[str, Any], names: Names, metric: str, sections: list[str]) -> str:
    b = log["bundle"]
    p = b["player"]
    minutes = b["fight"]["durationMs"] / 60000 or 1
    out = [f"\n## {log['role']} · {p['name']}-{p.get('server') or '?'} ({p.get('spec') or '-'})"]

    if "skills" in sections:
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

    if "buffs" in sections:
        dur = b["fight"]["durationMs"] or 1
        out.append(f"\n### 버프 가동 (가동률 상위 {BUFF_ROWS}개)\n")
        out.append(
            table(
                ["버프", "ID", "가동률", "횟수"],
                [[names.get(b, a["id"]), a["id"], fmt_pct(a["uptimeMs"] / dur * 100), a["uses"]] for a in b["buffs"][:BUFF_ROWS]],
            )
        )
        cds = [
            a for a in b["buffs"]
            if 0 < a["uses"] <= COOLDOWN_MAX_USES and a["uptimeMs"] / dur <= COOLDOWN_MAX_UPTIME
        ]
        if cds:
            out.append(f"\n#### 쿨기형 버프 사용 구간 (사용 {COOLDOWN_MAX_USES}회 이하, 가동률 {int(COOLDOWN_MAX_UPTIME * 100)}% 이하)\n")
            for a in sorted(cds, key=lambda a: a["bands"][0][0] if a["bands"] else 0):
                spans = ", ".join(f"{fmt_time(s)}~{fmt_time(e)}" for s, e in a["bands"])
                out.append(f"- {names.get(b, a['id'])} ({a['id']}): {spans}")

    if "deaths" in sections:
        out.append("\n### 사망\n")
        if b["deaths"]:
            for d in b["deaths"]:
                cause = ", ".join(f"{a['name']} {fmt_num(a['total'])}" for a in d["abilities"]) or "원인 미상"
                out.append(f"- {fmt_time(d['t'])}: {cause}")
        else:
            out.append("사망 없음")

    if "gear" in sections:
        out.append("\n### 장비·특성·스탯\n")
        if p.get("talentImportCode"):
            out.append(f"- 특성 가져오기 코드: `{p['talentImportCode']}`")
        stats = {k: v for k, v in (p.get("stats") or {}).items() if v}
        if stats:
            out.append("- 스탯: " + ", ".join(f"{k} {fmt_num(v)}" for k, v in stats.items()))
        out.append(f"- 물약 사용: {p.get('potionUse', '-')}, 생명석 사용: {p.get('healthstoneUse', '-')}")
        if p.get("gear"):
            out.append("")
            out.append(
                table(
                    ["부위", "아이템", "템렙", "마법부여", "보석"],
                    [
                        [SLOT.get(g["slot"], g["slot"]), g["name"], g["itemLevel"], g.get("enchant") or "-", g.get("gems") or "-"]
                        for g in p["gear"]
                    ],
                )
            )
        specs = b["fight"].get("raidSpecs") or {}
        if specs:
            out.append("\n- 공대 특성 구성: " + ", ".join(f"{k} {v}" for k, v in sorted(specs.items(), key=lambda kv: -kv[1])))

    if "casts" in sections:
        out.append(f"\n### 전체 시전 순서 ({len(b['casts'])}회)\n")
        out.append(csv_block(["시간", "스킬", "ID"], [[fmt_time(c["t"]), names.get(b, c["id"]), c["id"]] for c in b["casts"]]))

    return "\n".join(out)
