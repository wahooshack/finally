"""Watchlist route: PLAN section 8 contract over a controlled clock."""

import math

from app.db.core import DEFAULT_TICKERS, connect, init_db
from app.main import create_app
from app.market.interface import MarketDataSource
from app.market.simulator import SimulatorDataSource
from tests.client import local_client
from tests.manual_clock import ManualClock

QUOTE_KEYS = {
    "price", "quoted_at", "fetched_at", "status", "session_id", "session_baseline",
    "session_change_percent", "previous_price", "change", "change_percent", "direction",
}


class SilentSource(MarketDataSource):
    """Tracks tickers and never publishes a quote."""

    market_mode = "simulator"

    def __init__(self, cache):
        self.cache = cache
        self.tickers: list[str] = []

    @property
    def feed_status(self):
        return "starting"

    async def start(self, tickers):
        self.tickers = list(tickers)

    async def stop(self): ...

    async def add_ticker(self, ticker):
        self.tickers.append(ticker)

    async def remove_ticker(self, ticker):
        self.tickers.remove(ticker)

    def get_tickers(self):
        return list(self.tickers)


class PublishOnceSource(SilentSource):
    """Publishes one quote per started ticker and never again."""

    @property
    def feed_status(self):
        return "healthy"

    async def start(self, tickers):
        await super().start(tickers)
        for ticker in tickers:
            self.cache.update(ticker, 100.0)


def make_app(tmp_path, source_factory, clock=None):
    return create_app(
        db_path=tmp_path / "f.db", clock=clock or ManualClock(), source_factory=source_factory
    )


def test_watchlist_contract_with_simulator(tmp_path):
    with local_client(make_app(tmp_path, SimulatorDataSource)) as client:
        body = client.get("/api/watchlist").json()
    assert set(body) == {"state_version", "feed_status", "items"}
    assert body["state_version"] == 0
    assert body["feed_status"] == "healthy"
    items = body["items"]
    assert [i["ticker"] for i in items] == list(DEFAULT_TICKERS)
    for item in items:
        assert set(item) == {"ticker", "added_at"} | QUOTE_KEYS
        assert item["status"] == "fresh"
        assert isinstance(item["price"], float) and math.isfinite(item["price"])


def test_watchlist_without_quotes_is_unavailable(tmp_path):
    with local_client(make_app(tmp_path, SilentSource)) as client:
        body = client.get("/api/watchlist").json()
    assert body["feed_status"] == "starting"
    assert len(body["items"]) == 10
    for item in body["items"]:
        assert item["status"] == "unavailable"
        assert item["price"] is None
        assert item["quoted_at"] is None
        assert item["fetched_at"] is None


def test_quotes_turn_stale_after_61_seconds_and_keep_their_price(tmp_path):
    clock = ManualClock()
    with local_client(make_app(tmp_path, PublishOnceSource, clock)) as client:
        fresh = client.get("/api/watchlist").json()["items"]
        clock.advance(61)
        stale = client.get("/api/watchlist").json()["items"]
    assert {i["status"] for i in fresh} == {"fresh"}
    assert {i["status"] for i in stale} == {"stale"}
    assert [i["price"] for i in stale] == [100.0] * 10


def test_held_unwatched_ticker_is_tracked_but_not_listed(tmp_path):
    path = tmp_path / "f.db"
    clock = ManualClock()
    init_db(path, int(clock() * 1000))
    con = connect(path)
    con.execute(
        "INSERT INTO positions (ticker, quantity, avg_cost, updated_at) "
        "VALUES ('ZZZ', 1.0, 10.0, '2026-11-16T15:00:00.000Z')"
    )
    con.close()
    kept = []

    def factory(cache):
        kept.append(PublishOnceSource(cache))
        return kept[0]

    with local_client(create_app(db_path=path, clock=clock, source_factory=factory)) as client:
        items = client.get("/api/watchlist").json()["items"]
    assert "ZZZ" in kept[0].get_tickers()
    assert "ZZZ" not in [i["ticker"] for i in items]
