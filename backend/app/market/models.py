"""Data models for market data."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class PriceUpdate:
    """Immutable snapshot of a single ticker's latest quote.

    quoted_at is the source time and fetched_at the backend receipt time on the
    cache clock, both Unix seconds. Derived values are never rounded.
    """

    ticker: str
    price: float
    previous_price: float
    quoted_at: float
    fetched_at: float

    @property
    def timestamp(self) -> float:
        """Legacy alias of quoted_at for the SSE payload."""
        return self.quoted_at

    @property
    def change(self) -> float:
        """Absolute price change from previous update."""
        return self.price - self.previous_price

    @property
    def change_percent(self) -> float:
        """Previous-tick change in percentage points (5 means 5%)."""
        if self.previous_price == 0:
            return 0.0
        return (self.price - self.previous_price) / self.previous_price * 100

    @property
    def direction(self) -> str:
        """'up', 'down', or 'flat'."""
        if self.price > self.previous_price:
            return "up"
        elif self.price < self.previous_price:
            return "down"
        return "flat"

    def to_dict(self) -> dict:
        """Serialize for JSON / SSE transmission."""
        return {
            "ticker": self.ticker,
            "price": self.price,
            "previous_price": self.previous_price,
            "timestamp": self.timestamp,
            "change": self.change,
            "change_percent": self.change_percent,
            "direction": self.direction,
        }
