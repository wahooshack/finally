"""Quote validity and freshness: the single predicate for REST, SSE, snapshots and trades."""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from .models import PriceUpdate

QuoteStatus = Literal["fresh", "stale", "unavailable"]

MAX_FETCH_AGE = 60.0  # seconds since backend receipt
MAX_SOURCE_AGE = 86400.0  # seconds since source quote time (24 hours)
MAX_FUTURE_SKEW = 5.0  # seconds a source time may run ahead of the clock
MAX_PRICE = 1e9


def is_valid_quote(price: float, quoted_at: float, now: float) -> bool:
    """True if a price/source-time pair may enter the cache."""
    return (
        math.isfinite(price)
        and 0 < price <= MAX_PRICE
        and math.isfinite(quoted_at)
        and quoted_at <= now + MAX_FUTURE_SKEW
    )


def quote_status(update: PriceUpdate | None, now: float) -> QuoteStatus:
    """Classify a cached quote at time `now`; both age limits are inclusive."""
    if update is None:
        return "unavailable"
    if now - update.fetched_at > MAX_FETCH_AGE or now - update.quoted_at > MAX_SOURCE_AGE:
        return "stale"
    return "fresh"
