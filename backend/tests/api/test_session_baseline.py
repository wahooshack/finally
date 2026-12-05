"""Every reader of one backend session gets the same session_id and session_baseline."""

import json
import uuid

import pytest

from app.db.core import DEFAULT_TICKERS
from app.main import create_app
from app.market.simulator import SimulatorDataSource
from tests.client import local_client
from tests.manual_clock import ManualClock


def first_quote_frame(client):
    """The first unnamed SSE frame: a map of ticker to entry."""
    with client.stream("GET", "/api/stream/prices") as response:
        for line in response.iter_lines():
            if line.startswith("data: ") and "feed_status" not in line:
                return json.loads(line.removeprefix("data: "))


def test_two_readers_at_different_times_share_session_and_baseline(tmp_path):
    clock = ManualClock()
    caches = []

    def factory(cache):
        caches.append(cache)
        return SimulatorDataSource(cache, update_interval=60.0)

    app = create_app(db_path=tmp_path / "b.db", clock=clock, source_factory=factory)
    with local_client(app) as client:
        client.post("/api/watchlist", json={"request_id": str(uuid.uuid4()), "ticker": "ZZZ"})
        first = {i["ticker"]: i for i in client.get("/api/watchlist").json()["items"]}
        clock.advance(3)
        for ticker, item in first.items():
            caches[0].update(ticker, item["price"] * 1.1)
        second = {i["ticker"]: i for i in client.get("/api/watchlist").json()["items"]}
        streamed = first_quote_frame(client)

    assert set(first) == set(DEFAULT_TICKERS) | {"ZZZ"}
    for ticker in first:
        assert second[ticker]["price"] != first[ticker]["price"]
        for later in (second[ticker], streamed[ticker]):
            assert later["session_id"] == first[ticker]["session_id"]
            assert later["session_baseline"] == first[ticker]["session_baseline"]
        baseline = first[ticker]["session_baseline"]
        expected = (second[ticker]["price"] / baseline - 1) * 100
        assert second[ticker]["session_change_percent"] == pytest.approx(expected)
        assert streamed[ticker]["session_change_percent"] == pytest.approx(expected)
