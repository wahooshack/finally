"""Watchlist read route."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter

from app.db.core import read_watchlist
from app.market.quotes import quote_fields
from app.market.service import MarketData


def create_watchlist_router(market: MarketData, db_path: Path) -> APIRouter:
    """Create the watchlist router bound to the market and database path."""
    router = APIRouter(prefix="/api", tags=["watchlist"])

    @router.get("/watchlist")
    def get_watchlist() -> dict:
        """Return the watchlist in order, each row with the shared quote fields."""
        state_version, rows = read_watchlist(db_path)
        snap = market.snapshot()
        items = [
            {"ticker": ticker, "added_at": added_at, **quote_fields(snap, ticker)}
            for ticker, added_at in rows
        ]
        return {"state_version": state_version, "feed_status": market.feed_status, "items": items}

    return router
