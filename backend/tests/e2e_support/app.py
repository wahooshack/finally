"""E2E fixture app: scripted quotes, an offset clock and a reset, over a private temporary database.

Test code only. Started by test/playwright.config.ts as `tests.e2e_support.app:app`;
nothing under backend/app refers to it and the Docker image does not contain it.
DB_FILE is made here and DB_PATH is never read, so a reset can only wipe this file.
"""

import asyncio
import tempfile
from pathlib import Path

from fastapi import FastAPI
from pydantic import BaseModel

from app.api.local_only import LocalOnly
from app.db.core import DEFAULT_TICKERS, connect, init_db
from app.main import create_app
from app.market.cache import PriceCache
from app.market.clock import system_clock
from app.market.interface import MarketDataSource

_TMP = tempfile.TemporaryDirectory(prefix="finally-e2e-", ignore_cleanup_errors=True)
DB_FILE = Path(_TMP.name) / "fixture.db"

TABLES = (
    "operation_requests", "chat_messages", "portfolio_snapshots",
    "trades", "positions", "watchlist", "users_profile",
)


class OffsetClock:
    """The system clock plus an offset the test can advance."""

    def __init__(self) -> None:
        self.offset = 0.0

    def __call__(self) -> float:
        return system_clock() + self.offset

    def advance(self, seconds: float) -> None:
        self.offset += seconds

    def reset(self) -> None:
        self.offset = 0.0


class ScriptedSource(MarketDataSource):
    """Publishes a quote only when told to; subscription calls can be made to fail."""

    market_mode = "simulator"

    def __init__(self, cache: PriceCache) -> None:
        self.cache = cache
        self.tickers: list[str] = []
        self.fail = False

    @property
    def feed_status(self):
        return "healthy"

    async def start(self, tickers):
        self.tickers = list(tickers)

    async def stop(self): ...

    async def add_ticker(self, ticker):
        if self.fail:
            raise RuntimeError("scripted subscription failure")
        if ticker not in self.tickers:
            self.tickers.append(ticker)

    async def remove_ticker(self, ticker):
        if self.fail:
            raise RuntimeError("scripted subscription failure")
        if ticker in self.tickers:
            self.tickers.remove(ticker)
        self.cache.remove(ticker)

    def get_tickers(self):
        return list(self.tickers)

    def publish(self, ticker: str, price: float) -> bool:
        """Store a quote for a tracked ticker; False when it is not tracked or the price is rejected."""
        if ticker not in self.tickers:
            return False
        return self.cache.update(ticker, price) is not None


CLOCK = OffsetClock()
_made: list[ScriptedSource] = []


def _source_factory(cache: PriceCache) -> ScriptedSource:
    _made.append(ScriptedSource(cache))
    return _made[0]


_inner = create_app(db_path=DB_FILE, clock=CLOCK, source_factory=_source_factory)
SOURCE = _made[0]


class Quote(BaseModel):
    ticker: str
    price: float


class Subscriptions(BaseModel):
    fail: bool


class Advance(BaseModel):
    advance: float


def _wipe_and_seed() -> None:
    con = connect(DB_FILE)
    try:
        con.execute("BEGIN IMMEDIATE")
        for table in TABLES:
            con.execute(f"DELETE FROM {table}")
        con.execute("COMMIT")
    finally:
        con.close()
    init_db(DB_FILE, int(CLOCK() * 1000))


def _build_controls() -> FastAPI:
    controls = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    controls.add_middleware(LocalOnly)

    @controls.post("/api/__test__/reset")
    async def reset() -> dict:
        """Back to the seed: database, clock, quotes, baselines and subscriptions."""
        SOURCE.fail = False
        CLOCK.reset()
        await asyncio.to_thread(_wipe_and_seed)
        cache = SOURCE.cache
        with cache._lock:
            cache._prices.clear()
            cache._baselines.clear()
            cache._version += 1
        SOURCE.tickers = list(DEFAULT_TICKERS)
        return {}

    @controls.post("/api/__test__/quote")
    async def quote(body: Quote) -> dict:
        return {"accepted": SOURCE.publish(body.ticker, body.price)}

    @controls.post("/api/__test__/subscriptions")
    async def subscriptions(body: Subscriptions) -> dict:
        SOURCE.fail = body.fail
        return {"fail": SOURCE.fail}

    @controls.post("/api/__test__/clock")
    async def clock(body: Advance) -> dict:
        CLOCK.advance(body.advance)
        return {"offset": CLOCK.offset}

    return controls


_controls = _build_controls()


async def app(scope, receive, send) -> None:
    """ASGI entry: test controls under /api/__test__/, everything else is the real app."""
    if scope["type"] == "http" and scope["path"].startswith("/api/__test__/"):
        await _controls(scope, receive, send)
    else:
        await _inner(scope, receive, send)
