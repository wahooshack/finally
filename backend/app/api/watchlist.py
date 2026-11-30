"""Watchlist read route."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter

from app.db.core import read_watchlist
from app.market.cache import PriceCache


def create_watchlist_router(cache: PriceCache, db_path: Path) -> APIRouter:
    """Create the watchlist router bound to the price cache and database path."""
    router = APIRouter(prefix="/api", tags=["watchlist"])

    @router.get("/watchlist")
    def get_watchlist() -> dict:
        """Return the watchlist in order with the latest cached price (null before a quote)."""
        state_version, rows = read_watchlist(db_path)
        items = [
            {"ticker": ticker, "added_at": added_at, "price": cache.get_price(ticker)}
            for ticker, added_at in rows
        ]
        return {"state_version": state_version, "items": items}

    return router
