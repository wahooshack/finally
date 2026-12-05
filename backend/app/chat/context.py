"""The prompt: system guidance with live portfolio and watchlist, bounded history, then the user message."""

from __future__ import annotations

import json
from itertools import groupby
from pathlib import Path

from app.db.core import read_portfolio, read_watchlist
from app.portfolio.valuation import value_portfolio

HISTORY_MESSAGES = 20
HISTORY_LIMIT_CHARS = 32000

SYSTEM_PROMPT = (
    "You are FinAlly, an AI trading assistant inside a simulated trading terminal with fake money. "
    "Analyze portfolio composition, risk concentration and profit and loss. Suggest trades with reasoning, "
    "execute trades when the user asks or agrees, and manage the watchlist proactively. "
    "Be concise and data-driven. Always respond with the JSON plan only: a message and an ordered list of actions. "
    "Actions are proposals until the backend executes them; never claim an action succeeded. "
    "Use each quote's status: only fresh quotes can be traded, and a ticker must be on the watchlist "
    "or held before it can be bought. Use the recorded outcomes of earlier requests when reasoning."
)


def _render(row: dict) -> dict:
    """One stored message as a prompt message; an assistant reply carries its recorded outcomes."""
    content = row["content"]
    if row["role"] == "assistant" and row["actions"]:
        content += "\nRecorded outcomes: " + json.dumps(row["actions"])
    return {"role": row["role"], "content": content}


def history_messages(rows: list[dict]) -> list[dict]:
    """The latest whole request pairs, at most 20 messages and 32,000 characters, oldest pairs dropped first."""
    groups = [[_render(r) for r in group] for _, group in groupby(rows, key=lambda r: r["request_id"])]
    kept: list[list[dict]] = []
    count = chars = 0
    for group in reversed(groups):
        size = sum(len(m["content"]) for m in group)
        if count + len(group) > HISTORY_MESSAGES or chars + size > HISTORY_LIMIT_CHARS:
            break
        kept.insert(0, group)
        count += len(group)
        chars += size
    return [message for group in kept for message in group]


def _portfolio(db_path: Path, snap) -> tuple[dict, frozenset[str]]:
    """Valued portfolio with each holding's quote reduced to its status, and the held tickers."""
    _, cash, rows = read_portfolio(db_path)
    valued = value_portfolio(cash, rows, snap)
    for position in valued["positions"]:
        position["quote_status"] = position.pop("quote")["status"]
    return valued, frozenset(t for t, _, _ in rows)


def build_messages(db_path: Path, market, prior: list[dict], user_message: str) -> tuple[list[dict], frozenset[str]]:
    """[system, *history, user] and the held tickers, all read against one quote snapshot."""
    snap = market.snapshot()
    portfolio, held = _portfolio(db_path, snap)
    _, rows = read_watchlist(db_path)
    watchlist = [
        {"ticker": t, "price": q.price if (q := snap.quote(t)) else None, "status": snap.status(t)}
        for t, _ in rows
    ]
    system = f"{SYSTEM_PROMPT}\n\nPortfolio: {json.dumps(portfolio)}\nWatchlist: {json.dumps(watchlist)}"
    return [
        {"role": "system", "content": system},
        *history_messages(prior),
        {"role": "user", "content": user_message},
    ], held
