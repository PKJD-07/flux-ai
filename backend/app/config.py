from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/.env, found no matter which folder the command is run from
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")
    database_url: str = ""
    test_database_url: str = ""
    groq_api_key: str = ""
    receipts_dir: str = "./uploads/receipts"
    default_user_id: str = "00000000-0000-0000-0000-000000000001"
    jwt_secret: str = "dev-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expiration_minutes: int = 60 * 24 * 7  # 7 days


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.database_url:
        raise RuntimeError(
            f"DATABASE_URL is not set. Add this line to {ENV_FILE}, using the "
            "connection string from the Neon console:\n"
            "DATABASE_URL=postgresql://USER:PASSWORD@HOST/flux_dev?sslmode=require&channel_binding=require"
        )
    return settings