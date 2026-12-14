"""설정: 저장소 루트의 .env 에서 읽는다. .env 는 커밋하지 않는다."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    wcl_client_id: str = ""
    wcl_client_secret: str = ""
    # 이미 발급받은 접근 토큰을 직접 쓸 때 (설정하면 ID/시크릿으로 토큰을 받지 않는다)
    wcl_access_token: str = ""
    # 엔드포인트는 RPGLogs 공식 SDK(@rpglogs/api-sdk)에 적힌 값이다.
    wcl_token_url: str = "https://www.warcraftlogs.com/oauth/token"
    wcl_api_url: str = "https://www.warcraftlogs.com/api/v2/client"
    cache_dir: Path = REPO_ROOT / "data" / "cache"

    @field_validator("wcl_client_id", "wcl_client_secret", "wcl_access_token")
    @classmethod
    def _clean(cls, value: str) -> str:
        """붙여 넣다 딸려 온 앞뒤 공백·따옴표를 지운다."""
        return value.strip().strip("\"'").strip()

    @property
    def wcl_configured(self) -> bool:
        return bool(self.wcl_access_token or (self.wcl_client_id and self.wcl_client_secret))


@lru_cache
def get_settings() -> Settings:
    return Settings()
