from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="YUKA_",
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    timezone: str = "Asia/Shanghai"
    admin_password: str = "admin123"
    secret_key: str = "dev-secret-key-please-change-in-production"
    encryption_key: str = ""

    database_url: str = "sqlite+aiosqlite:///./yuka_dev.db"
    redis_url: str = "redis://localhost:6379/0"

    llm_api_key: str = ""
    llm_base_url: str = "https://api.deepseek.com/v1"
    llm_api_format: str = "auto"
    llm_model: str = "deepseek-chat"
    llm_thinking_mode: str = "auto"
    llm_timeout: int = 60

    bili_rate_limit_seconds: float = 1.5
    alert_webhook_url: str = ""
    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
