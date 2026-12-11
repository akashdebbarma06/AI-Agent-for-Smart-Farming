"""
KrishiMitra AI — Health Check Route.

GET /api/v1/health
  Returns the operational status of the application and its components.
  Used by load balancers, monitoring tools, and the frontend to detect
  whether the backend is ready.
"""

from __future__ import annotations

from fastapi import APIRouter, Request

from backend.app.models.health import HealthStatus
from backend.app.utils.logger import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/health", tags=["Health"])


@router.get(
    "",
    response_model=HealthStatus,
    summary="Health check",
    description="Returns minimal operational status and indexed chunk count.",
)
async def health(request: Request) -> HealthStatus:
    """Check that the application and its dependencies are operational."""
    chunk_count = 0
    chroma_ok = False
    granite_ok = False

    # Check that ChromaDB is reachable and read the indexed chunk count
    try:
        rag_pipeline = request.app.state.rag_pipeline
        chunk_count = int(rag_pipeline._retriever._vector_store.count)
        chroma_ok = True
    except Exception as exc:  # noqa: BLE001
        logger.warning("Health check — ChromaDB error: %s", exc)

    # Check that GraniteService is configured
    try:
        granite_service = request.app.state.granite_service
        granite_ok = granite_service is not None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Health check — Granite config error: %s", exc)

    overall_status = "ok" if (chroma_ok and granite_ok) else "degraded"

    return HealthStatus(
        status=overall_status,
        chunks_indexed=chunk_count,
    )
