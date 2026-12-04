"""Trade rollback and overlapping trades on separate connections (PLAN 12 Atomicity, audit F-3)."""

import sqlite3
import threading
import time
import uuid

import pytest

from app.db.core import init_db
from app.db.mutations import run_mutation
from app.portfolio.trading import Rejected, apply_trade
from tests.db.test_core import dump, execute
from tests.portfolio.test_trading import T, arrange, fresh

WAIT_S = 5
TRADE = "POST /api/portfolio/trade"
INSUFFICIENT_CASH = "Not enough cash to buy that much AAPL. Buy fewer shares."


@pytest.fixture
def path(tmp_path):
    init_db(tmp_path / "t.db", int(T * 1000))
    return tmp_path / "t.db"


def order(path, request_id, side, quantity, *, calls=None, hold=None, outcomes=None):
    """Run one AAPL trade through run_mutation as the route does; `hold` runs inside the lock."""

    def mutate(con):
        if calls is not None:
            calls.append(request_id)
        result = apply_trade(con, fresh(100.0), "AAPL", side, quantity, request_id, "trade")
        if outcomes is not None:
            outcomes[request_id] = result
        if hold is not None:
            hold()
        if isinstance(result, Rejected):
            return 400, {"detail": result.detail}
        return 200, result.body(request_id)

    return run_mutation(
        path,
        request_id=request_id,
        operation=TRADE,
        fields={"ticker": "AAPL", "side": side, "quantity": quantity},
        mutate=mutate,
        now_ms=int(T * 1000),
    )


def state(path):
    """Cash, version, positions, trade count, operation count and watchlist tickers."""
    cash, version = execute(path, "SELECT cash_balance, state_version FROM users_profile")[0]
    return (
        cash,
        version,
        execute(path, "SELECT ticker, quantity, avg_cost FROM positions ORDER BY ticker"),
        execute(path, "SELECT COUNT(*) FROM trades")[0][0],
        execute(path, "SELECT COUNT(*) FROM operation_requests")[0][0],
        [row[0] for row in execute(path, "SELECT ticker FROM watchlist ORDER BY ticker")],
    )


def contend(path, side, quantity):
    """Release two orders together; the first to enter holds the lock until the second is queued."""
    barrier = threading.Barrier(2)
    inside, release = threading.Event(), threading.Event()
    entered, results, outcomes = [], {}, {}

    def hold():
        if len(entered) == 1:
            inside.set()
            assert release.wait(WAIT_S)

    def run(request_id):
        barrier.wait(WAIT_S)
        results[request_id] = order(
            path, request_id, side, quantity, calls=entered, hold=hold, outcomes=outcomes
        )

    ids = [str(uuid.uuid4()), str(uuid.uuid4())]
    threads = [threading.Thread(target=run, args=(request_id,)) for request_id in ids]
    for thread in threads:
        thread.start()
    try:
        assert inside.wait(WAIT_S)
        time.sleep(0.05)
        while_held = list(entered)
    finally:
        release.set()
    for thread in threads:
        thread.join(WAIT_S)
    assert not any(thread.is_alive() for thread in threads)
    return results, outcomes, while_held


def test_failure_at_the_last_trade_write_rolls_back_everything_and_the_retry_fills_once(path):
    arrange(path, "AAPL", watched=False, held=True)
    execute(
        path,
        "CREATE TRIGGER boom BEFORE UPDATE OF state_version ON users_profile "
        "BEGIN SELECT RAISE(ABORT, 'injected'); END",
    )
    before = dump(path)
    request_id, calls = str(uuid.uuid4()), []
    with pytest.raises(sqlite3.DatabaseError):
        order(path, request_id, "buy", 1.0, calls=calls)
    assert dump(path) == before
    *rest, watched = state(path)
    assert rest == [10000.0, 0, [("AAPL", 1.0, 100.0)], 0, 0]
    assert "AAPL" not in watched

    execute(path, "DROP TRIGGER boom")
    status, body = order(path, request_id, "buy", 1.0, calls=calls)
    assert status == 200
    assert body["watchlist_added"] is True
    assert body["state_version"] == 1
    assert body["cash_balance"] == 9900.0
    assert body["position"]["quantity"] == 2.0
    assert order(path, request_id, "buy", 1.0, calls=calls) == (status, body)
    assert calls == [request_id, request_id]
    cash, version, positions, trades, operations, watched = state(path)
    assert (cash, version, positions, trades, operations) == (9900.0, 1, [("AAPL", 2.0, 100.0)], 1, 1)
    assert "AAPL" in watched


def test_overlapping_buys_cannot_overspend(path):
    results, outcomes, while_held = contend(path, "buy", 60.0)
    assert len(while_held) == 1
    assert sorted(status for status, _ in results.values()) == [200, 400]
    loser = next(rid for rid, (status, _) in results.items() if status == 400)
    assert isinstance(outcomes[loser], Rejected)
    assert outcomes[loser].code == "insufficient_cash"
    assert results[loser][1] == {"detail": INSUFFICIENT_CASH}
    cash, version, positions, trades, operations, _ = state(path)
    assert cash == 4000.0
    assert (version, positions, trades, operations) == (1, [("AAPL", 60.0, 100.0)], 1, 2)


@pytest.mark.parametrize(
    ("quantity", "positions", "cash"),
    [(40.0, [("AAPL", 20.0, 100.0)], 14000.0), (60.0, [], 16000.0)],
)
def test_overlapping_sells_cannot_oversell(path, quantity, positions, cash):
    arrange(path, "AAPL", watched=True, held=True, quantity=60.0)
    results, outcomes, while_held = contend(path, "sell", quantity)
    assert len(while_held) == 1
    assert sorted(status for status, _ in results.values()) == [200, 400]
    loser = next(rid for rid, (status, _) in results.items() if status == 400)
    assert outcomes[loser].code == "insufficient_shares"
    final_cash, version, final_positions, trades, operations, _ = state(path)
    assert final_cash == cash
    assert (version, final_positions, trades, operations) == (1, positions, 1, 2)
