"""FastAPI application factory."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.chat import create_chat_router
from app.api.errors import create_not_found_router, install_error_handlers
from app.api.health import create_health_router
from app.api.local_only import LocalOnly
from app.api.portfolio import create_portfolio_router
from app.api.watchlist import create_watchlist_router
from app.chat.journal import mark_interrupted
from app.db.core import default_db_path, init_db, read_stream_state, read_tracked_tickers
from app.market import PriceCache, create_market_data_source, create_stream_router
from app.market.clock import Clock, system_clock
from app.market.service import MarketData
from app.portfolio.snapshots import Snapshots

STATIC_DIR = Path(__file__).resolve().parents[1] / "static"


def create_app(
    *,
    db_path: Path | None = None,
    clock: Clock = system_clock,
    source_factory=create_market_data_source,
) -> FastAPI:
    """Build the app: database startup, market source, routers, then the static page last."""
    path = db_path or default_db_path()
    cache = PriceCache(clock)

    async def read_tracked() -> set[str]:
        return await asyncio.to_thread(read_tracked_tickers, path)

    async def read_state() -> dict:
        return await asyncio.to_thread(read_stream_state, path)

    market = MarketData(cache, source_factory(cache), read_tracked)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await asyncio.to_thread(init_db, path, int(clock() * 1000))
        await asyncio.to_thread(mark_interrupted, path)
        await market.start()
        snapshots = Snapshots(path, market)
        await asyncio.to_thread(snapshots.tick)
        recorder = asyncio.create_task(snapshots.run())
        try:
            yield
        finally:
            recorder.cancel()
            await asyncio.gather(recorder, return_exceptions=True)
            await market.stop()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    install_error_handlers(app)
    app.add_middleware(LocalOnly)
    app.include_router(create_stream_router(market, read_state))
    app.include_router(create_watchlist_router(market, path))
    app.include_router(create_portfolio_router(market, path))
    app.include_router(create_chat_router(market, path))
    app.include_router(create_health_router(market))
    app.include_router(create_not_found_router())
    if STATIC_DIR.is_dir():
        app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
    return app


app = create_app()
