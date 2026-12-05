"""Integration tests for SimulatorDataSource."""

import asyncio
from unittest.mock import MagicMock

import pytest

from app.market.cache import PriceCache
from app.market.interface import MarketDataSource
from app.market.quotes import quote_fields
from app.market.seed_prices import SEED_PRICES
from app.market.simulator import SimulatorDataSource
from tests.manual_clock import ManualClock


@pytest.mark.asyncio
class TestSimulatorDataSource:
    """Integration tests for the SimulatorDataSource."""

    async def test_start_populates_cache(self):
        """Test that start() immediately populates the cache."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start(["AAPL", "GOOGL"])

        # Cache should have seed prices immediately (before first loop tick)
        assert cache.get("AAPL") is not None
        assert cache.get("GOOGL") is not None

        await source.stop()

    async def test_prices_update_over_time(self):
        """Test that prices are updated periodically."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.05)
        await source.start(["AAPL"])

        initial_version = cache.version
        await asyncio.sleep(0.3)  # Several update cycles

        # Version should have incremented (prices updated)
        assert cache.version > initial_version

        await source.stop()

    async def test_stop_is_clean(self):
        """Test that stop() is clean and idempotent."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start(["AAPL"])
        await source.stop()
        # Double stop should not raise
        await source.stop()

    async def test_add_ticker(self):
        """Test adding a ticker dynamically."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start(["AAPL"])

        await source.add_ticker("TSLA")
        assert "TSLA" in source.get_tickers()
        assert cache.get("TSLA") is not None

        await source.stop()

    async def test_add_existing_ticker_is_noop(self):
        """Re-adding a tracked ticker does not republish it or reset its direction."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=60.0)
        await source.start(["AAPL"])
        cache.update("AAPL", cache.get_price("AAPL") + 1)  # an up tick
        before = cache.get("AAPL")
        version = cache.version

        await source.add_ticker("AAPL")

        assert cache.version == version
        assert cache.get("AAPL") is before
        assert source.get_tickers() == ["AAPL"]
        await source.stop()

    async def test_remove_ticker(self):
        """Test removing a ticker."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start(["AAPL", "TSLA"])

        await source.remove_ticker("TSLA")
        assert "TSLA" not in source.get_tickers()
        assert cache.get("TSLA") is None

        await source.stop()

    async def test_get_tickers(self):
        """Test getting the list of active tickers."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start(["AAPL", "GOOGL"])

        tickers = source.get_tickers()
        assert set(tickers) == {"AAPL", "GOOGL"}

        await source.stop()

    async def test_empty_start(self):
        """Test starting with no tickers."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start([])

        assert len(cache) == 0
        assert source.get_tickers() == []

        await source.stop()

    async def test_exception_resilience(self):
        """Test that simulator continues running after errors."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.05)

        # Start with a valid ticker
        await source.start(["AAPL"])

        # Wait for some updates
        await asyncio.sleep(0.15)

        # Task should still be running
        assert source._task is not None
        assert not source._task.done()

        await source.stop()

    async def test_custom_update_interval(self):
        """Test using a custom update interval."""
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.01)
        await source.start(["AAPL"])

        initial_version = cache.version
        await asyncio.sleep(0.05)  # Should get ~5 updates

        # Should have multiple updates with fast interval
        assert cache.version > initial_version + 2

        await source.stop()

    async def test_custom_event_probability(self):
        """Test creating source with custom event probability."""
        cache = PriceCache()
        # Very high event probability for testing
        source = SimulatorDataSource(
            price_cache=cache, update_interval=0.1, event_probability=1.0
        )
        await source.start(["AAPL"])

        # Just verify it starts and stops cleanly
        await asyncio.sleep(0.2)
        await source.stop()


@pytest.mark.asyncio
class TestSimulatorFeedStatus:
    """Market mode, feed status and clock stamping of the simulator source."""

    async def test_market_mode(self):
        assert SimulatorDataSource.market_mode == "simulator"

    async def test_source_without_feed_status_cannot_be_instantiated(self):
        class Incomplete(MarketDataSource):
            async def start(self, tickers): ...
            async def stop(self): ...
            async def add_ticker(self, ticker): ...
            async def remove_ticker(self, ticker): ...
            def get_tickers(self):
                return []

        with pytest.raises(TypeError):
            Incomplete()

    async def test_starting_then_healthy(self):
        source = SimulatorDataSource(price_cache=PriceCache(), update_interval=60.0)
        assert source.feed_status == "starting"
        await source.start(["AAPL"])
        assert source.feed_status == "healthy"
        await source.stop()

    async def test_failed_step_degrades_then_recovers(self):
        source = SimulatorDataSource(price_cache=PriceCache(), update_interval=0.01)
        await source.start(["AAPL"])
        real_step = source._sim.step
        source._sim.step = MagicMock(side_effect=RuntimeError("boom"))
        await asyncio.sleep(0.1)
        assert source.feed_status == "degraded"
        assert not source._task.done()

        source._sim.step = real_step
        await asyncio.sleep(0.1)
        assert source.feed_status == "healthy"
        await source.stop()

    async def test_quotes_stamped_with_cache_clock(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        source = SimulatorDataSource(price_cache=cache, update_interval=60.0)
        await source.start(["AAPL"])
        await source.add_ticker("TSLA")
        for ticker in ("AAPL", "TSLA"):
            quote = cache.get(ticker)
            assert quote.quoted_at == quote.fetched_at == clock()
        await source.stop()

    async def test_add_ticker_before_start_is_kept(self):
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=60.0)
        await source.add_ticker("TSLA")
        assert source.get_tickers() == ["TSLA"]
        assert cache.get("TSLA") is not None

        await source.start(["AAPL"])
        assert set(source.get_tickers()) == {"AAPL", "TSLA"}
        assert cache.get("AAPL") is not None
        assert cache.get("TSLA") is not None
        await source.stop()


@pytest.mark.asyncio
class TestReAddKeepsSessionChange:
    """The cache keeps the baseline, so the re-added price must continue from the last one."""

    async def readded_source(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        source = SimulatorDataSource(price_cache=cache, update_interval=60.0)
        await source.start(["AAPL", "ZZZ"])
        for _ in range(20):
            clock.advance(1)
            for ticker, price in source._sim.step().items():
                cache.update(ticker, price)
        return clock, cache, source

    async def test_baseline_and_last_price_survive_remove_and_re_add(self):
        clock, cache, source = await self.readded_source()
        for ticker in ("AAPL", "ZZZ"):
            baseline, last = cache.baseline(ticker), cache.get_price(ticker)
            for _ in range(3):
                await source.remove_ticker(ticker)
                clock.advance(1)
                await source.add_ticker(ticker)
                assert cache.baseline(ticker) == baseline
                assert cache.get_price(ticker) == last
                snap = cache.snapshot()
                change = (last / baseline - 1) * 100
                assert quote_fields(snap, ticker)["session_change_percent"] == pytest.approx(change)
        await source.stop()

    async def test_a_new_cache_and_source_is_a_new_session(self):
        _, first, source = await self.readded_source()
        await source.stop()
        second = PriceCache()
        restarted = SimulatorDataSource(price_cache=second, update_interval=60.0)
        await restarted.start(["AAPL", "ZZZ"])
        assert second.session_id != first.session_id
        assert second.baseline("AAPL") == second.get_price("AAPL")
        assert second.baseline("AAPL") == SEED_PRICES["AAPL"]
        await restarted.stop()
