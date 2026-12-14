"""Warcraft Logs API 키 점검. 키 값 자체는 출력하지 않는다.

    ./check-key.sh
"""

import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from app.config import REPO_ROOT, Settings  # noqa: E402
from app.wcl.client import WclClient, WclError  # noqa: E402


def describe(name: str, raw: str | None, cleaned: str, show_prefix: bool) -> None:
    if not raw:
        print(f"  {name}: 없음")
        return
    notes = []
    if raw != cleaned:
        notes.append("앞뒤 공백/따옴표 있음 (자동으로 제거함)")
    if any(c.isspace() for c in cleaned):
        notes.append("중간에 공백 있음 (잘못 붙여 넣었을 가능성)")
    prefix = f", 앞 4자리 {cleaned[:4]}…" if show_prefix else ""
    print(f"  {name}: {len(cleaned)}자{prefix}" + (f" — {', '.join(notes)}" if notes else ""))


async def main() -> None:
    env_file = REPO_ROOT / ".env"
    print("키를 읽는 곳:")
    print(f"  .env 파일: {'있음' if env_file.exists() else '없음'}")
    in_env = [k for k in ("WCL_CLIENT_ID", "WCL_CLIENT_SECRET") if os.environ.get(k)]
    print(f"  환경변수(Codespaces secrets): {', '.join(in_env) if in_env else '없음'}")
    print("  (둘 다 있으면 환경변수가 우선)")

    settings = Settings()
    print("읽은 값:")
    describe("WCL_CLIENT_ID", os.environ.get("WCL_CLIENT_ID") or None, settings.wcl_client_id, show_prefix=True)
    describe("WCL_CLIENT_SECRET", os.environ.get("WCL_CLIENT_SECRET") or None, settings.wcl_client_secret, show_prefix=False)
    if not settings.wcl_configured:
        print("\n키가 없습니다. Codespaces secrets 에 넣은 뒤 Codespace 를 다시 시작하세요.")
        return

    print("\n토큰 발급 시험…")
    client = WclClient(
        settings.wcl_client_id, settings.wcl_client_secret,
        settings.wcl_token_url, settings.wcl_api_url,
    )
    try:
        data = await client.query("query { rateLimitData { limitPerHour pointsSpentThisHour } }")
        print(f"  성공: 시간당 {data['rateLimitData']['limitPerHour']} 포인트")
    except WclError as e:
        print(f"  실패: {e}")
    finally:
        await client.aclose()


asyncio.run(main())
