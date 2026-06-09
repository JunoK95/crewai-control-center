"""Central configuration loaded from environment / .env.

Every tunable lives here so nothing (ports, hosts, keys) is hardcoded
elsewhere in the source tree.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# The canonical .env lives at the repo root (one level above backend/). Resolve
# it absolutely so the backend finds it whether launched from the repo root,
# from backend/, or via `make dev`. Real environment variables still win, so
# Docker (which injects vars directly) is unaffected.
_ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Server
    backend_port: int = 8000
    frontend_port: int = 5173
    # Comma-separated list of allowed CORS origins.
    allowed_origins: str = "http://localhost:5173"

    # Database — default points at the Docker bind-mount path.
    database_url: str = "sqlite:////data/crewai_platform.db"

    # Ollama
    ollama_base_url: str = "http://localhost:11434"

    # LLM provider keys (all optional — only needed for remote models)
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    groq_api_key: str = ""
    openrouter_api_key: str = ""

    # Misc
    log_level: str = "INFO"
    max_concurrent_runs: int = 3

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def provider_keys(self) -> dict[str, str]:
        return {
            "openai": self.openai_api_key,
            "anthropic": self.anthropic_api_key,
            "groq": self.groq_api_key,
            "openrouter": self.openrouter_api_key,
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
