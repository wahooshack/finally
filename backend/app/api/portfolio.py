"""Portfolio routes: the read and the trade."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StrictFloat

from app.api.fields import Ticker
from app.db.core import read_history, read_portfolio, read_trades
from app.db.mutations import run_mutation
from app.market.clock import iso_ms
from app.market.service import MarketData
from app.portfolio.trading import Rejected, apply_trade
from app.portfolio.valuation import value_portfolio

HISTORY_WINDOW_S = 24 * 3600
INITIAL_BALANCE = 10000.0

class TradeRequest(BaseModel):
    """POST /api/portfolio/trade body."""

    model_config = ConfigDict(extra="forbid")

    request_id: UUID
    ticker: Ticker
    side: Literal["buy", "sell"]
    quantity: Annotated[StrictFloat, Field(gt=0, le=1e12, allow_inf_nan=False)]


def create_portfolio_router(market: MarketData, db_path: Path) -> APIRouter:
    """Create the portfolio router bound to the market and database path."""
    router = APIRouter(prefix="/api", tags=["portfolio"])

    @router.get("/portfolio")
    def get_portfolio() -> dict:
        """Cash, positions and valuation against one quote snapshot taken after the read."""
        version, cash, rows = read_portfolio(db_path)
        snap = market.snapshot()
        return {
            "state_version": version,
            "as_of": iso_ms(snap.now),
            **value_portfolio(cash, rows, snap),
        }

    @router.get("/portfolio/history")
    def get_history() -> dict:
        """Snapshots from the last 24 hours of server time, nulls kept as chart gaps."""
        cutoff = iso_ms(market.now() - HISTORY_WINDOW_S)
        return {
            "metric": "total_value",
            "currency": "USD",
            "initial_balance": INITIAL_BALANCE,
            "points": read_history(db_path, cutoff),
        }

    @router.get("/portfolio/trades")
    def get_trades() -> dict:
        """The latest 50 trades, newest first; total is quantity times fill price, as at execution."""
        version, trades = read_trades(db_path)
        return {
            "state_version": version,
            "trades": [{**t, "total": t["quantity"] * t["price"]} for t in trades],
        }

    @router.post("/portfolio/trade")
    async def trade(body: TradeRequest) -> JSONResponse:
        """Fill one market order at a quote captured inside the write transaction."""
        request_id = str(body.request_id)
        now_ms = int(market.now() * 1000)

        def mutate(con):
            result = apply_trade(
                con, market.capture_quote(body.ticker), body.ticker, body.side,
                body.quantity, request_id, "trade",
            )
            if isinstance(result, Rejected):
                return 400, {"detail": result.detail}
            return 200, result.body(request_id)

        status, response = await asyncio.to_thread(
            run_mutation,
            db_path,
            request_id=request_id,
            operation="POST /api/portfolio/trade",
            fields={"ticker": body.ticker, "side": body.side, "quantity": body.quantity},
            mutate=mutate,
            now_ms=now_ms,
        )
        market.nudge()
        return JSONResponse(response, status_code=status)

    return router
