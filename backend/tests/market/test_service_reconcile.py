"""Reconcile: failed subscriptions are isolated, visible as degraded, and retried on the loop."""

import asyncio
import json
import time
import uuid

import pytest

from app.db.core import DEFAULT_TICKERS, connect, init_db, read_tracked_tickers
from app.main import create_app
from app.market.cache import PriceCache
from app.market.interface import MarketDataSource
from app.market.service import MarketData
from app.market.stream import price_events
from tests.client import local_client
from tests.manual_clock import ManualClock


class RecordingSource(MarketDataSource):
    """Tracks tickers, records every call and raises for tickers the test marks."""

    market_mode = "simulator"

    def __init__(self, tickers=()):
        self.tickers = list(tickers)
        self.status = "healthy"
        self.calls: list[tuple[str, str]] = []
        self.fail_add: set[str] = set()
        self.fail_remove: set[str] = set()

    @property
    def feed_status(self):
        return self.status

    async def start(self, tickers):
        self.tickers = list(tickers)

    async def stop(self): ...

    async def add_ticker(self, ticker):
        self.calls.append(("add", ticker))
        if ticker in self.fail_add:
            raise RuntimeError("add failed")
        self.tickers.append(ticker)

    async def remove_ticker(self, ticker):
        self.calls.append(("remove", ticker))
        if ticker in self.fail_remove:
            raise RuntimeError("remove failed")
        self.tickers.remove(ticker)

    def get_tickers(self):
        return list(self.tickers)


class Committed:
    """A committed set the test edits; counts reads and can be made to fail."""

    def __init__(self, tickers=()):
        self.tickers = set(tickers)
        self.reads = 0
        self.fail = False
        self.active = 0
        self.max_active = 0
        self.hold = 0.0

    async def __call__(self):
        self.reads += 1
        self.active += 1
        self.max_active = max(self.max_active, self.active)
        try:
            if self.hold:
                await asyncio.sleep(self.hold)
            if self.fail:
                raise RuntimeError("read failed")
            return set(self.tickers)
        finally:
            self.active -= 1


def make(tracked=(), have=(), reconcile_every=60.0):
    source = RecordingSource(have)
    committed = Committed(tracked)
    market = MarketData(PriceCache(ManualClock()), source, committed, reconcile_every=reconcile_every)
    return market, source, committed


async def until(predicate, timeout=2.0):
    deadline = time.monotonic() + timeout
    while not predicate():
        assert time.monotonic() < deadline, "condition not reached"
        await asyncio.sleep(0.005)


class TestPass:
    async def test_unchanged_set_calls_nothing(self):
        market, source, _ = make(tracked={"AAPL", "MSFT"}, have=["AAPL", "MSFT"])
        await market.reconcile()
        assert source.calls == []
        assert market.feed_status == "healthy"

    async def test_removal_and_readd_before_the_pass_leave_the_subscription_alone(self):
        market, source, committed = make(tracked={"AAPL"}, have=["AAPL"])
        committed.tickers.discard("AAPL")
        committed.tickers.add("AAPL")
        await market.reconcile()
        assert source.calls == []

    async def test_additions_then_removals_in_ascending_order(self):
        market, source, _ = make(tracked={"MSFT", "AAPL", "GOOGL"}, have=["ZZZ", "TSLA"])
        await market.reconcile()
        assert source.calls == [
            ("add", "AAPL"), ("add", "GOOGL"), ("add", "MSFT"),
            ("remove", "TSLA"), ("remove", "ZZZ"),
        ]

    async def test_one_failing_add_does_not_stop_the_others(self):
        market, source, _ = make(tracked={"AAPL", "GOOGL", "MSFT"}, have=["TSLA"])
        source.fail_add = {"GOOGL"}
        await market.reconcile()
        assert source.calls == [
            ("add", "AAPL"), ("add", "GOOGL"), ("add", "MSFT"), ("remove", "TSLA"),
        ]
        assert sorted(source.get_tickers()) == ["AAPL", "MSFT"]

    async def test_one_failing_remove_does_not_stop_the_others(self):
        market, source, _ = make(tracked=set(), have=["AAPL", "MSFT"])
        source.fail_remove = {"AAPL"}
        await market.reconcile()
        assert source.get_tickers() == ["AAPL"]
        assert market.feed_status == "degraded"

    async def test_empty_set_unsubscribes_everything_and_is_not_a_failure(self):
        market, source, _ = make(tracked=set(), have=["AAPL", "MSFT"])
        await market.reconcile()
        assert source.get_tickers() == []
        assert market.feed_status == "healthy"


class TestDegraded:
    @pytest.mark.parametrize("own", ["starting", "healthy"])
    async def test_failure_shows_degraded_whatever_the_source_says(self, own):
        market, source, _ = make(tracked={"AAPL"})
        source.status = own
        source.fail_add = {"AAPL"}
        await market.reconcile()
        assert market.feed_status == "degraded"

    async def test_next_clean_pass_returns_the_source_status(self):
        market, source, _ = make(tracked={"AAPL"})
        source.status = "starting"
        source.fail_add = {"AAPL"}
        await market.reconcile()
        source.fail_add = set()
        await market.reconcile()
        assert market.feed_status == "starting"

    async def test_failed_add_is_tried_again_without_extra_state(self):
        market, source, _ = make(tracked={"AAPL"})
        source.fail_add = {"AAPL"}
        await market.reconcile()
        await market.reconcile()
        assert source.calls == [("add", "AAPL")] * 2
        source.fail_add = set()
        await market.reconcile()
        assert source.get_tickers() == ["AAPL"]
        assert market.feed_status == "healthy"

    async def test_source_own_degraded_is_kept(self):
        market, source, _ = make(tracked={"AAPL"}, have=["AAPL"])
        source.status = "degraded"
        await market.reconcile()
        assert market.feed_status == "degraded"

    async def test_feed_status_event_changes_to_degraded_and_back_once_each(self):
        market, source, _ = make(tracked={"AAPL"})
        mono = [0.0]
        events = []

        async def read_state():
            return {"state_version": 0, "chat_revision": 0}

        async def consume():
            async for event in price_events(market, read_state, tick=0, mono=lambda: mono[0]):
                events.append(event)

        task = asyncio.create_task(consume())

        async def settle():
            for _ in range(30):
                await asyncio.sleep(0)
            taken = [e for e in events if e.event == "feed_status"]
            events.clear()
            return [json.loads(e.raw_data)["feed_status"] for e in taken]

        assert await settle() == ["healthy"]
        source.fail_add = {"AAPL"}
        await market.reconcile()
        mono[0] = 1.0
        assert await settle() == ["degraded"]
        mono[0] = 2.0
        assert await settle() == []
        source.fail_add = set()
        await market.reconcile()
        mono[0] = 3.0
        assert await settle() == ["healthy"]
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


class TestLoop:
    async def test_failing_read_marks_degraded_and_the_loop_recovers(self):
        market, source, committed = make(tracked={"AAPL"}, reconcile_every=0.02)
        await market.start()
        await until(lambda: source.get_tickers() == ["AAPL"])
        committed.fail = True
        committed.tickers = {"AAPL", "MSFT"}
        await until(lambda: market.feed_status == "degraded")
        assert source.get_tickers() == ["AAPL"]
        reads = committed.reads
        await until(lambda: committed.reads > reads + 1)
        committed.fail = False
        await until(lambda: market.feed_status == "healthy")
        assert sorted(source.get_tickers()) == ["AAPL", "MSFT"]
        await market.stop()

    async def test_nudge_runs_a_pass_within_a_second(self):
        market, source, committed = make(tracked={"AAPL"}, reconcile_every=60)
        await market.start()
        committed.tickers.add("MSFT")
        market.nudge()
        await until(lambda: "MSFT" in source.get_tickers(), timeout=1.0)
        await market.stop()

    async def test_ticks_repeat_without_a_nudge(self):
        market, _, committed = make(tracked={"AAPL"}, reconcile_every=0.02)
        await market.start()
        await until(lambda: committed.reads >= 4)
        await market.stop()

    async def test_passes_never_overlap(self):
        market, _, committed = make(tracked={"AAPL"}, reconcile_every=0.01)
        committed.hold = 0.01
        await market.start()
        for _ in range(20):
            market.nudge()
            await asyncio.sleep(0.003)
        await market.stop()
        assert committed.max_active == 1

    async def test_a_nudge_during_a_pass_causes_one_more_pass(self):
        market, _, committed = make(tracked={"AAPL"}, reconcile_every=60)
        await market.start()
        committed.hold = 0.05
        market.nudge()
        await until(lambda: committed.active == 1)
        reads = committed.reads
        market.nudge()
        await until(lambda: committed.reads == reads + 1 and committed.active == 0, timeout=1.0)
        committed.hold = 0
        await asyncio.sleep(0.05)
        assert committed.reads == reads + 1
        await market.stop()

    async def test_no_pass_after_stop_and_a_second_stop_is_safe(self):
        market, _, committed = make(tracked={"AAPL"}, reconcile_every=0.01)
        await market.start()
        await until(lambda: committed.reads >= 3)
        await market.stop()
        reads = committed.reads
        market.nudge()
        await asyncio.sleep(0.05)
        assert committed.reads == reads
        await market.stop()


class TestHeldTickers:
    """The real read over a database with watchlist rows and position rows."""

    @pytest.fixture
    def world(self, tmp_path):
        path = tmp_path / "r.db"
        clock = ManualClock()
        init_db(path, int(clock() * 1000))
        source = RecordingSource()

        async def read_tracked():
            return await asyncio.to_thread(read_tracked_tickers, path)

        market = MarketData(PriceCache(clock), source, read_tracked, reconcile_every=60)
        return path, market, source

    @staticmethod
    def sql(path, statement):
        con = connect(path)
        try:
            con.execute(statement)
        finally:
            con.close()

    def hold(self, path, ticker):
        self.sql(
            path,
            f"INSERT INTO positions (ticker, quantity, avg_cost, updated_at) "
            f"VALUES ('{ticker}', 1.0, 10.0, '2026-11-16T15:00:00.000Z')",
        )

    async def test_held_only_ticker_present_at_start_is_tracked(self, world):
        path, market, source = world
        self.hold(path, "ZZZ")
        await market.start()
        await market.stop()
        assert "ZZZ" in source.get_tickers()

    async def test_watched_and_held_is_one_subscription_that_survives_one_leg(self, world):
        path, market, source = world
        self.hold(path, "AAPL")
        await market.start()
        assert source.get_tickers().count("AAPL") == 1

        self.sql(path, "DELETE FROM watchlist WHERE ticker = 'AAPL'")
        await market.reconcile()
        assert "AAPL" in source.get_tickers()

        self.sql(path, "DELETE FROM positions WHERE ticker = 'AAPL'")
        await market.reconcile()
        assert "AAPL" not in source.get_tickers()
        assert sorted(source.get_tickers()) == sorted(set(DEFAULT_TICKERS) - {"AAPL"})
        await market.stop()

    async def test_held_ticker_leaving_the_watchlist_stays_until_the_position_is_gone(self, world):
        path, market, source = world
        await market.start()
        self.hold(path, "MSFT")
        self.sql(path, "DELETE FROM watchlist WHERE ticker = 'MSFT'")
        await market.reconcile()
        assert "MSFT" in source.get_tickers()
        self.sql(path, "DELETE FROM positions WHERE ticker = 'MSFT'")
        await market.reconcile()
        assert "MSFT" not in source.get_tickers()
        await market.stop()

    async def test_removing_the_watched_leg_of_a_watched_and_held_ticker_keeps_it(self, world):
        path, market, source = world
        self.hold(path, "NVDA")
        await market.start()
        self.sql(path, "DELETE FROM watchlist WHERE ticker = 'NVDA'")
        await market.reconcile()
        assert source.get_tickers().count("NVDA") == 1

    async def test_empty_watchlist_and_no_positions_unsubscribes_all_and_stays_healthy(self, world):
        path, market, source = world
        await market.start()
        self.sql(path, "DELETE FROM watchlist")
        await market.reconcile()
        assert source.get_tickers() == []
        assert market.feed_status == "healthy"
        await market.stop()


class TestThroughTheApp:
    @staticmethod
    def post(client, ticker):
        return client.post("/api/watchlist", json={"request_id": str(uuid.uuid4()), "ticker": ticker})

    @staticmethod
    def wait(predicate, timeout=3.0):
        deadline = time.monotonic() + timeout
        while not predicate():
            assert time.monotonic() < deadline, "condition not reached"
            time.sleep(0.02)

    def test_failed_subscription_keeps_the_change_shows_degraded_and_heals(self, tmp_path):
        source = RecordingSource()
        source.fail_add = {"DIS"}
        app = create_app(
            db_path=tmp_path / "a.db", clock=ManualClock(), source_factory=lambda cache: source
        )
        with local_client(app) as client:
            response = self.post(client, "DIS")
            assert response.status_code == 200
            assert response.json()["status"] == "added"

            self.wait(lambda: client.get("/api/health").json()["feed_status"] == "degraded")
            listing = client.get("/api/watchlist").json()
            assert listing["feed_status"] == "degraded"
            dis = next(i for i in listing["items"] if i["ticker"] == "DIS")
            assert dis["status"] == "unavailable"
            assert dis["price"] is None

            source.fail_add = set()
            self.post(client, "DIS")
            self.wait(lambda: client.get("/api/health").json()["feed_status"] == "healthy")
            assert "DIS" in source.get_tickers()
            assert client.get("/api/watchlist").json()["feed_status"] == "healthy"
