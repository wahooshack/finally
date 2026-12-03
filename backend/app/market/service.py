"""MarketData: the one object routes and the stream use to read the market."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from .cache import CacheSnapshot, PriceCache
from .freshness import QuoteStatus
from .interface import FeedStatus, MarketDataSource, MarketMode
from .quotes import sse_entry

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class ExecutionQuote:
    """One immutable quote capture for a trade: price, times, status and the clock reading used."""

    price: float | None
    quoted_at: float | None
    fetched_at: float | None
    status: QuoteStatus
    now: float


class MarketData:
    """Owns the source lifecycle and answers market questions from memory only.

    read_tracked returns the committed watchlist and position tickers. It is
    awaited at start so held tickers are registered with the source, and by the
    reconcile loop, which runs after every nudge and every reconcile_every seconds.
    """

    def __init__(
        self,
        cache: PriceCache,
        source: MarketDataSource,
        read_tracked: Callable[[], Awaitable[set[str]]],
        *,
        reconcile_every: float = 5.0,
    ) -> None:
        self._cache = cache
        self._source = source
        self._read_tracked = read_tracked
        self._reconcile_every = reconcile_every
        self._wake = asyncio.Event()
        self._task: asyncio.Task | None = None
        self._reconcile_failed = False

    @property
    def session_id(self) -> str:
        return self._cache.session_id

    @property
    def market_mode(self) -> MarketMode:
        return self._source.market_mode

    @property
    def feed_status(self) -> FeedStatus:
        """Degraded while the last pass could not read or apply the tracked set, else the source's own."""
        return "degraded" if self._reconcile_failed else self._source.feed_status

    def now(self) -> float:
        """The cache clock, for the server timestamps of mutations."""
        return self._cache.now()

    async def start(self) -> None:
        """Register every watchlist and held ticker with the source, then start the reconcile loop."""
        await self._source.start(sorted(await self._read_tracked()))
        self._task = asyncio.create_task(self._reconcile_loop(), name="reconcile-loop")

    async def stop(self) -> None:
        """Stop the reconcile loop before the source."""
        if self._task is not None:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None
        await self._source.stop()

    def nudge(self) -> None:
        """Ask for a reconcile pass now; call on the event loop thread only."""
        self._wake.set()

    async def reconcile(self) -> None:
        """One pass: make the source track exactly the committed watchlist and held tickers.

        Additions run before removals, each in ascending order. A failing ticker does
        not stop the rest; it is tried again on the next pass.
        """
        wanted = await self._read_tracked()
        have = set(self._source.get_tickers())
        results = [await self._apply(self._source.add_ticker, t) for t in sorted(wanted - have)]
        results += [await self._apply(self._source.remove_ticker, t) for t in sorted(have - wanted)]
        self._reconcile_failed = not all(results)

    @staticmethod
    async def _apply(call: Callable[[str], Awaitable[None]], ticker: str) -> bool:
        """Run one subscription call; log and report a failure instead of raising."""
        try:
            await call(ticker)
        except Exception:
            logger.exception("subscription update failed for %s", ticker)
            return False
        return True

    async def _reconcile_loop(self) -> None:
        """Run one pass per nudge or timeout; a failing pass is logged and the loop goes on."""
        while True:
            try:
                await asyncio.wait_for(self._wake.wait(), self._reconcile_every)
            except TimeoutError:
                pass
            self._wake.clear()
            try:
                await self.reconcile()
            except Exception:
                logger.exception("reconcile pass failed")
                self._reconcile_failed = True

    def snapshot(self) -> CacheSnapshot:
        """One consistent cache view; build a whole response from it."""
        return self._cache.snapshot()

    def capture_quote(self, ticker: str) -> ExecutionQuote:
        """Capture one quote for a fill from a single snapshot; memory only, legal inside a write transaction."""
        snap = self._cache.snapshot()
        quote = snap.quote(ticker)
        return ExecutionQuote(
            price=quote.price if quote else None,
            quoted_at=quote.quoted_at if quote else None,
            fetched_at=quote.fetched_at if quote else None,
            status=snap.status(ticker),
            now=snap.now,
        )

    def tickers(self, snap: CacheSnapshot) -> list[str]:
        """Sorted union of the tickers the source tracks and the ones quoted."""
        return sorted(set(self._source.get_tickers()) | set(snap.quotes))

    def statuses(self, snap: CacheSnapshot) -> dict[str, QuoteStatus]:
        return {ticker: snap.status(ticker) for ticker in self.tickers(snap)}

    def sse_payload(self, snap: CacheSnapshot) -> dict[str, dict]:
        """One SSE entry per tracked ticker, including those without a quote."""
        return {ticker: sse_entry(snap, ticker) for ticker in self.tickers(snap)}
