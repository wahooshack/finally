"""Injectable clock and UTC millisecond timestamp formatting."""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

Clock = Callable[[], float]

_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


def system_clock() -> float:
    """Return the current Unix time in seconds."""
    return time.time()


def iso_from_ms(ms: int) -> str:
    """Format integer epoch milliseconds as RFC 3339 UTC, e.g. 2026-11-16T15:00:00.000Z."""
    moment = _EPOCH + timedelta(milliseconds=ms)
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"


def ms_from_iso(text: str) -> int:
    """Parse an RFC 3339 UTC timestamp to integer epoch milliseconds, the inverse of iso_from_ms."""
    return (datetime.fromisoformat(text) - _EPOCH) // timedelta(milliseconds=1)


def iso_ms(ts: float | None) -> str | None:
    """Format Unix seconds as RFC 3339 UTC milliseconds, or None for None."""
    if ts is None:
        return None
    return iso_from_ms(int(ts * 1000))
