"""
Tests for sliding-window rate limiting on POST /api/v1/chat (Item 3).
"""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from backend.app.auth import firebase_auth
from backend.app.config.settings import Settings
from backend.app.main import create_app
from backend.app.models.chat import ChatResponse
from backend.app.utils.rate_limiter import SlidingWindowRateLimiter


def test_sliding_window_limiter_allows_up_to_limit_and_slides():
    now = [1000.0]
    limiter = SlidingWindowRateLimiter(
        max_requests=3,
        window_seconds=600,
        clock=lambda: now[0],
    )

    assert limiter.check("ip:1.2.3.4") == (True, 0)
    now[0] += 100.0
    assert limiter.check("ip:1.2.3.4") == (True, 0)
    now[0] += 100.0
    assert limiter.check("ip:1.2.3.4") == (True, 0)

    allowed, retry_after = limiter.check("ip:1.2.3.4")
    assert allowed is False
    # Oldest request was at 1000.0, expires at 1600.0; current time is 1200.0 -> 400s
    assert retry_after == 400

    # Different key still allowed
    assert limiter.check("ip:5.6.7.8") == (True, 0)

    # Advance past the first request's 600s window
    now[0] = 1600.1
    assert limiter.check("ip:1.2.3.4") == (True, 0)
    # Next request blocked until second request (1100.0 + 600.0 = 1700.0) expires
    allowed2, retry_after2 = limiter.check("ip:1.2.3.4")
    assert allowed2 is False
    assert retry_after2 == 100


def test_chat_endpoint_rate_limit_default_20_per_ip_returns_429_and_retry_after(monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=False))
    app = create_app()
    mock_chat_service = MagicMock()
    mock_chat_service.answer.return_value = ChatResponse(
        answer="Ok",
        sources=[],
        language="en",
        session_id="s-1",
    )
    app.state.chat_service = mock_chat_service
    client = TestClient(app)

    for i in range(20):
        resp = client.post("/api/v1/chat", json={"question": f"Crop advice question {i}?"})
        assert resp.status_code == 200

    blocked = client.post("/api/v1/chat", json={"question": "21st request should be blocked?"})
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
    assert int(blocked.headers["Retry-After"]) >= 1
    assert mock_chat_service.answer.call_count == 20


def test_chat_endpoint_rate_limit_keys_by_user_id_before_ip(monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=True))
    monkeypatch.setattr(firebase_auth, "_init_firebase", lambda: True)
    monkeypatch.setattr(
        firebase_auth,
        "verify_firebase_token",
        lambda token: {"uid": f"uid-{token}"} if token in ("alice", "bob") else None,
    )

    app = create_app()
    mock_chat_service = MagicMock()
    mock_chat_service.answer.return_value = ChatResponse(
        answer="Ok",
        sources=[],
        language="en",
        session_id="s-1",
    )
    app.state.chat_service = mock_chat_service
    app.state.rate_limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=600)
    client = TestClient(app)

    # Alice uses her 2 requests
    for _ in range(2):
        assert client.post(
            "/api/v1/chat",
            json={"question": "What crop suits black soil?"},
            headers={"Authorization": "Bearer alice"},
        ).status_code == 200

    # Alice's 3rd request is rate limited
    alice_blocked = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
        headers={"Authorization": "Bearer alice"},
    )
    assert alice_blocked.status_code == 429
    assert int(alice_blocked.headers["Retry-After"]) >= 1

    # Bob (same IP, different user ID) still has his own quota
    bob_resp = client.post(
        "/api/v1/chat",
        json={"question": "What crop suits black soil?"},
        headers={"Authorization": "Bearer bob"},
    )
    assert bob_resp.status_code == 200
