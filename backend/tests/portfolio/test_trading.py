"""apply_trade over a real connection: arithmetic, check order and the all-or-nothing rejection."""

import math

import pytest

from app.db.core import connect, init_db
from app.market.service import ExecutionQuote
from app.portfolio.trading import Executed, Rejected, apply_trade
from tests.db.test_core import execute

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


LONG = "ABCDEFGHIJ"
PRECISION = "Quantity too small to change the balance. Increase it."
QUOTES = {
    "fresh": ExecutionQuote(100.0, T, T, "fresh", T),
    "stale": ExecutionQuote(100.0, T, T, "stale", T),
    "unavailable": ExecutionQuote(None, None, None, "unavailable", T),
}


def tables(path):
    """Whole-table snapshots of everything a trade may touch."""
    return tuple(
        execute(path, f"SELECT * FROM {name} ORDER BY 1, 2")
        for name in ("users_profile", "positions", "trades", "watchlist")
    )


def arrange(path, ticker, *, watched, held, quantity=1.0, avg_cost=100.0):
    """Put one ticker into the wanted watched and held state."""
    execute(path, "DELETE FROM watchlist WHERE ticker = ?", (ticker,))
    execute(path, "DELETE FROM positions WHERE ticker = ?", (ticker,))
    if watched:
        execute(
            path,
            "INSERT INTO watchlist (user_id, ticker, added_at) VALUES ('default', ?, '2026-01-01T00:00:00.000Z')",
            (ticker,),
        )
    if held:
        execute(
            path,
            "INSERT INTO positions (user_id, ticker, quantity, avg_cost, updated_at) "
            "VALUES ('default', ?, ?, ?, '2026-01-01T00:00:00.000Z')",
            (ticker, quantity, avg_cost),
        )


def first_failure(side, watched, held, status, fits):
    """The PLAN section 6 order: ticker state, quote, then cash or shares."""
    if side == "buy" and not (watched or held):
        return "not_tracked"
    if side == "sell" and not held:
        return "insufficient_shares"
    if status != "fresh":
        return f"quote_{status}"
    if not fits:
        return "insufficient_cash" if side == "buy" else "insufficient_shares"
    return "executed"


@pytest.mark.parametrize("fits", [True, False], ids=["fits", "too-large"])
@pytest.mark.parametrize("status", ["fresh", "stale", "unavailable"])
@pytest.mark.parametrize("watched, held", [(True, False), (False, True), (True, True), (False, False)])
@pytest.mark.parametrize("side", ["buy", "sell"])
def test_check_order_matrix(path, side, watched, held, status, fits):
    arrange(path, LONG, watched=watched, held=held)
    quantity = (1.0 if fits else 101.0) if side == "buy" else (1.0 if fits else 2.0)
    before = tables(path)
    result = trade(path, LONG, side, quantity, QUOTES[status])
    want = first_failure(side, watched, held, status, fits)
    if want == "executed":
        assert isinstance(result, Executed)
        assert result.watchlist_added is (side == "buy" and held and not watched)
        return
    assert isinstance(result, Rejected) and result.code == want
    assert len(result.detail) <= 69
    assert tables(path) == before


def test_stale_sell_of_unheld_ticker_is_insufficient_shares(path):
    arrange(path, LONG, watched=True, held=False)
    assert trade(path, LONG, "sell", 1.0, QUOTES["stale"]).code == "insufficient_shares"


def test_stale_sell_of_held_ticker_too_large_is_quote_stale(path):
    arrange(path, LONG, watched=True, held=True)
    assert trade(path, LONG, "sell", 5.0, QUOTES["stale"]).code == "quote_stale"


def test_untracked_buy_with_a_cached_quote_is_not_tracked(path):
    arrange(path, LONG, watched=False, held=False)
    assert trade(path, LONG, "buy", 1.0, QUOTES["fresh"]).code == "not_tracked"


def test_cost_equal_to_cash_fills_and_leaves_zero(path):
    result = trade(path, "AAPL", "buy", 1.0, fresh(10000.0))
    assert isinstance(result, Executed)
    assert result.cash_balance == 0.0
    assert state(path)[0] == (0.0, 1)


def test_cash_one_step_below_cost_is_insufficient_cash(path):
    execute(path, "UPDATE users_profile SET cash_balance = ?", (math.nextafter(10000.0, 0),))
    before = tables(path)
    assert trade(path, "AAPL", "buy", 1.0, fresh(10000.0)).code == "insufficient_cash"
    assert tables(path) == before


def test_subnormal_buy_leaves_cash_unchanged_and_is_rejected(path):
    before = tables(path)
    assert trade(path, "AAPL", "buy", 1e-320, fresh(190.5)) == Rejected("invalid_quantity", PRECISION)
    assert tables(path) == before


@pytest.mark.parametrize("side", ["buy", "sell"])
def test_tiny_trade_against_a_huge_holding_is_rejected(path, side):
    arrange(path, "AAPL", watched=True, held=True, quantity=1e12, avg_cost=1.0)
    before = tables(path)
    assert trade(path, "AAPL", side, 1e-5, fresh(1.0)) == Rejected("invalid_quantity", PRECISION)
    assert tables(path) == before


def test_tiny_sell_whose_proceeds_leave_cash_unchanged_is_rejected(path):
    arrange(path, "AAPL", watched=True, held=True)
    before = tables(path)
    assert trade(path, "AAPL", "sell", 1e-320, fresh(190.5)).code == "invalid_quantity"
    assert tables(path) == before


def test_non_finite_product_is_rejected_not_stored(path):
    arrange(path, "AAPL", watched=True, held=True)
    before = tables(path)
    result = trade(path, "AAPL", "sell", 1.0, fresh(1.7e308 * 2))
    assert isinstance(result, Rejected)
    assert tables(path) == before


def test_float_residue_is_kept_unrounded(path):
    trade(path, "AAPL", "buy", 0.1, fresh(1.0), action_id="a0")
    trade(path, "AAPL", "buy", 0.2, fresh(1.0), action_id="a1")
    trade(path, "AAPL", "sell", 0.1, fresh(1.0), action_id="a2")
    assert state(path)[1][0][1] == 0.20000000000000004


def test_sell_one_step_below_held_keeps_a_positive_residual(path):
    trade(path, "AAPL", "buy", 1.5, fresh(100.0))
    result = trade(path, "AAPL", "sell", math.nextafter(1.5, 0), fresh(100.0), action_id="a1")
    assert isinstance(result, Executed)
    assert result.position["quantity"] == 1.5 - math.nextafter(1.5, 0) > 0
    assert len(state(path)[1]) == 1


def test_sell_one_step_above_held_is_insufficient_shares(path):
    trade(path, "AAPL", "buy", 1.5, fresh(100.0))
    before = tables(path)
    result = trade(path, "AAPL", "sell", math.nextafter(1.5, math.inf), fresh(100.0), action_id="a1")
    assert result.code == "insufficient_shares"
    assert tables(path) == before


def test_buy_of_held_unwatched_ticker_relists_it_in_the_same_transaction(path):
    arrange(path, "AAPL", watched=False, held=True)
    (latest,) = execute(path, "SELECT MAX(added_at) FROM watchlist")[0]
    version = state(path)[0][1]
    result = trade(path, "AAPL", "buy", 1.0, fresh(100.0))
    assert result.watchlist_added is True
    assert result.state_version == version + 1
    rows = execute(path, "SELECT ticker, added_at FROM watchlist ORDER BY added_at, ticker")
    assert rows[-1][0] == "AAPL" and rows[-1][1] > latest


def test_buy_of_watched_ticker_leaves_the_watchlist_alone(path):
    before = execute(path, "SELECT * FROM watchlist ORDER BY ticker")
    result = trade(path, "AAPL", "buy", 1.0, fresh(100.0))
    assert result.watchlist_added is False
    assert execute(path, "SELECT * FROM watchlist ORDER BY ticker") == before
