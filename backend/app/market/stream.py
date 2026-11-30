"""SSE price stream on FastAPI's native server-sent events."""

from __future__ import annotations

import asyncio
import json
import time
from collections.abc import AsyncIterator, Awaitable, Callable

from fastapi import APIRouter
from fastapi.sse import EventSourceResponse, ServerSentEvent

from .service import MarketData


def dumps(obj) -> str:
    """Compact JSON that rejects NaN and infinity."""
    return json.dumps(obj, allow_nan=False, separators=(",", ":"))


def feed_payload(market: MarketData, state: dict) -> dict:
    """The five fixed fields of the feed_status event."""
    return {
        "feed_status": market.feed_status,
        "market_mode": market.market_mode,
        "session_id": market.session_id,
        **state,
    }


async def price_events(
    market: MarketData,
    read_state: Callable[[], Awaitable[dict]],
    *,
    tick: float = 0.5,
    status_every: float = 1.0,
    heartbeat_every: float = 15.0,
    mono: Callable[[], float] = time.monotonic,
) -> AsyncIterator[ServerSentEvent]:
    """Yield feed_status first, then quote frames, status changes and heartbeats.

    Cadence runs on mono (wall time), never on the market clock, so a frozen
    test clock cannot stop heartbeats or state reads. Freshness comes only
    from market.snapshot().
    """
    feed = feed_payload(market, await read_state())
    yield ServerSentEvent(event="feed_status", raw_data=dumps(feed), retry=1000)
    last_version, last_statuses = -1, market.statuses(market.snapshot())
    last_check = last_beat = mono()
    while True:
        now, snap = mono(), market.snapshot()
        send = snap.version != last_version
        if now - last_check >= status_every:
            last_check = now
            new_feed = feed_payload(market, await read_state())
            if new_feed != feed:
                feed = new_feed
                yield ServerSentEvent(event="feed_status", raw_data=dumps(feed))
            statuses = market.statuses(snap)
            send, last_statuses = send or statuses != last_statuses, statuses
        if send:
            last_version = snap.version
            yield ServerSentEvent(raw_data=dumps(market.sse_payload(snap)))
        if now - last_beat >= heartbeat_every:
            last_beat = now
            yield ServerSentEvent(comment="heartbeat")
        await asyncio.sleep(tick)


def create_stream_router(
    market: MarketData, read_state: Callable[[], Awaitable[dict]]
) -> APIRouter:
    """Create a new router with GET /api/stream/prices; each call builds its own."""
    router = APIRouter(prefix="/api/stream", tags=["streaming"])

    @router.get("/prices", response_class=EventSourceResponse)
    async def prices() -> AsyncIterator[ServerSentEvent]:
        """Server-sent events: feed_status first, then quote frames and heartbeats."""
        async for event in price_events(market, read_state):
            yield event

    return router
