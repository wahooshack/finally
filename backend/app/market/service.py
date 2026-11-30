"""MarketData: the one object routes and the stream use to read the market."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from .cache import CacheSnapshot, PriceCache
from .freshness import QuoteStatus
from .interface import FeedStatus, MarketDataSource, MarketMode
from .quotes import sse_entry


class MarketData:
    """Owns the source lifecycle and answers market questions from memory only.

    read_tracked returns the committed watchlist and position tickers; it is
    awaited once at start so held tickers are registered with the source.
    """

    def __init__(
        self,
        cache: PriceCache,
        source: MarketDataSource,
        read_tracked: Callable[[], Awaitable[set[str]]],
    ) -> None:
        self._cache = cache
        self._source = source
        self._read_tracked = read_tracked

    @property
    def session_id(self) -> str:
        return self._cache.session_id

    @property
    def market_mode(self) -> MarketMode:
        return self._source.market_mode

    @property
    def feed_status(self) -> FeedStatus:
        return self._source.feed_status

    async def start(self) -> None:
        """Register every watchlist and held ticker with the source."""
        await self._source.start(sorted(await self._read_tracked()))

    async def stop(self) -> None:
        await self._source.stop()

    def snapshot(self) -> CacheSnapshot:
        """One consistent cache view; build a whole response from it."""
        return self._cache.snapshot()

    def tickers(self, snap: CacheSnapshot) -> list[str]:
        """Sorted union of the tickers the source tracks and the ones quoted."""
        return sorted(set(self._source.get_tickers()) | set(snap.quotes))

    def statuses(self, snap: CacheSnapshot) -> dict[str, QuoteStatus]:
        return {ticker: snap.status(ticker) for ticker in self.tickers(snap)}

    def sse_payload(self, snap: CacheSnapshot) -> dict[str, dict]:
        """One SSE entry per tracked ticker, including those without a quote."""
        return {ticker: sse_entry(snap, ticker) for ticker in self.tickers(snap)}
