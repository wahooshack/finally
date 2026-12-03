"""GET /api/portfolio: PLAN 8 contract, PLAN 6 valuation rules, held removal with a real position."""

import re
import uuid

from tests.api.test_watchlist import QUOTE_KEYS, SilentSource, make_app
from tests.api.test_watchlist_mutations import delete, wait_for
from tests.client import local_client
from tests.db.test_core import execute
from tests.manual_clock import ManualClock

TOP_KEYS_ORDER = (
    "state_version", "as_of", "cash_balance", "total_value", "profit", "valuation_status", "positions",
)
TOP_KEYS = set(TOP_KEYS_ORDER)
POSITION_KEYS = {
    "ticker", "quantity", "avg_cost", "current_price", "market_value", "unrealized_pnl",
    "pnl_percent", "quote",
}
MS_FORMAT = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")


def start(tmp_path):
    """(app, source holder, clock) over a source that publishes only what the test publishes."""
    kept = []
    clock = ManualClock()

    def factory(cache):
        kept.append(SilentSource(cache))
        return kept[0]

    return make_app(tmp_path, factory, clock), kept, clock


def trade(client, ticker, side, quantity):
    return client.post(
        "/api/portfolio/trade",
        json={"request_id": str(uuid.uuid4()), "ticker": ticker, "side": side, "quantity": quantity},
    )


def buy(client, source, ticker, price, quantity=1.0):
    """Publish a quote, then buy; asserts the fill."""
    source.cache.update(ticker, price)
    assert trade(client, ticker, "buy", quantity).status_code == 200


def portfolio(client):
    response = client.get("/api/portfolio")
    assert response.status_code == 200
    return response.json()


class TestContract:
    def test_fresh_start(self, tmp_path):
        app, _, _ = start(tmp_path)
        with local_client(app) as client:
            body = portfolio(client)
        assert list(body) == list(TOP_KEYS_ORDER)
        assert MS_FORMAT.match(body["as_of"])
        assert {k: v for k, v in body.items() if k != "as_of"} == {
            "state_version": 0, "cash_balance": 10000.0, "total_value": 10000.0, "profit": 0.0,
            "valuation_status": "fresh", "positions": [],
        }

    def test_positions_sorted_by_ticker_with_quote_fields(self, tmp_path):
        app, kept, _ = start(tmp_path)
        with local_client(app) as client:
            buy(client, kept[0], "MSFT", 400.0)
            buy(client, kept[0], "AAPL", 190.5)
            body = portfolio(client)
        assert set(body) == TOP_KEYS
        assert body["state_version"] == 2
        assert body["valuation_status"] == "fresh"
        assert body["cash_balance"] == 10000.0 - 400.0 - 190.5
        assert body["total_value"] == 10000.0 and body["profit"] == 0.0
        assert [p["ticker"] for p in body["positions"]] == ["AAPL", "MSFT"]
        for position in body["positions"]:
            assert set(position) == POSITION_KEYS
            assert set(position["quote"]) == QUOTE_KEYS
            assert position["quote"]["status"] == "fresh"
        aapl = body["positions"][0]
        assert (aapl["quantity"], aapl["avg_cost"], aapl["current_price"]) == (1.0, 190.5, 190.5)
        assert aapl["market_value"] == 190.5 and aapl["unrealized_pnl"] == 0.0

    def test_holding_without_a_quote_stays_listed_with_null_values(self, tmp_path):
        app, _, _ = start(tmp_path)
        with local_client(app) as client:
            execute(
                tmp_path / "f.db",
                "INSERT INTO positions (user_id, ticker, quantity, avg_cost, updated_at) "
                "VALUES ('default', 'ZZZ', 2, 10, '2026-01-01T00:00:00.000Z')",
            )
            body = portfolio(client)
        position = body["positions"][0]
        assert position["ticker"] == "ZZZ" and position["quantity"] == 2.0
        for key in ("current_price", "market_value", "unrealized_pnl", "pnl_percent"):
            assert position[key] is None
        assert position["quote"]["status"] == "unavailable"
        assert body["valuation_status"] == "unavailable"
        assert body["total_value"] is None and body["profit"] is None

    def test_stale_quote_keeps_indicative_values_and_nulls_the_totals(self, tmp_path):
        app, kept, clock = start(tmp_path)
        with local_client(app) as client:
            buy(client, kept[0], "AAPL", 100.0, 2.0)
            clock.advance(61)
            body = portfolio(client)
        position = body["positions"][0]
        assert position["quote"]["status"] == "stale"
        assert (position["current_price"], position["market_value"]) == (100.0, 200.0)
        assert body["valuation_status"] == "stale"
        assert body["total_value"] is None and body["profit"] is None
        assert body["cash_balance"] == 9800.0

    def test_partial_sell_keeps_the_row_in_place(self, tmp_path):
        app, kept, _ = start(tmp_path)
        with local_client(app) as client:
            buy(client, kept[0], "AAPL", 100.0, 2.0)
            buy(client, kept[0], "MSFT", 400.0)
            assert trade(client, "AAPL", "sell", 0.5).status_code == 200
            body = portfolio(client)
        assert [(p["ticker"], p["quantity"]) for p in body["positions"]] == [
            ("AAPL", 1.5), ("MSFT", 1.0),
        ]
        assert body["positions"][0]["avg_cost"] == 100.0


class TestHeldRemoval:
    def test_held_ticker_keeps_streaming_and_its_baseline(self, tmp_path):
        app, kept, clock = start(tmp_path)
        with local_client(app) as client:
            source = kept[0]
            buy(client, source, "NFLX", 100.0)
            before = portfolio(client)
            rid = str(uuid.uuid4())
            removed = delete(client, "NFLX", rid)
            delete(client, "MSFT")
            assert wait_for(lambda: "MSFT" not in source.get_tickers())
            assert "NFLX" in source.get_tickers()

            after = portfolio(client)
            trades_after = execute(tmp_path / "f.db", "SELECT COUNT(*) FROM trades")[0][0]
            clock.advance(61)
            assert portfolio(client)["positions"][0]["quote"]["status"] == "stale"
            source.cache.update("NFLX", 110.0)
            live = portfolio(client)["positions"][0]["quote"]

            replay = delete(client, "NFLX", rid)
            again = delete(client, "NFLX")
            held = portfolio(client)["positions"][0]
            sold = trade(client, "NFLX", "sell", 1.0)
            assert sold.status_code == 200
            assert wait_for(lambda: "NFLX" not in source.get_tickers())

        assert removed.status_code == 200
        quote_before, quote_after = before["positions"][0]["quote"], after["positions"][0]["quote"]
        assert quote_after["session_baseline"] == quote_before["session_baseline"] == 100.0
        assert quote_after["session_change_percent"] == quote_before["session_change_percent"]
        unchanged = ("cash_balance", "positions", "total_value", "valuation_status")
        assert {k: after[k] for k in unchanged} == {k: before[k] for k in unchanged}
        assert trades_after == 1
        assert after["state_version"] == before["state_version"] + 2
        assert live["status"] == "fresh" and live["price"] == 110.0
        assert live["session_baseline"] == 100.0
        assert live["session_change_percent"] == (110.0 / 100.0 - 1) * 100
        assert replay.status_code == 200 and replay.json() == removed.json()
        assert again.status_code == 404
        assert (held["ticker"], held["quantity"]) == ("NFLX", 1.0)
