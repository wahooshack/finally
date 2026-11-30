"""Tests for the SSE event generator and router factory, driven without HTTP."""

import asyncio
import json

import pytest

from app.market.cache import PriceCache
from app.market.interface import MarketDataSource
from app.market.service import MarketData
from app.market.stream import create_stream_router, price_events
from tests.manual_clock import ManualClock

FEED_KEYS = {"feed_status", "market_mode", "session_id", "state_version", "chat_revision"}


class FakeSource(MarketDataSource):
    """Tracks tickers and reports a status the test can change."""

    market_mode = "simulator"

    def __init__(self):
        self.tickers: list[str] = []
        self.status = "healthy"

    @property
    def feed_status(self):
        return self.status

    async def start(self, tickers):
        self.tickers = list(tickers)

    async def stop(self): ...

    async def add_ticker(self, ticker):
        self.tickers.append(ticker)

    async def remove_ticker(self, ticker):
        self.tickers.remove(ticker)

    def get_tickers(self):
        return list(self.tickers)


class Mono:
    """Fake monotonic clock, moved by the test."""

    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


class World:
    """One market, its clocks and the database state the stream reads."""

    def __init__(self):
        self.clock = ManualClock()
        self.mono = Mono()
        self.cache = PriceCache(self.clock)
        self.source = FakeSource()
        self.market = MarketData(self.cache, self.source, None)
        self.state = {"state_version": 0, "chat_revision": 0}
        self.reads = 0

    async def read_state(self):
        self.reads += 1
        return dict(self.state)

    def track(self, *tickers):
        self.source.tickers.extend(tickers)

    def events(self):
        return price_events(self.market, self.read_state, tick=0, mono=self.mono)

    def stream(self):
        return Stream(self.events())


class Stream:
    """Consumes a generator in a task so a test can look at what arrived."""

    def __init__(self, gen):
        self.arrived = []
        self.task = asyncio.create_task(self._consume(gen))

    async def _consume(self, gen):
        async for event in gen:
            self.arrived.append(event)

    async def take(self, passes=30):
        """Let the generator run some passes, then return and clear what arrived."""
        for _ in range(passes):
            await asyncio.sleep(0)
        taken, self.arrived = self.arrived, []
        return taken

    async def close(self):
        self.task.cancel()
        await asyncio.gather(self.task, return_exceptions=True)


@pytest.fixture
def world():
    return World()


def body(event):
    return json.loads(event.raw_data)


def test_each_router_is_distinct():
    """Repeated factory calls build separate routers with one route each."""
    r1 = create_stream_router(None, None)
    r2 = create_stream_router(None, None)
    assert r1 is not r2
    assert [r.path for r in r1.routes] == ["/api/stream/prices"]
    assert [r.path for r in r2.routes] == ["/api/stream/prices"]


class TestFeedStatus:
    async def test_first_event_is_feed_status_then_empty_map(self, world):
        s = world.stream()
        first, second, *rest = await s.take()
        await s.close()
        assert first.event == "feed_status"
        assert first.retry == 1000
        assert set(body(first)) == FEED_KEYS
        assert body(first)["session_id"] == world.cache.session_id
        assert second.event is None
        assert body(second) == {}
        assert rest == []

    async def test_resent_when_state_version_changes(self, world):
        s = world.stream()
        await s.take()
        world.state["state_version"] = 4
        world.mono.t = 1.0
        (event,) = await s.take()
        await s.close()
        assert event.event == "feed_status"
        assert body(event)["state_version"] == 4

    async def test_resent_when_chat_revision_changes(self, world):
        s = world.stream()
        await s.take()
        world.state["chat_revision"] = 2
        world.mono.t = 1.0
        (event,) = await s.take()
        await s.close()
        assert body(event)["chat_revision"] == 2

    async def test_resent_when_source_status_changes(self, world):
        s = world.stream()
        await s.take()
        world.source.status = "degraded"
        world.mono.t = 1.0
        (event,) = await s.take()
        await s.close()
        assert body(event)["feed_status"] == "degraded"

    async def test_equal_payload_sends_nothing(self, world):
        s = world.stream()
        await s.take()
        reads = world.reads
        world.mono.t = 1.0
        assert await s.take() == []
        await s.close()
        assert world.reads == reads + 1

    async def test_precedes_the_quote_frame_when_both_change(self, world):
        world.track("AAPL")
        s = world.stream()
        await s.take()
        world.cache.update("AAPL", 190.0)
        world.state["state_version"] = 1
        world.mono.t = 1.0
        feed, quotes = await s.take()
        await s.close()
        assert feed.event == "feed_status"
        assert set(body(quotes)) == {"AAPL"}


class TestQuoteFrames:
    async def test_tracked_ticker_without_quote_is_unavailable_in_ascending_order(self, world):
        world.track("MSFT", "AAPL")
        s = world.stream()
        _, frame = await s.take()
        await s.close()
        data = body(frame)
        assert list(data) == ["AAPL", "MSFT"]
        assert data["AAPL"]["status"] == "unavailable"
        assert data["AAPL"]["price"] is None

    async def test_removing_one_of_two_then_the_last(self, world):
        world.track("AAPL", "MSFT")
        world.cache.update("AAPL", 190.0)
        world.cache.update("MSFT", 410.0)
        s = world.stream()
        _, frame = await s.take()
        assert set(body(frame)) == {"AAPL", "MSFT"}

        world.cache.remove("AAPL")
        world.source.tickers.remove("AAPL")
        (frame,) = await s.take()
        assert set(body(frame)) == {"MSFT"}

        world.cache.remove("MSFT")
        world.source.tickers.remove("MSFT")
        (frame,) = await s.take()
        await s.close()
        assert body(frame) == {}

    async def test_updates_between_passes_are_one_frame_and_quiet_means_none(self, world):
        world.track("AAPL")
        s = world.stream()
        await s.take()
        for price in (190.0, 191.0, 192.0):
            world.cache.update("AAPL", price)
        (frame,) = await s.take()
        assert body(frame)["AAPL"]["price"] == 192.0
        assert await s.take(passes=200) == []
        await s.close()

    async def test_entries_carry_the_shared_fields_and_legacy_timestamp(self, world):
        world.track("AAPL")
        world.cache.update("AAPL", 190.0, quoted_at=world.clock() - 2)
        s = world.stream()
        _, frame = await s.take()
        await s.close()
        entry = body(frame)["AAPL"]
        assert len(entry) == 13
        assert entry["status"] == "fresh"
        assert entry["timestamp"] == world.clock() - 2

    async def test_freshness_limit_gives_one_status_only_frame(self, world):
        world.track("AAPL")
        world.cache.update("AAPL", 190.0)
        s = world.stream()
        await s.take()
        world.clock.advance(61)
        world.mono.t = 1.0
        (frame,) = await s.take()
        assert body(frame)["AAPL"]["status"] == "stale"
        assert body(frame)["AAPL"]["price"] == 190.0
        world.mono.t = 2.0
        assert await s.take() == []
        await s.close()


class TestHeartbeat:
    async def test_every_15_s_while_quotes_change_with_a_frozen_market_clock(self, world):
        world.track("AAPL")
        s = world.stream()
        await s.take()
        price = 190.0
        for now, beats in ((14.9, 0), (15.0, 1), (29.9, 0), (30.0, 1)):
            price += 1
            world.mono.t = now
            world.cache.update("AAPL", price)
            events = await s.take()
            assert [e.comment for e in events if e.comment] == ["heartbeat"] * beats
            assert events[0].comment is None
        await s.close()

    async def test_idle_connection_still_gets_it(self, world):
        s = world.stream()
        await s.take()
        world.mono.t = 15.0
        (event,) = await s.take()
        await s.close()
        assert event.comment == "heartbeat"
        assert event.raw_data is None


class TestConcurrency:
    async def test_two_connections_are_independent(self, world):
        world.track("AAPL")
        a, b = world.stream(), world.stream()
        first_a, first_b = await a.take(), await b.take()
        assert first_a[0].event == first_b[0].event == "feed_status"

        await a.close()
        world.cache.update("AAPL", 190.0)
        (frame,) = await b.take()
        await b.close()
        assert body(frame)["AAPL"]["price"] == 190.0
