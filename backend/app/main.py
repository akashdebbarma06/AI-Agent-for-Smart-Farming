"""
KrishiMitra AI — FastAPI Application Factory.

This module creates and configures the FastAPI application instance.
It is the entry point for uvicorn:

    uvicorn backend.app.main:app --reload

Key responsibilities:
  - Register CORS middleware (allows the static frontend to call the API)
  - Define the lifespan context (startup/shutdown) to initialise and clean up
    the RAGPipeline, GraniteService, and ChatService singletons
  - Register all API routers under /api/v1
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from backend.app.config.settings import settings
from backend.app.utils.logger import get_logger
from backend.app.utils.rate_limiter import SlidingWindowRateLimiter

logger = get_logger(__name__)

MAX_REQUEST_BODY_BYTES = 16 * 1024  # 16 KB


class BodySizeLimitMiddleware:
    """Reject HTTP requests whose body exceeds ``max_bytes`` with HTTP 413."""

    def __init__(self, app: ASGIApp, max_bytes: int = MAX_REQUEST_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers") or [])
        raw_content_length = headers.get(b"content-length")
        content_length: int | None = None
        if raw_content_length is not None:
            try:
                content_length = int(raw_content_length.decode("ascii"))
            except (UnicodeDecodeError, ValueError):
                response = JSONResponse(
                    status_code=400,
                    content={"detail": "Invalid Content-Length header."},
                )
                await response(scope, receive, send)
                return

            if content_length < 0:
                response = JSONResponse(
                    status_code=400,
                    content={"detail": "Invalid Content-Length header."},
                )
                await response(scope, receive, send)
                return

            if content_length > self.max_bytes:
                response = JSONResponse(
                    status_code=413,
                    content={"detail": "Request body too large. Maximum allowed size is 16 KB."},
                )
                await response(scope, receive, send)
                return

        method = scope.get("method", "GET").upper()
        has_transfer_encoding = b"transfer-encoding" in headers
        should_read_body = (
            method in ("POST", "PUT", "PATCH")
            or (content_length is not None and content_length > 0)
            or has_transfer_encoding
        )

        if not should_read_body:
            await self.app(scope, receive, send)
            return

        chunks: list[bytes] = []
        total_bytes = 0
        while True:
            message = await receive()
            msg_type = message.get("type")
            if msg_type == "http.disconnect":
                return
            if msg_type == "http.request":
                chunk = message.get("body", b"")
                total_bytes += len(chunk)
                if total_bytes > self.max_bytes:
                    response = JSONResponse(
                        status_code=413,
                        content={"detail": "Request body too large. Maximum allowed size is 16 KB."},
                    )
                    await response(scope, receive, send)
                    return
                chunks.append(chunk)
                if not message.get("more_body", False):
                    break

        full_body = b"".join(chunks)
        body_sent = False

        async def replay_receive() -> Message:
            nonlocal body_sent
            if not body_sent:
                body_sent = True
                return {"type": "http.request", "body": full_body, "more_body": False}
            return await receive()

        await self.app(scope, replay_receive, send)


class SecurityHeadersMiddleware:
    """Attach standard security headers (and strict CSP on /api/ routes only)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")

        async def send_with_security_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
                if path.startswith("/api/"):
                    headers.setdefault(
                        "Content-Security-Policy",
                        "default-src 'none'; frame-ancestors 'none'",
                    )
            await send(message)

        await self.app(scope, receive, send_with_security_headers)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Initialise shared services on startup; clean up on shutdown.

    Using FastAPI's lifespan context manager (instead of deprecated
    @app.on_event) ensures services are ready before the first request
    and properly released when the server stops.

    All shared objects are stored on app.state so route handlers can
    access them via `request.app.state` without global variables.
    """
    logger.info("KrishiMitra AI — starting up...")

    # ----------------------------------------------------------------
    # Startup: initialise IBM Granite and RAG pipeline
    # These constructors validate credentials and connect to services.
    # If credentials are missing, the app will fail fast here with a
    # clear error rather than on the first API request.
    # ----------------------------------------------------------------
    from backend.app.ai.granite_service import GraniteService
    from backend.app.rag.pipeline import RAGPipeline
    from backend.app.services.chat_service import ChatService

    rag_pipeline = RAGPipeline()
    granite_service = GraniteService()
    chat_service = ChatService(rag_pipeline, granite_service)

    # Store on app.state for access in route handlers
    app.state.rag_pipeline = rag_pipeline
    app.state.granite_service = granite_service
    app.state.chat_service = chat_service

    # Auto-ingest knowledge base if ChromaDB is empty (useful for ephemeral environments like Render)
    try:
        if rag_pipeline._retriever._vector_store.count == 0:
            logger.info("ChromaDB is empty. Auto-ingesting knowledge base from data/knowledge_base...")
            from pathlib import Path
            kb_dir = Path("data/knowledge_base")
            if kb_dir.exists():
                chunks = rag_pipeline.ingest_directory(str(kb_dir))
                logger.info("Auto-ingested %d chunks successfully.", chunks)
            else:
                logger.warning("Knowledge base directory %s not found. Auto-ingestion skipped.", kb_dir)
    except Exception as e:
        logger.error("Auto-ingestion failed during startup: %s", e)

    logger.info("KrishiMitra AI — all services initialised, ready to serve requests.")

    yield  # Application runs here

    # ----------------------------------------------------------------
    # Shutdown: nothing to explicitly close for this stack, but the
    # hook exists for future use (e.g. closing a database connection).
    # ----------------------------------------------------------------
    logger.info("KrishiMitra AI — shutting down.")


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    docs_enabled = settings.api_docs_enabled
    app = FastAPI(
        title="KrishiMitra AI API",
        version="1.0.0",
        description=(
            "AI-powered smart farming advisor for small-scale Indian farmers. "
            "Powered by IBM Granite and Retrieval-Augmented Generation (RAG)."
        ),
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        lifespan=lifespan,
    )

    app.state.rate_limiter = SlidingWindowRateLimiter(
        max_requests=settings.RATE_LIMIT_REQUESTS,
        window_seconds=settings.RATE_LIMIT_WINDOW_SECONDS,
    )

    if "*" in settings.CORS_ORIGINS:
        logger.warning(
            "CORS_ORIGINS includes wildcard '*' — restrict to explicit frontend domains in production."
        )

    # Middleware order (each add_middleware wraps the outside of the previous one):
    # CORSMiddleware (outermost) -> SecurityHeadersMiddleware -> BodySizeLimitMiddleware -> Router
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=MAX_REQUEST_BODY_BYTES)
    app.add_middleware(SecurityHeadersMiddleware)

    # Allow the static frontend (and development servers) to call the API.
    # Credentials/cookies are disabled because auth uses the Authorization Bearer header.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Accept", "Authorization"],
    )

    # Register API routers under the versioned prefix
    from backend.app.api.routes.chat import router as chat_router
    from backend.app.api.routes.health import router as health_router
    from backend.app.api.routes.auth import router as auth_router

    app.include_router(chat_router, prefix="/api/v1")
    app.include_router(health_router, prefix="/api/v1")
    app.include_router(auth_router, prefix="/api/v1")

    # Global Exception Handler
    from fastapi import Request

    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.error(f"Unhandled exception on {request.url.path}: {exc}", exc_info=True)
        return JSONResponse(
            status_code=500,
            content={"message": "An unexpected error occurred. Please try again later."},
        )

    return app


# Module-level app instance used by uvicorn
app = create_app()
