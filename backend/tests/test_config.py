"""
Tests for backend/app/config/settings.py

Verifies that the Settings model correctly reads from environment variables
and that the convenience property returns the raw API key.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError


def test_settings_reads_required_fields_from_env(monkeypatch):
    """Settings must load IBM_WATSONX_API_KEY and IBM_WATSONX_PROJECT_ID from env."""
    monkeypatch.setenv("IBM_WATSONX_API_KEY", "my-test-api-key")
    monkeypatch.setenv("IBM_WATSONX_PROJECT_ID", "my-test-project-id")

    # Import fresh Settings class (not the singleton) to avoid caching
    from pydantic_settings import BaseSettings, SettingsConfigDict
    from pydantic import Field, SecretStr

    # Re-instantiate to read from the patched env
    from backend.app.config.settings import Settings

    s = Settings()
    assert s.watsonx_api_key_value == "my-test-api-key"
    assert s.IBM_WATSONX_PROJECT_ID == "my-test-project-id"


def test_settings_default_values():
    """Optional settings must have sensible defaults."""
    from backend.app.config.settings import Settings

    s = Settings()
    assert s.IBM_WATSONX_URL == "https://us-south.ml.cloud.ibm.com"
    assert "granite" in s.IBM_GRANITE_MODEL_ID.lower()
    assert "slate" in s.IBM_EMBEDDING_MODEL_ID.lower()
    assert s.CHROMA_COLLECTION_NAME  # Must not be empty
    assert s.LOG_LEVEL in ("DEBUG", "INFO", "WARNING", "ERROR")


def test_settings_cors_origins_is_list():
    """CORS_ORIGINS must be parsed as a list, not a bare string."""
    from backend.app.config.settings import Settings

    s = Settings()
    assert isinstance(s.CORS_ORIGINS, list)
    assert len(s.CORS_ORIGINS) >= 1


def test_watsonx_api_key_value_returns_plain_string():
    """watsonx_api_key_value property must expose the raw string, not SecretStr repr."""
    from backend.app.config.settings import Settings

    s = Settings()
    raw = s.watsonx_api_key_value
    # SecretStr repr is "**********"; we must get the actual value
    assert raw == "test-api-key-not-real"
    assert "**" not in raw


def test_default_cors_origins_are_localhost_only():
    """Default CORS_ORIGINS must only allow localhost/127.0.0.1 origins, never '*'."""
    from backend.app.config.settings import Settings

    s = Settings(_env_file=None)
    assert "*" not in s.CORS_ORIGINS
    assert all(
        origin.startswith("http://localhost:") or origin.startswith("http://127.0.0.1:")
        for origin in s.CORS_ORIGINS
    )


def test_wildcard_cors_logs_warning(caplog):
    """Configuring '*' in CORS_ORIGINS must log a warning."""
    import logging
    from backend.app.config.settings import Settings
    from backend.app import main as main_module

    with caplog.at_level(logging.WARNING):
        s = Settings(_env_file=None, CORS_ORIGINS=["*"])
    assert any("wildcard '*'" in rec.message for rec in caplog.records)

    caplog.clear()
    orig_settings = main_module.settings
    try:
        main_module.settings = s
        with caplog.at_level(logging.WARNING):
            app = main_module.create_app()
    finally:
        main_module.settings = orig_settings

    assert any("wildcard '*'" in rec.message for rec in caplog.records)
    cors_mw = next(m for m in app.user_middleware if m.cls.__name__ == "CORSMiddleware")
    assert cors_mw.kwargs.get("allow_credentials") is False


def test_cors_allow_credentials_is_false_and_render_yaml_has_no_wildcard():
    """App CORS must disable credentials and render.yaml must not ship wildcard '*'."""
    from pathlib import Path
    from fastapi.testclient import TestClient
    from backend.app.config.settings import Settings
    from backend.app import main as main_module

    orig_settings = main_module.settings
    try:
        main_module.settings = Settings(_env_file=None, CORS_ORIGINS=["http://localhost:3000"])
        app = main_module.create_app()
    finally:
        main_module.settings = orig_settings

    client = TestClient(app)
    resp = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-credentials" not in resp.headers

    render_yaml = (Path(__file__).resolve().parents[2] / "render.yaml").read_text(encoding="utf-8")
    assert '["*"]' not in render_yaml
    assert "'*'" not in render_yaml
