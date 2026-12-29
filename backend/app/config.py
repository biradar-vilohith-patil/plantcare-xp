from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(BACKEND_DIR / ".env"), env_file_encoding="utf-8", extra="ignore")

    # Supabase
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""
    jwt_audience: str = "authenticated"

    # Database
    database_url: str = ""

    # App
    cors_origins: str = "http://localhost:5173"
    artifacts_dir: str = "../ml/artifacts"
    supabase_storage_bucket: str = "plantcare-knowledge"
    max_upload_mb: int = 5

    # ML
    ml_min_rows: int = 20
    ml_max_rows: int = 20000

    # RAG / LLM
    embeddings_api_url: str = "https://api.openai.com/v1/embeddings"
    embeddings_api_key: str = ""
    embeddings_model: str = "text-embedding-3-small"
    embeddings_dimensions: int = 1536
    llm_api_url: str = "https://api.openai.com/v1/chat/completions"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def artifacts_path(self) -> Path:
        path = Path(self.artifacts_dir)
        if not path.is_absolute():
            path = (BACKEND_DIR / path).resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def embeddings_configured(self) -> bool:
        return bool(self.embeddings_api_url and self.embeddings_api_key and self.embeddings_model)

    @property
    def llm_configured(self) -> bool:
        return bool(self.llm_api_url and self.llm_api_key and self.llm_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()