"""Shared REST and SSE quote serialization (PLAN section 8)."""

from __future__ import annotations

from typing import Any

from .cache import CacheSnapshot
from .clock import iso_ms


def quote_fields(snap: CacheSnapshot, ticker: str) -> dict[str, Any]:
    """The 11 shared quote fields; null before the first quote, stale keeps last values."""
    q = snap.quote(ticker)
    base = snap.baseline(ticker)
    return {
        "price": q.price if q else None,
        "quoted_at": iso_ms(q.quoted_at) if q else None,
        "fetched_at": iso_ms(q.fetched_at) if q else None,
        "status": snap.status(ticker),
        "session_id": snap.session_id,
        "session_baseline": base,
        "session_change_percent": (q.price / base - 1) * 100 if q and base else None,
        "previous_price": q.previous_price if q else None,
        "change": q.change if q else None,
        "change_percent": q.change_percent if q else None,
        "direction": q.direction if q else None,
    }


def sse_entry(snap: CacheSnapshot, ticker: str) -> dict[str, Any]:
    """Ticker, the shared fields and the legacy numeric timestamp (source time)."""
    q = snap.quote(ticker)
    return {
        "ticker": ticker,
        **quote_fields(snap, ticker),
        "timestamp": q.quoted_at if q else None,
    }
