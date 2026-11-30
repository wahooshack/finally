"""Health route."""

from __future__ import annotations

from fastapi import APIRouter


def create_health_router() -> APIRouter:
    """Create the health router."""
    router = APIRouter(prefix="/api", tags=["system"])

    @router.get("/health")
    def get_health() -> dict:
        """Report that the process is up."""
        return {"status": "ok"}

    return router
