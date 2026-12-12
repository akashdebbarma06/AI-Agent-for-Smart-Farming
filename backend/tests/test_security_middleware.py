"""
Tests for security headers middleware and 16 KB body size limit (Item 7).
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from backend.app.auth import firebase_auth
from backend.app.config.settings import Settings
from backend.app.main import MAX_REQUEST_BODY_BYTES, create_app
from backend.app.models.chat import ChatResponse


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=False))
    app = create_app()
    app.state.rag_pipeline = SimpleNamespace(
        _retriever=SimpleNamespace(_vector_store=SimpleNamespace(count=10))
    )
    app.state.granite_service = MagicMock()
    mock_chat = MagicMock()
    mock_chat.answer.return_value = ChatResponse(
        answer="Ok", sources=[], language="en", session_id="s-1"
    )
    app.state.chat_service = mock_chat
    return TestClient(app)


def test_api_routes_include_security_headers_and_strict_csp(client):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert resp.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "default-src 'none'" in resp.headers.get("content-security-policy", "")


def test_docs_route_works_without_strict_api_csp(client):
    resp = client.get("/docs")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert "content-security-policy" not in resp.headers


def test_request_body_over_16kb_rejected_with_413(client):
    oversized_question = "a" * (MAX_REQUEST_BODY_BYTES + 100)
    resp = client.post(
        "/api/v1/chat",
        content=json.dumps({"question": oversized_question}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    assert resp.status_code == 413
    assert resp.headers.get("x-content-type-options") == "nosniff"


def test_request_body_under_16kb_allowed(client):
    body = json.dumps({"question": "What is good soil for wheat?"}).encode("utf-8")
    assert len(body) <= MAX_REQUEST_BODY_BYTES
    resp = client.post(
        "/api/v1/chat",
        content=body,
        headers={"Content-Type": "application/json"},
    )
    assert resp.status_code == 200


@pytest.mark.asyncio
async def test_chunked_stream_over_16kb_without_content_length_rejected_with_413():
    app = create_app()
    sent_messages = []

    chunks = [
        {"type": "http.request", "body": b"x" * 9000, "more_body": True},
        {"type": "http.request", "body": b"y" * 9000, "more_body": False},
    ]

    async def fake_receive():
        return chunks.pop(0) if chunks else {"type": "http.disconnect"}

    async def fake_send(message):
        sent_messages.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/v1/chat",
        "raw_path": b"/api/v1/chat",
        "query_string": b"",
        "headers": [(b"transfer-encoding", b"chunked"), (b"content-type", b"application/json")],
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    await app(scope, fake_receive, fake_send)
    start_msg = next(m for m in sent_messages if m["type"] == "http.response.start")
    assert start_msg["status"] == 413


def test_api_docs_disabled_in_production_via_env_or_require_auth(monkeypatch):
    from backend.app import main as main_module

    orig_settings = main_module.settings
    try:
        # Case 1: Explicit ENABLE_API_DOCS=false disables /docs, /redoc, /openapi.json
        main_module.settings = Settings(_env_file=None, REQUIRE_AUTH=False, ENABLE_API_DOCS=False)
        prod_client = TestClient(create_app())
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert prod_client.get(path).status_code == 404

        # Case 2: REQUIRE_AUTH=true disables docs by default even when ENABLE_API_DOCS is unset
        main_module.settings = Settings(_env_file=None, REQUIRE_AUTH=True)
        auth_prod_client = TestClient(create_app())
        assert auth_prod_client.get("/docs").status_code == 404
        assert auth_prod_client.get("/openapi.json").status_code == 404
    finally:
        main_module.settings = orig_settings
