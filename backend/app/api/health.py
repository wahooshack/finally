"""Health route."""

from __future__ import annotations

from fastapi import APIRouter

from app.market.service import MarketData


def create_health_router(market: MarketData) -> APIRouter:
    """Create the health router; it reads memory only, never the database."""
    router = APIRouter(prefix="/api", tags=["system"])

    @router.get("/health")
    async def get_health() -> dict:
        """Report process, market mode, feed condition and session."""
        return {
            "status": "ok",
            "market_mode": market.market_mode,
            "feed_status": market.feed_status,
            "session_id": market.session_id,
        }

    return router
