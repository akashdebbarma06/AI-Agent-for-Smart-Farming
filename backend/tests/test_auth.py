"""
Tests for Firebase authentication fail-closed behaviour (Item 2).
"""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from backend.app.auth import firebase_auth
from backend.app.config.settings import Settings
from backend.app.main import create_app
from backend.app.models.chat import ChatResponse


@pytest.fixture
def client():
    app = create_app()
    mock_chat_service = MagicMock()
    mock_chat_service.answer.return_value = ChatResponse(
        answer="Test answer",
        sources=[],
        language="en",
        session_id="test-session-123",
    )
    app.state.chat_service = mock_chat_service
    return TestClient(app)


def test_require_auth_setting_default_and_env(monkeypatch):
    default_settings = Settings(_env_file=None)
    assert default_settings.REQUIRE_AUTH is False

    monkeypatch.setenv("REQUIRE_AUTH", "true")
    prod_settings = Settings(_env_file=None)
    assert prod_settings.REQUIRE_AUTH is True


def test_init_firebase_returns_false_without_credentials(monkeypatch):
    monkeypatch.delenv("FIREBASE_SERVICE_ACCOUNT_JSON", raising=False)
    monkeypatch.delenv("GOOGLE_APPLICATION_CREDENTIALS", raising=False)
    monkeypatch.delenv("FIREBASE_PROJECT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT", raising=False)
    monkeypatch.setattr(firebase_auth, "_firebase_initialized", False)
    monkeypatch.setattr(firebase_auth, "_firebase_available", False)
    monkeypatch.setattr(firebase_auth, "_firebase_app", None)

    import firebase_admin
    monkeypatch.setattr(firebase_admin, "get_app", MagicMock(side_effect=ValueError("no app")))

    import google.auth
    from google.auth.exceptions import DefaultCredentialsError
    monkeypatch.setattr(google.auth, "default", MagicMock(side_effect=DefaultCredentialsError("none")))

    assert firebase_auth._init_firebase() is False


def test_invalid_token_returns_401_even_when_require_auth_false(client, monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=False))
    monkeypatch.setattr(firebase_auth, "verify_firebase_token", lambda token: None)

    resp = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
        headers={"Authorization": "Bearer expired-or-invalid-token"},
    )
    assert resp.status_code == 401
    assert "Invalid or expired" in resp.json()["detail"]


def test_missing_token_allowed_when_require_auth_false(client, monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=False))

    resp = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
    )
    assert resp.status_code == 200
    assert resp.json()["answer"] == "Test answer"


def test_require_auth_true_without_token_returns_401(client, monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=True))
    monkeypatch.setattr(firebase_auth, "_init_firebase", lambda: True)

    resp = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
    )
    assert resp.status_code == 401
    assert "Authentication required" in resp.json()["detail"]


def test_require_auth_true_invalid_token_returns_401(client, monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=True))
    monkeypatch.setattr(firebase_auth, "_init_firebase", lambda: True)
    monkeypatch.setattr(firebase_auth, "verify_firebase_token", lambda token: None)

    resp = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
        headers={"Authorization": "Bearer invalid-token"},
    )
    assert resp.status_code == 401


def test_require_auth_true_without_firebase_config_returns_503(client, monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=True))
    monkeypatch.setattr(firebase_auth, "_init_firebase", lambda: False)

    resp_no_token = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
    )
    assert resp_no_token.status_code == 503

    resp_with_token = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
        headers={"Authorization": "Bearer some-token"},
    )
    assert resp_with_token.status_code == 503


def test_require_auth_true_with_valid_token_returns_200(client, monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=True))
    monkeypatch.setattr(firebase_auth, "_init_firebase", lambda: True)
    monkeypatch.setattr(
        firebase_auth,
        "verify_firebase_token",
        lambda token: {"uid": "farmer-123"} if token == "valid-token" else None,
    )

    resp = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
        headers={"Authorization": "Bearer valid-token"},
    )
    assert resp.status_code == 200
    assert resp.json()["answer"] == "Test answer"


def test_auth_config_exposes_require_auth_flag(client, monkeypatch):
    from backend.app.api.routes import auth as auth_route

    monkeypatch.setattr(auth_route, "settings", Settings(_env_file=None, REQUIRE_AUTH=False))
    resp_off = client.get("/api/v1/auth/config")
    assert resp_off.status_code == 200
    assert resp_off.json()["requireAuth"] is False

    monkeypatch.setattr(auth_route, "settings", Settings(_env_file=None, REQUIRE_AUTH=True))
    resp_on = client.get("/api/v1/auth/config")
    assert resp_on.status_code == 200
    assert resp_on.json()["requireAuth"] is True
