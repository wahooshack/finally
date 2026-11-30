"""Tests for the app factory wiring: one clock, one cache, working skeleton."""

from fastapi.testclient import TestClient

from app.db.core import DEFAULT_TICKERS
from app.main import create_app
from app.market.clock import iso_ms
from app.market.simulator import SimulatorDataSource
from tests.manual_clock import ManualClock


def keeping_factory(kept: list):
    """Source factory that records the cache create_app built."""

    def factory(cache):
        kept.append(cache)
        return SimulatorDataSource(cache)

    return factory


def test_clock_given_to_create_app_is_the_cache_clock(tmp_path):
    """The kept cache reads and stamps time through create_app's clock."""
    clock = ManualClock()
    kept = []
    create_app(db_path=tmp_path / "f.db", clock=clock, source_factory=keeping_factory(kept))
    cache = kept[0]
    assert cache.now() == clock()
    clock.advance(61)
    assert cache.now() == clock()
    assert cache.update("AAPL", 190.0).fetched_at == clock()


def test_watchlist_route_serves_defaults_in_order(tmp_path):
    """The skeleton app starts, seeds on the manual clock and prices the default tickers."""
    clock = ManualClock()
    app = create_app(
        db_path=tmp_path / "f.db", clock=clock, source_factory=keeping_factory([])
    )
    with TestClient(app) as client:
        response = client.get("/api/watchlist")
    assert response.status_code == 200
    items = response.json()["items"]
    assert [i["ticker"] for i in items] == list(DEFAULT_TICKERS)
    assert all(isinstance(i["price"], float) for i in items)
    assert items[0]["added_at"] == iso_ms(clock())
