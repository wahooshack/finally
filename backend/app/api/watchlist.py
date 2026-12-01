"""Watchlist routes: the read, the add and the remove."""

from __future__ import annotations

import asyncio
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from app.api.fields import Ticker
from app.db.core import read_watchlist
from app.db.mutations import add_to_watchlist, remove_from_watchlist, run_mutation
from app.market.quotes import quote_fields
from app.market.service import MarketData


class AddTicker(BaseModel):
    """POST /api/watchlist body."""

    model_config = ConfigDict(extra="forbid")

    request_id: UUID
    ticker: Ticker


def only_request_id(request: Request) -> None:
    """Reject a query key other than request_id, as the POST body forbids extra fields."""
    if request.query_params.keys() - {"request_id"}:
        error = {
            "type": "extra_forbidden",
            "loc": ("query", "extra"),
            "msg": "Extra inputs are not permitted",
        }
        raise RequestValidationError([error])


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

    @router.post("/watchlist")
    async def add_watchlist(body: AddTicker) -> JSONResponse:
        """Add a ticker; the subscription follows the commit through the reconcile loop."""
        request_id = str(body.request_id)
        now_ms = int(market.now() * 1000)

        def mutate(con):
            status, version = add_to_watchlist(con, body.ticker, now_ms)
            return 200, {
                "request_id": request_id,
                "ticker": body.ticker,
                "status": status,
                "state_version": version,
            }

        status, response = await asyncio.to_thread(
            run_mutation,
            db_path,
            request_id=request_id,
            operation="POST /api/watchlist",
            fields={"ticker": body.ticker},
            mutate=mutate,
            now_ms=now_ms,
        )
        market.nudge()
        return JSONResponse(response, status_code=status)

    @router.delete("/watchlist/{ticker}", dependencies=[Depends(only_request_id)])
    async def remove_watchlist(ticker: Ticker, request_id: UUID) -> JSONResponse:
        """Remove a ticker; the source hears of it through the reconcile loop, which keeps held ones."""
        request_id = str(request_id)
        now_ms = int(market.now() * 1000)

        def mutate(con):
            version = remove_from_watchlist(con, ticker)
            if version is None:
                return 404, {"detail": f"{ticker} is not on the watchlist"}
            return 200, {
                "request_id": request_id,
                "ticker": ticker,
                "status": "removed",
                "state_version": version,
            }

        status, response = await asyncio.to_thread(
            run_mutation,
            db_path,
            request_id=request_id,
            operation="DELETE /api/watchlist/{ticker}",
            fields={"ticker": ticker},
            mutate=mutate,
            now_ms=now_ms,
        )
        market.nudge()
        return JSONResponse(response, status_code=status)

    return router
