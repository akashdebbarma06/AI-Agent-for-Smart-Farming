"""
KrishiMitra AI — Health check response model.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class HealthStatus(BaseModel):
    """Response shape for the /api/v1/health endpoint."""

    status: str = Field(
        description="Overall service status ('ok' when components are ready; 'degraded' otherwise).",
    )
    chunks_indexed: int = Field(
        default=0,
        ge=0,
        description="Number of knowledge-base chunks indexed in the vector store.",
    )
