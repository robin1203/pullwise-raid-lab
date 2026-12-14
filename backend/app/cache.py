"""API 응답을 data/cache 아래 JSON 파일로 보관하는 단순 캐시.

Warcraft Logs API는 시간당 포인트 제한이 있으므로, 잘 바뀌지 않는 데이터
(지역·서버·직업·던전 목록)와 같은 검색을 반복할 때 호출을 줄인다.
"""

import hashlib
import json
import time
from pathlib import Path
from typing import Any


class JsonCache:
    def __init__(self, directory: Path):
        self.directory = directory

    def _path(self, key: str) -> Path:
        digest = hashlib.sha256(key.encode("utf-8")).hexdigest()
        return self.directory / f"{digest}.json"

    def get(self, key: str, ttl_seconds: float) -> Any | None:
        path = self._path(key)
        try:
            stored = json.loads(path.read_text(encoding="utf-8"))
        except (FileNotFoundError, ValueError):
            return None
        if time.time() - stored.get("saved_at", 0) > ttl_seconds:
            return None
        return stored.get("value")

    def set(self, key: str, value: Any) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        path = self._path(key)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps({"saved_at": time.time(), "value": value}, ensure_ascii=False),
            encoding="utf-8",
        )
        tmp.replace(path)
