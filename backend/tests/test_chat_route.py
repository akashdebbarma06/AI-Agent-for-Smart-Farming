"""
Tests for POST /api/v1/chat route behaviour, including threadpool offloading (Item 11).
"""

from __future__ import annotations

import asyncio
import threading
import time
from types import SimpleNamespace
from unittest.mock import MagicMock

import httpx
import pytest

from backend.app.auth import firebase_auth
from backend.app.config.settings import Settings
from backend.app.main import create_app
from backend.app.models.chat import ChatResponse


@pytest.mark.asyncio
async def test_chat_route_runs_in_threadpool_without_blocking_event_loop(monkeypatch):
    monkeypatch.setattr(firebase_auth, "settings", Settings(_env_file=None, REQUIRE_AUTH=False))
    app = create_app()
    app.state.rag_pipeline = SimpleNamespace(
        _retriever=SimpleNamespace(_vector_store=SimpleNamespace(count=1))
    )
    app.state.granite_service = MagicMock()

    main_thread_id = threading.get_ident()
    observed = {}
    started = threading.Event()
    release = threading.Event()

    def slow_blocking_answer(req):
        observed["worker_thread_id"] = threading.get_ident()
        started.set()
        release.wait(timeout=2.0)
        return ChatResponse(
            answer="Threadpool ok",
            sources=[],
            language=req.language,
            session_id="sess-1",
        )

    app.state.chat_service = SimpleNamespace(answer=slow_blocking_answer)

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        chat_task = asyncio.create_task(
            client.post("/api/v1/chat", json={"question": "What crop grows in black soil?"})
        )
        # Wait until slow_blocking_answer is actively blocking on its worker thread
        for _ in range(50):
            if started.is_set():
                break
            await asyncio.sleep(0.01)
        assert started.is_set(), "chat_service.answer did not start"

        # Event loop must still serve /health immediately while /chat is blocked
        health_resp = await asyncio.wait_for(client.get("/api/v1/health"), timeout=1.0)
        assert health_resp.status_code == 200

        release.set()
        chat_resp = await asyncio.wait_for(chat_task, timeout=2.0)
        assert chat_resp.status_code == 200
        assert chat_resp.json()["answer"] == "Threadpool ok"

    assert observed["worker_thread_id"] != main_thread_id
