"""The one trade function. It runs inside the caller's write transaction on the given connection."""

from __future__ import annotations

import math
import sqlite3
import uuid
from dataclasses import dataclass

from app.db.mutations import insert_watch_row
from app.market.clock import iso_ms
from app.market.service import ExecutionQuote


@dataclass(frozen=True)
class Rejected:
    """A business rejection; all checks run before the first write, so nothing was changed."""

    code: str
    detail: str


@dataclass(frozen=True)
class Executed:
    """A committed-to-be fill: the trade row, the new cash and position, the new state version."""

    trade: dict
    cash_balance: float
    position: dict | None
    watchlist_added: bool
    state_version: int

    def body(self, request_id: str) -> dict:
        """The PLAN section 8 trade response."""
        return {
            "request_id": request_id,
            "status": "executed",
            "state_version": self.state_version,
            "trade": self.trade,
            "cash_balance": self.cash_balance,
            "position": self.position,
            "watchlist_added": self.watchlist_added,
        }


def _check(
    con: sqlite3.Connection, quote: ExecutionQuote, ticker: str, side: str, quantity: float
) -> tuple[float, float, float] | Rejected:
    """Run the PLAN 6 checks in order; return (held, avg_cost, cash) or the first rejection."""
    row = con.execute(
        "SELECT quantity, avg_cost FROM positions WHERE user_id = 'default' AND ticker = ?",
        (ticker,),
    ).fetchone()
    held, avg_cost = row if row else (0.0, 0.0)
    if side == "buy" and row is None:
        listed = con.execute(
            "SELECT 1 FROM watchlist WHERE user_id = 'default' AND ticker = ?", (ticker,)
        ).fetchone()
        if listed is None:
            return Rejected("not_tracked", f"{ticker} is not on the watchlist. Add it and wait for a quote.")
    if side == "sell" and row is None:
        return Rejected("insufficient_shares", f"You hold no {ticker}. Choose a ticker you own.")
    if quote.status == "unavailable":
        return Rejected("quote_unavailable", f"No quote for {ticker} yet. Wait for a price, then retry.")
    if quote.status == "stale":
        return Rejected("quote_stale", f"The {ticker} quote is stale. Wait for a fresh price, then retry.")
    (cash,) = con.execute(
        "SELECT cash_balance FROM users_profile WHERE user_id = 'default'"
    ).fetchone()
    if side == "buy" and quantity * quote.price > cash:
        return Rejected("insufficient_cash", f"Not enough cash to buy that much {ticker}. Buy fewer shares.")
    if side == "sell" and quantity > held:
        return Rejected("insufficient_shares", f"Not enough {ticker} to sell. Sell fewer or use Sell all.")
    return held, avg_cost, cash


def _fill(
    side: str, held: float, avg_cost: float, cash: float, quantity: float, price: float
) -> tuple[float, float, float, float] | Rejected:
    """New (quantity, avg_cost, cash, total) for a fill, or a rejection when a value would not change.

    A zero new quantity means exact liquidation. Comparisons are exact: no tolerance
    ever grants buying power or shares, and nothing is rounded.
    """
    total = quantity * price
    if side == "buy":
        new_quantity = held + quantity
        new_avg = (held * avg_cost + total) / new_quantity
        new_cash = cash - total
    else:
        new_quantity = 0.0 if quantity == held else held - quantity
        new_avg = avg_cost
        new_cash = cash + total
    values = (total, new_quantity, new_avg, new_cash)
    unchanged = new_cash == cash or (new_quantity == held and quantity != held)
    if not all(math.isfinite(v) for v in values) or unchanged or (new_quantity > 0 and new_avg <= 0):
        return Rejected("invalid_quantity", "Quantity too small to change the balance. Increase it.")
    return new_quantity, new_avg, new_cash, total


def apply_trade(
    con: sqlite3.Connection,
    quote: ExecutionQuote,
    ticker: str,
    side: str,
    quantity: float,
    request_id: str,
    action_id: str,
) -> Executed | Rejected:
    """Fill one market order at the captured quote, or return the first rejection with nothing written."""
    checked = _check(con, quote, ticker, side, quantity)
    if isinstance(checked, Rejected):
        return checked
    held, avg_cost, cash = checked
    price = quote.price
    filled = _fill(side, held, avg_cost, cash, quantity, price)
    if isinstance(filled, Rejected):
        return filled
    new_quantity, new_avg, cash, total = filled
    stamp = iso_ms(quote.now)
    watchlist_added = False
    if new_quantity == 0.0:
        con.execute("DELETE FROM positions WHERE user_id = 'default' AND ticker = ?", (ticker,))
        position = None
    else:
        con.execute(
            "INSERT INTO positions (user_id, ticker, quantity, avg_cost, updated_at) "
            "VALUES ('default', ?, ?, ?, ?) ON CONFLICT (user_id, ticker) DO UPDATE SET "
            "quantity = excluded.quantity, avg_cost = excluded.avg_cost, updated_at = excluded.updated_at",
            (ticker, new_quantity, new_avg, stamp),
        )
        position = {"ticker": ticker, "quantity": new_quantity, "avg_cost": new_avg}
    if side == "buy":
        listed = con.execute(
            "SELECT 1 FROM watchlist WHERE user_id = 'default' AND ticker = ?", (ticker,)
        ).fetchone()
        if listed is None:
            insert_watch_row(con, ticker, int(quote.now * 1000))
            watchlist_added = True
    con.execute("UPDATE users_profile SET cash_balance = ? WHERE user_id = 'default'", (cash,))
    trade = {
        "id": str(uuid.uuid4()),
        "ticker": ticker,
        "side": side,
        "quantity": quantity,
        "price": price,
        "total": total,
        "executed_at": stamp,
        "quoted_at": iso_ms(quote.quoted_at),
        "fetched_at": iso_ms(quote.fetched_at),
    }
    con.execute(
        "INSERT INTO trades (id, user_id, ticker, side, quantity, price, quoted_at, fetched_at, "
        "request_id, action_id, executed_at) VALUES (?, 'default', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (trade["id"], ticker, side, quantity, price, trade["quoted_at"], trade["fetched_at"],
         request_id, action_id, stamp),
    )
    (version,) = con.execute(
        "UPDATE users_profile SET state_version = state_version + 1 "
        "WHERE user_id = 'default' RETURNING state_version"
    ).fetchone()
    return Executed(trade, cash, position, watchlist_added, version)
