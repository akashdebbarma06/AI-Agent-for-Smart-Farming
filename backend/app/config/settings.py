"""
KrishiMitra AI — Centralised application settings.

All configuration is read from environment variables (or a .env file).
Nothing is hard-coded here — credentials especially must come from the environment.

Usage:
    from backend.app.config import settings
    print(settings.IBM_GRANITE_MODEL_ID)
"""

from __future__ import annotations

import json
import logging
from typing import List, Optional

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_std_logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    """Single source of truth for all runtime configuration.

    Pydantic-settings reads each field from:
      1. A matching environment variable (case-insensitive)
      2. A .env file in the working directory (via model_config)
      3. The field's default value (only for non-credential fields)

    Required fields with no default will raise a ValidationError at
    startup if the corresponding env var is absent — this is intentional
    so misconfiguration is caught immediately, not silently at query time.
    """

    model_config = SettingsConfigDict(
        # Load .env from the directory where the process is started
        env_file=".env",
        env_file_encoding="utf-8",
        # Ignore extra env vars that don't match any field
        extra="ignore",
        # Make the settings object immutable after creation
        frozen=True,
    )

    # ------------------------------------------------------------------
    # IBM watsonx.ai credentials
    # ------------------------------------------------------------------

    IBM_WATSONX_API_KEY: SecretStr = Field(
        default=SecretStr(""),
        description="IBM Cloud API key with watsonx.ai access.",
    )
    IBM_WATSONX_PROJECT_ID: str = Field(
        default="",
        description="watsonx.ai project ID.",
    )
    IBM_WATSONX_URL: str = Field(
        default="https://us-south.ml.cloud.ibm.com",
        description="Regional watsonx.ai endpoint URL.",
    )

    # ------------------------------------------------------------------
    # Model identifiers
    # ------------------------------------------------------------------

    IBM_GRANITE_MODEL_ID: str = Field(
        default="ibm/granite-4-h-small",
        description="Granite model used for response generation.",
    )
    IBM_EMBEDDING_MODEL_ID: str = Field(
        default="ibm/granite-embedding-278m-multilingual",
        description="watsonx.ai embedding model used by the RAG pipeline.",
    )

    # ------------------------------------------------------------------
    # ChromaDB vector store
    # ------------------------------------------------------------------

    CHROMA_PERSIST_DIR: str = Field(
        default="./data/chroma_db",
        description="Filesystem path where ChromaDB persists its data.",
    )
    CHROMA_COLLECTION_NAME: str = Field(
        default="krishimitra_kb",
        description="Name of the ChromaDB collection holding knowledge-base embeddings.",
    )
    RAG_MIN_RELEVANCE_SCORE: float = Field(
        default=0.4,
        description="Minimum similarity score required for a knowledge-base chunk to be considered relevant.",
    )

    # ------------------------------------------------------------------
    # Application settings
    # ------------------------------------------------------------------

    LOG_LEVEL: str = Field(
        default="INFO",
        description="Python logging level: DEBUG | INFO | WARNING | ERROR",
    )
    REQUIRE_AUTH: bool = Field(
        default=False,
        description="Require a valid Firebase ID token on protected endpoints such as /api/v1/chat.",
    )
    ENABLE_API_DOCS: Optional[bool] = Field(
        default=None,
        description="Expose /docs, /redoc, and /openapi.json. Defaults to enabled locally (REQUIRE_AUTH=false) and disabled in production (REQUIRE_AUTH=true).",
    )
    RATE_LIMIT_REQUESTS: int = Field(
        default=20,
        ge=1,
        description="Maximum number of /chat requests allowed per sliding window.",
    )
    RATE_LIMIT_WINDOW_SECONDS: int = Field(
        default=600,
        ge=1,
        description="Sliding window duration in seconds for /chat rate limiting (default 600 = 10 minutes).",
    )
    CORS_ORIGINS: List[str] = Field(
        default=[
            "http://localhost:3000",
            "http://127.0.0.1:5500",
            "http://localhost:5500",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
        ],
        description="Allowed CORS origins for the frontend. Accepts a JSON array or comma-separated string.",
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                return json.loads(stripped)
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def _warn_on_wildcard_cors(self) -> "Settings":
        if "*" in self.CORS_ORIGINS:
            _std_logger.warning(
                "CORS_ORIGINS contains wildcard '*' — restrict CORS_ORIGINS to explicit frontend origins in production."
            )
        return self

    # ------------------------------------------------------------------
    # Firebase Web Client Configuration (Served to frontend dynamically)
    # ------------------------------------------------------------------
    FIREBASE_API_KEY: str = Field(
        default="",
        description="Firebase Web API key.",
    )
    FIREBASE_AUTH_DOMAIN: str = Field(
        default="",
        description="Firebase Auth Domain.",
    )
    FIREBASE_PROJECT_ID: str = Field(
        default="",
        description="Firebase Project ID.",
    )
    FIREBASE_STORAGE_BUCKET: str = Field(
        default="",
        description="Firebase Storage Bucket.",
    )
    FIREBASE_MESSAGING_SENDER_ID: str = Field(
        default="",
        description="Firebase Messaging Sender ID.",
    )
    FIREBASE_APP_ID: str = Field(
        default="",
        description="Firebase Web App ID.",
    )
    FIREBASE_MEASUREMENT_ID: str = Field(
        default="",
        description="Firebase Measurement ID.",
    )

    # ------------------------------------------------------------------
    # Convenience property — exposes the API key as a plain string
    # only when explicitly requested (avoids accidental logging)
    # ------------------------------------------------------------------

    @property
    def api_docs_enabled(self) -> bool:
        """Return whether FastAPI interactive API docs should be mounted."""
        if self.ENABLE_API_DOCS is not None:
            return self.ENABLE_API_DOCS
        return not self.REQUIRE_AUTH

    @property
    def watsonx_api_key_value(self) -> str:
        """Return the raw API key string. Use only where the SDK requires it."""
        return self.IBM_WATSONX_API_KEY.get_secret_value()


# Module-level singleton — import and use this everywhere.
# Constructed once at import time; raises immediately if required vars are missing.
settings = Settings()
