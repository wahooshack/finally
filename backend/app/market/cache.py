"""Thread-safe in-memory price cache."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from dataclasses import dataclass, replace
from threading import Lock
from types import MappingProxyType

from .clock import Clock, system_clock
from .freshness import (  # noqa: F401  (re-exported: these names stay importable from here)
    MAX_FUTURE_SKEW,
    MAX_PRICE,
    QuoteStatus,
    is_valid_quote,
    quote_status,
)
from .models import PriceUpdate


@dataclass(frozen=True, slots=True)
class CacheSnapshot:
    """Immutable view of the cache at one instant; status uses the snapshot time."""

    now: float
    version: int
    session_id: str
    quotes: Mapping[str, PriceUpdate]
    baselines: Mapping[str, float]

    def quote(self, ticker: str) -> PriceUpdate | None:
        return self.quotes.get(ticker)

    def baseline(self, ticker: str) -> float | None:
        return self.baselines.get(ticker)

    def status(self, ticker: str) -> QuoteStatus:
        return quote_status(self.quotes.get(ticker), self.now)


class PriceCache:
    """Thread-safe in-memory cache of the latest price for each ticker.

    Writers: SimulatorDataSource or MassiveDataSource (one at a time).
    Readers: SSE streaming endpoint, portfolio valuation, trade execution.
    One clock stamps every receipt time. Each cache is one session with its own
    session_id and session baselines (first valid price per ticker).
    """

    def __init__(self, clock: Clock = system_clock) -> None:
        self._clock = clock
        self.session_id = str(uuid.uuid4())
        self._prices: dict[str, PriceUpdate] = {}
        self._baselines: dict[str, float] = {}  # never cleared by remove()
        self._lock = Lock()
        self._version: int = 0  # Monotonically increasing; bumped on every update

    def now(self) -> float:
        """The cache clock: stamps receipts and supplies the time of freshness checks."""
        return self._clock()

    def update(
        self, ticker: str, price: float, quoted_at: float | None = None
    ) -> PriceUpdate | None:
        """Record a quote. Returns the stored PriceUpdate, or None if rejected.

        quoted_at is the source time and defaults to the clock; fetched_at is the
        clock reading that validated the quote. Rejects non-finite, non-positive or
        oversized prices, non-finite or more than 5 s future source times, and quotes
        older than the held one; a rejection changes nothing. A quote with the same
        source time is accepted: with the same price only fetched_at moves.
        """
        now = self._clock()
        source_time = now if quoted_at is None else quoted_at
        if not is_valid_quote(price, source_time, now):
            return None
        with self._lock:
            prev = self._prices.get(ticker)
            if prev and source_time < prev.quoted_at:
                return None
            if prev and source_time == prev.quoted_at and price == prev.price:
                update = replace(prev, fetched_at=now)
            else:
                update = PriceUpdate(
                    ticker=ticker,
                    price=price,
                    previous_price=prev.price if prev else price,
                    quoted_at=source_time,
                    fetched_at=now,
                )
            self._prices[ticker] = update
            self._baselines.setdefault(ticker, price)
            self._version += 1
            return update

    def get(self, ticker: str) -> PriceUpdate | None:
        """Get the latest price for a single ticker, or None if unknown."""
        with self._lock:
            return self._prices.get(ticker)

    def get_all(self) -> dict[str, PriceUpdate]:
        """Snapshot of all current prices. Returns a shallow copy."""
        with self._lock:
            return dict(self._prices)

    def get_price(self, ticker: str) -> float | None:
        """Convenience: get just the price float, or None."""
        update = self.get(ticker)
        return update.price if update else None

    def baseline(self, ticker: str) -> float | None:
        """First valid price of the ticker in this session, or None."""
        with self._lock:
            return self._baselines.get(ticker)

    def snapshot(self) -> CacheSnapshot:
        """One consistent view: a single clock reading and copies taken under the lock."""
        now = self._clock()
        with self._lock:
            return CacheSnapshot(
                now=now,
                version=self._version,
                session_id=self.session_id,
                quotes=MappingProxyType(dict(self._prices)),
                baselines=MappingProxyType(dict(self._baselines)),
            )

    def remove(self, ticker: str) -> None:
        """Remove a ticker from the cache; bumps the version only if it was present."""
        with self._lock:
            if self._prices.pop(ticker, None) is not None:
                self._version += 1

    @property
    def version(self) -> int:
        """Current version counter. Useful for SSE change detection."""
        return self._version

    def __len__(self) -> int:
        with self._lock:
            return len(self._prices)

    def __contains__(self, ticker: str) -> bool:
        with self._lock:
            return ticker in self._prices
