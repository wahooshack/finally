"""Portfolio valuation over one quote snapshot (PLAN section 6).

Pure: no I/O and no clock beyond the snapshot. The same function serves the REST
read, the portfolio snapshots and the chat context.
"""

from __future__ import annotations

import math
from collections.abc import Iterable

from app.market.cache import CacheSnapshot
from app.market.quotes import quote_fields

INITIAL_BALANCE = 10000.0
_SEVERITY = {"fresh": 0, "stale": 1, "unavailable": 2}


def value_position(ticker: str, quantity: float, avg_cost: float, snap: CacheSnapshot) -> dict:
    """One holding: indicative values from the last price, all four null without a quote."""
    q = snap.quote(ticker)
    row = {"ticker": ticker, "quantity": quantity, "avg_cost": avg_cost}
    if q is None:
        row.update(current_price=None, market_value=None, unrealized_pnl=None, pnl_percent=None)
    else:
        market_value = quantity * q.price
        row.update(
            current_price=q.price,
            market_value=market_value,
            unrealized_pnl=market_value - quantity * avg_cost,
            pnl_percent=(q.price - avg_cost) / avg_cost * 100,
        )
    row["quote"] = quote_fields(snap, ticker)
    return row


def value_portfolio(
    cash: float, positions: Iterable[tuple[str, float, float]], snap: CacheSnapshot
) -> dict:
    """Value cash and holdings against one snapshot; no holding is dropped or valued at zero.

    The aggregate status is the worst holding status. total_value and profit are
    null unless it is fresh.
    """
    rows = [value_position(t, q, c, snap) for t, q, c in sorted(positions)]
    status = max((r["quote"]["status"] for r in rows), key=_SEVERITY.__getitem__, default="fresh")
    total = math.fsum([cash, *(r["market_value"] for r in rows)]) if status == "fresh" else None
    return {
        "cash_balance": cash,
        "total_value": total,
        "profit": None if total is None else total - INITIAL_BALANCE,
        "valuation_status": status,
        "positions": rows,
    }
