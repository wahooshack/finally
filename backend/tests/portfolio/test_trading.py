"""apply_trade over a real connection: arithmetic, check order and the all-or-nothing rejection."""

import pytest

from app.db.core import connect, init_db
from app.market.service import ExecutionQuote
from app.portfolio.trading import Executed, Rejected, apply_trade

T = 1_800_000_000.0


@pytest.fixture
def path(tmp_path):
    init_db(tmp_path / "t.db", int(T * 1000))
    return tmp_path / "t.db"


def fresh(price):
    return ExecutionQuote(price, T, T, "fresh", T)


def trade(path, ticker, side, quantity, quote, action_id="trade"):
    con = connect(path)
    try:
        con.execute("BEGIN IMMEDIATE")
        result = apply_trade(con, quote, ticker, side, quantity, "req-1", action_id)
        con.execute("COMMIT")
        return result
    finally:
        con.close()


def state(path):
    con = connect(path)
    try:
        return (
            con.execute("SELECT cash_balance, state_version FROM users_profile").fetchone(),
            con.execute("SELECT ticker, quantity, avg_cost FROM positions").fetchall(),
            con.execute("SELECT COUNT(*) FROM trades").fetchone()[0],
        )
    finally:
        con.close()


def test_buy_updates_cash_position_trade_and_version(path):
    result = trade(path, "AAPL", "buy", 1.0, fresh(190.5))
    assert isinstance(result, Executed)
    assert state(path) == ((9809.5, 1), [("AAPL", 1.0, 190.5)], 1)
    assert set(result.body("req-1")) == {
        "request_id", "status", "state_version", "trade", "cash_balance", "position", "watchlist_added",
    }
    assert result.body("req-1")["trade"]["total"] == 190.5
    con = connect(path)
    assert con.execute("SELECT action_id FROM trades").fetchone() == ("trade",)
    con.close()


def test_second_buy_weights_average_and_sells_keep_it(path):
    trade(path, "AAPL", "buy", 1.0, fresh(190.5))
    trade(path, "AAPL", "buy", 1.0, fresh(200.0), action_id="a1")
    assert state(path)[1] == [("AAPL", 2.0, 195.25)]
    trade(path, "AAPL", "sell", 0.5, fresh(210.0), action_id="a2")
    assert state(path)[1] == [("AAPL", 1.5, 195.25)]


def test_exact_liquidation_deletes_the_position(path):
    trade(path, "AAPL", "buy", 1.5, fresh(100.0))
    result = trade(path, "AAPL", "sell", 1.5, fresh(100.0), action_id="a1")
    assert result.position is None
    assert state(path)[1] == []


def test_rejections_name_the_reason_and_change_nothing(path):
    before = state(path)
    assert trade(path, "PYPL", "buy", 1.0, fresh(10.0)) == Rejected(
        "not_tracked", "PYPL is not on the watchlist. Add it and wait for a quote."
    )
    assert trade(path, "MSFT", "sell", 1.0, fresh(10.0)) == Rejected(
        "insufficient_shares", "You hold no MSFT. Choose a ticker you own."
    )
    assert trade(path, "AAPL", "buy", 1.0, ExecutionQuote(None, None, None, "unavailable", T)).code == "quote_unavailable"
    assert trade(path, "AAPL", "buy", 1.0, ExecutionQuote(10.0, T, T, "stale", T)).code == "quote_stale"
    assert trade(path, "AAPL", "buy", 101.0, fresh(100.0)).code == "insufficient_cash"
    assert state(path) == before


def test_sell_more_than_held_is_rejected(path):
    trade(path, "AAPL", "buy", 1.0, fresh(100.0))
    result = trade(path, "AAPL", "sell", 2.0, fresh(100.0), action_id="a1")
    assert result == Rejected("insufficient_shares", "Not enough AAPL to sell. Sell fewer or use Sell all.")
    assert state(path)[1] == [("AAPL", 1.0, 100.0)]
