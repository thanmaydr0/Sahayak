from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@dataclass(frozen=True)
class Settings:
    app_env: str
    supabase_url: str
    supabase_publishable_key: str
    groq_api_key: str
    groq_model_id: str
    cors_allowed_origins: tuple[str, ...]

    @classmethod
    def from_environment(cls) -> "Settings":
        origins = os.getenv(
            "CORS_ALLOWED_ORIGINS",
            "http://localhost:8081,http://127.0.0.1:8081",
        )
        return cls(
            app_env=os.getenv("APP_ENV", "development"),
            supabase_url=os.getenv("SUPABASE_URL", "").rstrip("/"),
            supabase_publishable_key=os.getenv("SUPABASE_PUBLISHABLE_KEY", ""),
            groq_api_key=os.getenv("GROQ_API_KEY", ""),
            groq_model_id=os.getenv("GROQ_MODEL_ID", "openai/gpt-oss-20b"),
            cors_allowed_origins=tuple(origin.strip() for origin in origins.split(",") if origin.strip()),
        )
