"""Warcraft Logs 접근 토큰을 발급해 출력한다 (Claude 작업 환경 등에 붙여 넣기용).

    ./print-token.sh

토큰은 비밀값이다. 안전한 입력 칸 외에는 붙여 넣지 말 것.
"""

import asyncio
import sys
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).parent))

from app.config import Settings  # noqa: E402


async def main() -> None:
    s = Settings()
    if not s.wcl_configured:
        print("키가 없습니다. ./check-key.sh 로 먼저 점검하세요.")
        return
    async with httpx.AsyncClient(timeout=30) as http:
        resp = await http.post(
            s.wcl_token_url,
            auth=(s.wcl_client_id, s.wcl_client_secret),
            data={"grant_type": "client_credentials"},
        )
    if resp.status_code != 200:
        print(f"토큰 발급 실패 (HTTP {resp.status_code})")
        return
    body = resp.json()
    expires = body.get("expires_in")
    if expires:
        print(f"유효 기간: 약 {int(expires) // 86400}일")
    print("\n아래 한 줄이 토큰입니다 (길게 눌러 전체 선택 후 복사):\n")
    print(body["access_token"])


asyncio.run(main())
