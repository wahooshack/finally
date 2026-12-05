"""Tests for the one freshness predicate."""

import pytest

from app.market.cache import PriceCache
from app.market.freshness import MAX_FETCH_AGE, MAX_SOURCE_AGE, is_valid_quote, quote_status
from app.market.models import PriceUpdate

NOW = 1_763_305_200.0


def quote(fetched_at: float, quoted_at: float) -> PriceUpdate:
    return PriceUpdate("AAPL", 190.0, 190.0, quoted_at=quoted_at, fetched_at=fetched_at)


def test_limits():
    assert MAX_FETCH_AGE == 60.0
    assert MAX_SOURCE_AGE == 86400.0


def test_no_quote_is_unavailable():
    assert quote_status(None, NOW) == "unavailable"


@pytest.mark.parametrize(
    ("fetch_age", "expected"),
    [(0.0, "fresh"), (60.0, "fresh"), (60.001, "stale")],
)
def test_fetch_age_boundary(fetch_age, expected):
    assert quote_status(quote(NOW - fetch_age, NOW - fetch_age), NOW) == expected


@pytest.mark.parametrize(
    ("source_age", "expected"),
    [(86400.0, "fresh"), (86400.001, "stale")],
)
def test_source_age_boundary(source_age, expected):
    assert quote_status(quote(NOW, NOW - source_age), NOW) == expected


def test_delayed_source_fetched_now_is_fresh():
    assert quote_status(quote(NOW, NOW - 900), NOW) == "fresh"


def test_day_old_source_fetched_now_is_stale():
    assert quote_status(quote(NOW, NOW - 86401), NOW) == "stale"


def test_equal_ages_give_equal_status():
    a = quote(NOW - 61, NOW - 61)
    b = PriceUpdate("MSFT", 410.0, 400.0, quoted_at=NOW - 61, fetched_at=NOW - 61)
    assert quote_status(a, NOW) == quote_status(b, NOW) == "stale"


def test_is_valid_quote_future_boundary():
    assert is_valid_quote(190.0, NOW + 5.0, NOW)
    assert not is_valid_quote(190.0, NOW + 5.001, NOW)


def test_is_valid_quote_stays_importable_from_cache():
    from app.market import cache

    assert cache.is_valid_quote is is_valid_quote


def test_stale_transition_follows_the_clock():
    from tests.manual_clock import ManualClock

    clock = ManualClock()
    cache = PriceCache(clock)
    cache.update("AAPL", 190.0)
    assert cache.snapshot().status("AAPL") == "fresh"
    clock.advance(60.001)
    assert cache.snapshot().status("AAPL") == "stale"
