"""Tests for CacheSnapshot and the shared quote serializer."""

import json
import re

from app.market.cache import PriceCache
from app.market.quotes import quote_fields, sse_entry
from tests.manual_clock import ManualClock

QUOTE_KEYS = {
    "price",
    "quoted_at",
    "fetched_at",
    "status",
    "session_id",
    "session_baseline",
    "session_change_percent",
    "previous_price",
    "change",
    "change_percent",
    "direction",
}
MS_FORMAT = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")


class TestSnapshot:
    def test_snapshot_is_isolated_from_later_updates(self):
        cache = PriceCache(ManualClock())
        cache.update("AAPL", 190.0)
        snap = cache.snapshot()
        cache.update("AAPL", 200.0)
        cache.update("MSFT", 410.0)
        assert snap.quote("AAPL").price == 190.0
        assert snap.quote("MSFT") is None
        assert snap.baseline("MSFT") is None
        assert snap.version == 1

    def test_status_uses_the_snapshot_time(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        cache.update("AAPL", 190.0)
        snap = cache.snapshot()
        clock.advance(120)
        assert snap.status("AAPL") == "fresh"
        assert cache.snapshot().status("AAPL") == "stale"

    def test_snapshot_carries_session_and_now(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        snap = cache.snapshot()
        assert snap.session_id == cache.session_id
        assert snap.now == clock()


class TestQuoteFields:
    def test_ticker_without_quote(self):
        cache = PriceCache(ManualClock())
        fields = quote_fields(cache.snapshot(), "AAPL")
        assert set(fields) == QUOTE_KEYS
        assert fields["status"] == "unavailable"
        assert fields["session_id"] == cache.session_id
        assert all(v is None for k, v in fields.items() if k not in ("status", "session_id"))

    def test_removed_and_readded_keeps_baseline(self):
        cache = PriceCache(ManualClock())
        cache.update("AAPL", 190.0)
        cache.remove("AAPL")
        fields = quote_fields(cache.snapshot(), "AAPL")
        assert fields["status"] == "unavailable"
        assert fields["price"] is None
        assert fields["session_baseline"] == 190.0
        assert fields["session_change_percent"] is None

    def test_quoted_ticker(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        cache.update("AAPL", 190.0, quoted_at=clock() - 0.25)
        clock.advance(1)
        cache.update("AAPL", 190.12345)
        fields = quote_fields(cache.snapshot(), "AAPL")
        assert set(fields) == QUOTE_KEYS
        assert fields["price"] == 190.12345
        assert fields["previous_price"] == 190.0
        assert fields["change"] == 190.12345 - 190.0
        assert fields["session_baseline"] == 190.0
        assert fields["session_change_percent"] == (190.12345 / 190.0 - 1) * 100
        assert fields["direction"] == "up"
        assert fields["status"] == "fresh"
        assert MS_FORMAT.match(fields["quoted_at"])
        assert MS_FORMAT.match(fields["fetched_at"])

    def test_times_are_cut_to_milliseconds(self):
        clock = ManualClock(1_763_305_200.0)
        cache = PriceCache(clock)
        cache.update("AAPL", 190.0, quoted_at=1_763_305_200.4996)
        assert quote_fields(cache.snapshot(), "AAPL")["quoted_at"].endswith(":00.499Z")

    def test_stale_quote_keeps_values(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        cache.update("AAPL", 190.0)
        clock.advance(61)
        fields = quote_fields(cache.snapshot(), "AAPL")
        assert fields["status"] == "stale"
        assert fields["price"] == 190.0


class TestSseEntry:
    def test_key_set_and_timestamp(self):
        clock = ManualClock()
        cache = PriceCache(clock)
        cache.update("AAPL", 190.0, quoted_at=clock() - 2)
        entry = sse_entry(cache.snapshot(), "AAPL")
        assert set(entry) == QUOTE_KEYS | {"ticker", "timestamp"}
        assert len(entry) == 13
        assert entry["ticker"] == "AAPL"
        assert entry["timestamp"] == clock() - 2

    def test_without_quote_timestamp_is_none(self):
        entry = sse_entry(PriceCache(ManualClock()).snapshot(), "AAPL")
        assert entry["timestamp"] is None
        assert entry["ticker"] == "AAPL"

    def test_json_without_nan(self):
        cache = PriceCache(ManualClock())
        cache.update("AAPL", 190.0)
        json.dumps(sse_entry(cache.snapshot(), "AAPL"), allow_nan=False)
        json.dumps(sse_entry(cache.snapshot(), "MSFT"), allow_nan=False)
