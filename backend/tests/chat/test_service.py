"""run_chat end to end over a real database and price cache, with the model call replaced."""

import json
import sqlite3
import uuid

import pytest

from app.chat import service
from app.chat.summary import FAILED_TEXT
from app.db.core import init_db
from app.market.cache import PriceCache
from app.market.service import MarketData
from tests.api.test_watchlist import SilentSource
from tests.db.test_core import execute
from tests.manual_clock import ManualClock

NOW = 1_763_305_200_000


async def no_tracked():
    return set()


@pytest.fixture
def setup(tmp_path):
    path = tmp_path / "f.db"
    init_db(path, NOW)
    cache = PriceCache(ManualClock())
    for ticker in ("AAPL", "MSFT", "NFLX"):
        cache.update(ticker, 100.0)
    return path, MarketData(cache, SilentSource(cache), no_tracked)


def model_says(monkeypatch, message, *actions):
    async def propose(messages, held):
        return json.dumps({"message": message, "actions": list(actions)})

    monkeypatch.setattr(service, "propose", propose)


def trade(ticker, side, quantity):
    return {"type": "trade", "ticker": ticker, "side": side, "quantity": quantity}


def hold(path, ticker, quantity):
    execute(path, "INSERT INTO positions (user_id, ticker, quantity, avg_cost, updated_at) "
                  "VALUES ('default', ?, ?, 100.0, '2026-11-16T15:00:00.000Z')", (ticker, quantity))


async def chat(setup, message="go", request_id=None):
    path, market = setup
    return await service.run_chat(path, market, request_id or str(uuid.uuid4()), message)


def statuses(body):
    return [a["status"] for a in body["actions"]]


async def test_sell_then_buy_in_order(setup, monkeypatch):
    hold(setup[0], "AAPL", 2.0)
    model_says(monkeypatch, "Rotate.", trade("AAPL", "sell", 2), trade("MSFT", "buy", 1))
    status, body = await chat(setup)
    assert status == 200
    assert statuses(body) == ["executed", "executed"]
    assert body["status"] == "completed"
    assert [a["action_id"] for a in body["actions"]] == ["a0", "a1"]
    rows = execute(setup[0], "SELECT ticker, side, action_id FROM trades ORDER BY executed_at, action_id")
    assert rows == [("AAPL", "sell", "a0"), ("MSFT", "buy", "a1")]


async def test_add_then_buy_untracked(setup, monkeypatch):
    model_says(monkeypatch, "Adding.", {"type": "watchlist_add", "ticker": "amd"}, trade("AMD", "buy", 1))
    _, body = await chat(setup)
    assert statuses(body) == ["executed", "rejected"]
    assert body["actions"][0]["result"]["status"] == "added"
    assert body["actions"][1]["error"]["code"] == "quote_unavailable"
    assert body["status"] == "partial"


async def test_rejected_middle_then_success(setup, monkeypatch):
    model_says(monkeypatch, "Buy.", trade("AAPL", "buy", 1e9), trade("AAPL", "buy", 1))
    _, body = await chat(setup)
    assert statuses(body) == ["rejected", "executed"]
    assert body["actions"][0]["error"]["code"] == "insufficient_cash"
    assert body["actions"][1]["result"]["price"] == 100.0


async def test_impossible_actions_recorded(setup, monkeypatch):
    model_says(monkeypatch, "Trade.", trade("TSLA", "sell", 1), trade("ZZZZ", "buy", 1))
    _, body = await chat(setup)
    codes = [a["error"]["code"] for a in body["actions"]]
    assert codes == ["insufficient_shares", "not_tracked"]
    assert body["status"] == "failed"
    for action in body["actions"]:
        assert action["error"]["detail"] in body["message"]


async def test_remove_missing_ticker_is_watchlist_not_found(setup, monkeypatch):
    model_says(monkeypatch, "Remove.", {"type": "watchlist_remove", "ticker": "ZZZZ"})
    _, body = await chat(setup)
    assert body["actions"][0]["error"]["code"] == "watchlist_not_found"


async def test_unexpected_error_skips_rest(setup, monkeypatch):
    model_says(monkeypatch, "Buy three.", *[trade("AAPL", "buy", 1)] * 3)
    real = service.apply_trade
    calls = []

    def flaky(*args):
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("injected")
        return real(*args)

    monkeypatch.setattr(service, "apply_trade", flaky)
    _, body = await chat(setup)
    assert statuses(body) == ["executed", "rejected", "skipped"]
    assert body["actions"][1]["error"]["code"] == "internal_error"
    assert body["status"] == "partial"
    assert execute(setup[0], "SELECT COUNT(*) FROM trades")[0][0] == 1


async def test_provider_failure_persisted(setup, monkeypatch):
    async def propose(messages, held):
        raise TimeoutError("deadline")

    monkeypatch.setattr(service, "propose", propose)
    request_id = str(uuid.uuid4())
    status, body = await chat(setup, request_id=request_id)
    assert (status, body) == (200, {"request_id": request_id, "status": "failed", "message": FAILED_TEXT, "actions": []})
    assert await chat(setup, request_id=request_id) == (200, body)
    (row,) = execute(setup[0], "SELECT status, content FROM chat_messages WHERE role = 'assistant'")
    assert row == ("failed", FAILED_TEXT)


async def test_invalid_plan_executes_nothing(setup, monkeypatch):
    model_says(monkeypatch, "Too many.", *[trade("AAPL", "buy", 1)] * 11)
    _, body = await chat(setup)
    assert body["status"] == "failed"
    assert body["actions"] == []
    assert execute(setup[0], "SELECT COUNT(*) FROM trades")[0][0] == 0


async def test_model_claim_ignored(setup, monkeypatch):
    model_says(monkeypatch, "Bought 1000 AAPL!", trade("AAPL", "buy", 1000))
    _, body = await chat(setup)
    assert "Bought 1000" not in body["message"]
    assert "rejected" in body["message"]


async def test_analysis_only_shows_model_message(setup, monkeypatch):
    model_says(monkeypatch, "You hold only cash.")
    _, body = await chat(setup)
    assert (body["status"], body["message"], body["actions"]) == ("completed", "You hold only cash.", [])


async def test_replay_runs_nothing(setup, monkeypatch):
    model_says(monkeypatch, "Buy.", trade("AAPL", "buy", 1))
    request_id = str(uuid.uuid4())
    first = await chat(setup, request_id=request_id)
    second = await chat(setup, request_id=request_id)
    assert first == second
    assert execute(setup[0], "SELECT COUNT(*) FROM trades")[0][0] == 1


async def test_failed_journal_write_fails_the_request_and_frees_chat(setup, monkeypatch):
    model_says(monkeypatch, "Buy one.", trade("AAPL", "buy", 1))
    real = service.journal.finalize
    calls = []

    def locked_once(*args):
        calls.append(1)
        if len(calls) == 1:
            raise sqlite3.OperationalError("database is locked")
        return real(*args)

    monkeypatch.setattr(service.journal, "finalize", locked_once)
    request_id = str(uuid.uuid4())
    status, body = await chat(setup, request_id=request_id)
    assert status == 200
    assert body["status"] == "failed"
    assert statuses(body) == ["executed"]
    assert execute(setup[0], "SELECT COUNT(*) FROM trades")[0][0] == 1
    assert await chat(setup, request_id=request_id) == (200, body)

    model_says(monkeypatch, "Nothing to do.")
    status, after = await chat(setup)
    assert (status, after["status"]) == (200, "completed")
