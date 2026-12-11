"""
Tests for GET /api/v1/health endpoint information-leak prevention (Item 6).
"""

from __future__ import annotations

import logging
from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from backend.app.main import create_app


def test_health_returns_only_status_and_chunks_indexed():
    app = create_app()
    app.state.rag_pipeline = SimpleNamespace(
        _retriever=SimpleNamespace(_vector_store=SimpleNamespace(count=42))
    )
    app.state.granite_service = MagicMock()
    client = TestClient(app)

    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    payload = resp.json()
    assert payload == {"status": "ok", "chunks_indexed": 42}
    assert set(payload.keys()) == {"status", "chunks_indexed"}


def test_health_logs_errors_server_side_without_leaking_details(caplog):
    app = create_app()

    class BrokenVectorStore:
        @property
        def count(self):
            raise RuntimeError("sensitive internal db path /srv/secret/chroma.sqlite3")

    app.state.rag_pipeline = SimpleNamespace(
        _retriever=SimpleNamespace(_vector_store=BrokenVectorStore())
    )
    app.state.granite_service = MagicMock()
    client = TestClient(app)

    with caplog.at_level(logging.WARNING):
        resp = client.get("/api/v1/health")

    assert resp.status_code == 200
    payload = resp.json()
    assert payload == {"status": "degraded", "chunks_indexed": 0}
    assert set(payload.keys()) == {"status", "chunks_indexed"}
    assert "sensitive" not in resp.text
    assert "chroma.sqlite3" not in resp.text
    assert any("Health check — ChromaDB error" in r.message for r in caplog.records)
