from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/.env, found no matter which folder the command is run from
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
DEFAULT_SECRET = "dev-secret-change-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")
    # Anything but "development" is treated as production, so forgetting it is safe
    app_env: str = "production"
    database_url: str = ""
    test_database_url: str = ""
    google_client_id: str = ""
    # The website's address, or several separated by commas
    frontend_origins: str = "http://localhost:5173"
    # "groq" or "gemini". A blank URL or model means that provider's default
    ai_provider: str = "groq"
    ai_base_url: str = ""
    ai_api_key: str = ""
    ai_model: str = ""
    # Google's free tier may not receive personal data, so only the demo user may use it unless paid
    ai_gemini_paid: bool = False
    ai_user_daily_limit: int = 20
    # Dashboard insight refreshes per user that may call the AI. Plain sentences show after that.
    ai_user_daily_insights_limit: int = 5
    ai_app_daily_limit: int = 150
    # Error reports go here (Sentry's "DSN"). Blank means no reports are sent
    sentry_dsn: str = ""
    # Off: there is no upload screen, and free hosts erase local files
    receipts_enabled: bool = False
    receipts_dir: str = "./uploads/receipts"
    jwt_secret: str = DEFAULT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_expiration_minutes: int = 60 * 24 * 7  # 7 days

    @property
    def is_production(self) -> bool:
        return self.app_env != "development"

    @property
    def allowed_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.frontend_origins.split(",") if o.strip()]


def check_production(settings: Settings):
    """Stop a production start that would be unsafe. Messages never include the values."""
    if not settings.is_production:
        return
    secret = settings.jwt_secret
    if secret == DEFAULT_SECRET or len(secret) < 32:
        raise RuntimeError(
            "JWT_SECRET is missing, shorter than 32 characters or the default. "
            "Set a long random value, or APP_ENV=development on your own computer."
        )
    if not settings.google_client_id:
        raise RuntimeError("GOOGLE_CLIENT_ID is not set.")
    origins = settings.allowed_origins
    if not origins or any(not o.startswith("https://") or "localhost" in o for o in origins):
        raise RuntimeError("FRONTEND_ORIGINS must be your website's https:// address.")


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