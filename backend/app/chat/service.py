"""One chat request (PLAN 9): journal, context, model, validated plan, ordered actions, final response.

No database transaction is open while the model is awaited; each action commits on its own.
"""

from __future__ import annotations

import asyncio
import logging
import sqlite3
from pathlib import Path

from app.chat import journal
from app.chat.context import build_messages
from app.chat.plan import Action, Plan, Trade, WatchlistAdd, parse_plan
from app.chat.provider import propose
from app.chat.summary import FAILED_TEXT, completion_text, final_status
from app.db.mutations import add_to_watchlist, remove_from_watchlist
from app.market.service import MarketData
from app.portfolio.trading import Rejected, apply_trade

log = logging.getLogger(__name__)


def _planned(plan: Plan) -> list[dict]:
    return [{"action_id": f"a{i}", **a.model_dump()} for i, a in enumerate(plan.actions)]


def _mutation(market: MarketData, request_id: str, action_id: str, action: Action):
    """The write for one action, returning its {status, result, error} update."""

    def mutate(con: sqlite3.Connection) -> dict:
        ticker = action.ticker
        if isinstance(action, Trade):
            outcome = apply_trade(
                con, market.capture_quote(ticker), ticker, action.side, action.quantity, request_id, action_id
            )
            if isinstance(outcome, Rejected):
                return {"status": "rejected", "result": None, "error": {"code": outcome.code, "detail": outcome.detail}}
            result = {"trade_id": outcome.trade["id"], "price": outcome.trade["price"], "state_version": outcome.state_version}
            return {"status": "executed", "result": result, "error": None}
        if isinstance(action, WatchlistAdd):
            status, version = add_to_watchlist(con, ticker, int(market.now() * 1000))
            return {"status": "executed", "result": {"status": status, "state_version": version}, "error": None}
        version = remove_from_watchlist(con, ticker)
        if version is None:
            error = {"code": "watchlist_not_found", "detail": f"{ticker} is not on the watchlist."}
            return {"status": "rejected", "result": None, "error": error}
        return {"status": "executed", "result": {"status": "removed", "state_version": version}, "error": None}

    return mutate


async def _plan(db_path: Path, market: MarketData, request_id: str, message: str) -> Plan:
    prior = await asyncio.to_thread(journal.read_messages, db_path, 21)
    prior = [m for m in prior if m["request_id"] != request_id]
    messages, held = await asyncio.to_thread(build_messages, db_path, market, prior, message)
    return parse_plan(await propose(messages, held))


async def _execute(db_path: Path, market: MarketData, request_id: str, plan: Plan) -> list[dict]:
    """Run actions in order; an unexpected error records internal_error and skips the rest."""
    planned = _planned(plan)
    await asyncio.to_thread(journal.write_plan, db_path, request_id, planned)
    recorded = []
    for entry, action in zip(planned, plan.actions, strict=True):
        mutate = _mutation(market, request_id, entry["action_id"], action)
        try:
            recorded.append(await asyncio.to_thread(journal.run_action, db_path, request_id, entry["action_id"], mutate))
        except Exception:
            log.exception("chat action %s of %s failed", entry["action_id"], request_id)
            await asyncio.to_thread(journal.fail_remaining, db_path, request_id, entry["action_id"])
            return (await asyncio.to_thread(journal.read_messages, db_path, 2))[-1]["actions"]
    return recorded


async def run_chat(db_path: Path, market: MarketData, request_id: str, message: str) -> tuple[int, dict]:
    """Run one chat request end to end and return the HTTP status and body."""
    opened = await asyncio.to_thread(journal.open_request, db_path, request_id, message, int(market.now() * 1000))
    if isinstance(opened, journal.Replied):
        return opened.status, opened.body
    try:
        return await _run(db_path, market, request_id, message)
    except Exception:
        log.exception("chat request %s stopped by an internal error", request_id)
        return 200, await asyncio.to_thread(journal.fail_request, db_path, request_id)


async def _run(db_path: Path, market: MarketData, request_id: str, message: str) -> tuple[int, dict]:
    """Plan, execute and finalize an opened request."""
    try:
        plan = await _plan(db_path, market, request_id, message)
    except Exception:
        log.exception("chat request %s failed before any action", request_id)
        body = {"request_id": request_id, "status": "failed", "message": FAILED_TEXT, "actions": []}
        await asyncio.to_thread(journal.finalize, db_path, request_id, FAILED_TEXT, "failed", body)
        return 200, body
    actions = await _execute(db_path, market, request_id, plan)
    status, text = final_status(actions), completion_text(plan.message, actions)
    body = {"request_id": request_id, "status": status, "message": text, "actions": actions}
    await asyncio.to_thread(journal.finalize, db_path, request_id, text, status, body)
    market.nudge()
    return 200, body
